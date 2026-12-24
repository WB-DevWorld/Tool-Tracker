import { openDB, type DBSchema } from 'idb'
import { LIMIT, MAX_FILE, ROOT, current, folder, id } from './types.ts'
import type { Item, State, Version, Workspace } from './types.ts'

interface ReviewDatabase extends DBSchema {
  state: { key: 'current'; value: State }
}

// Read, compare and write in one transaction. Two tabs cannot both commit
// changes based on the same revision. No partial tree or event updates.
async function transact(update: (stored?: State) => State): Promise<State> {
  if (typeof indexedDB === 'undefined')
    throw new Error('Browser storage is unavailable. Enable site data and reload.')
  const db = await openDB<ReviewDatabase>('tool-tracker-catalog-review-v03', 1, {
    upgrade(database) {
      database.createObjectStore('state')
    },
  })
  try {
    const tx = db.transaction('state', 'readwrite')
    try {
      const stored = await tx.store.get('current')
      const next = update(stored)
      if (next !== stored) await tx.store.put(next, 'current')
      await tx.done
      return next
    } catch (error) {
      // A failed put and its transaction can both reject.
      await tx.done.catch(() => {})
      if (error instanceof DOMException && error.name === 'QuotaExceededError') {
        throw new Error('Device storage is full. Free some space and try again.')
      }
      throw error
    }
  } finally {
    db.close()
  }
}

export function loadState(seed: () => State): Promise<State> {
  return transact((stored) => stored ?? seed())
}

export async function saveState(next: State): Promise<void> {
  await transact((stored) => {
    if (!stored || next.revision !== stored.revision + 1) {
      throw new Error('The workspace changed in another tab. Reload before trying again.')
    }
    return next
  })
}

export function total(items: Item[]): number {
  return items.reduce(
    (sum, item) => item.versions.reduce((size, version) => size + version.size, sum),
    0,
  )
}

function checkSpace(items: Item[], workspace: Workspace, bytes: number) {
  if (total(items.filter((x) => x.workspace === workspace)) + bytes > LIMIT) {
    throw new Error('This workspace has a 128 MB limit. Empty the trash or use fewer files.')
  }
}

// A deleted folder masks its entire subtree, including any earlier deletions.
// Restore changes the selected root only, preserving those earlier deletions.
function tree(items: Item[]) {
  const byId = new Map(items.map((x) => [x.id, x]))
  const children = new Map<string, Item[]>()
  for (const x of items) {
    const siblings = children.get(x.parent) ?? []
    siblings.push(x)
    children.set(x.parent, siblings)
  }

  function ancestry(x: Item) {
    const result: Item[] = []
    const seen = new Set([x.id])
    let next = x.parent
    while (next !== ROOT) {
      if (seen.has(next)) throw new Error('A folder cannot contain itself.')
      const parent = byId.get(next)
      if (!parent || parent.workspace !== x.workspace || !folder(parent))
        return { parents: result, detached: true }
      result.push(parent)
      seen.add(next)
      next = parent.parent
    }
    return { parents: result, detached: false }
  }

  function readOnly(x: Item) {
    return !!x.owner || ancestry(x).parents.some((parent) => !!parent.owner)
  }

  function shown(x: Item, trash = false) {
    if ((x.deleted !== undefined) !== trash) return false
    const { parents, detached } = ancestry(x)
    return (!detached || trash) && parents.every((parent) => parent.deleted === undefined)
  }

  function target(workspace: Workspace, dest: string) {
    if (dest === ROOT) return true
    const x = byId.get(dest)
    return !!x && x.workspace === workspace && folder(x) && !readOnly(x) && shown(x)
  }

  function selection(ids: string[], trash = false) {
    const requested = new Set(ids)
    if (!requested.size) throw new Error('Select a file or folder first.')
    const selected = Array.from(requested, (key) => {
      const x = byId.get(key)
      if (!x || !shown(x, trash))
        throw new Error('An item is unavailable. Check the selection and try again.')
      return x
    })
    const workspace = selected[0].workspace
    if (selected.some((x) => x.workspace !== workspace))
      throw new Error('Choose items from one workspace.')
    const roots = selected.filter((x) => !ancestry(x).parents.some((parent) => requested.has(parent.id)))
    return { workspace, roots }
  }

  // Parent first, so copy and ZIP creation can build paths in a single pass.
  function subtree(root: Item, includeDeleted: boolean) {
    const branch = [root]
    for (let i = 0; i < branch.length; i++) {
      const node = branch[i]
      if (!folder(node)) continue
      for (const x of children.get(node.id) ?? []) {
        if (x.workspace === root.workspace && (includeDeleted || x.deleted === undefined)) branch.push(x)
      }
    }
    return branch
  }

  return { shown, readOnly, target, selection, subtree }
}

export function visible(items: Item[], trash: boolean): Item[] {
  const index = tree(items)
  return items.filter((x) => index.shown(x, trash))
}

function safeName(raw: string) {
  const name = raw.trim().normalize('NFC')
  if (
    !name ||
    name === '.' ||
    name === '..' ||
    /[\\/:\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(name)
  ) {
    throw new Error('Choose a name without slashes, colons or control characters.')
  }
  if (name.length > 255) throw new Error('Use a name of 255 characters or fewer.')
  return name
}

function available(used: Set<string>, raw: string) {
  const name = safeName(raw)
  const dot = name.lastIndexOf('.')
  const ext = dot > 0 && name.length - dot < 32 ? name.slice(dot) : ''
  const base = name.slice(0, name.length - ext.length)
  let result = name
  for (let n = 2; used.has(result.toLowerCase()); n++) {
    const ending = ' (' + n + ')' + ext
    result = base.slice(0, 255 - ending.length).replace(/[\ud800-\udbff]$/, '') + ending
  }
  used.add(result.toLowerCase())
  return result
}

// Names are unique among active siblings. A second source with the same
// display name must never overwrite an earlier upload or ZIP entry.
function names(items: Item[], workspace: Workspace, excludeId?: string) {
  const folders = new Map<string, Set<string>>()
  function used(parent: string) {
    const children = folders.get(parent) ?? new Set<string>()
    folders.set(parent, children)
    return children
  }
  for (const x of items) {
    if (x.workspace === workspace && x.id !== excludeId && x.deleted === undefined) {
      used(x.parent).add(x.name.trim().normalize('NFC').toLowerCase())
    }
  }
  return (parent: string, name: string) => available(used(parent), name)
}

export function unique(
  items: Item[],
  workspace: Workspace,
  parent: string,
  name: string,
  excludeId?: string,
): string {
  return names(items, workspace, excludeId)(parent, name)
}

type Action = 'move' | 'copy' | 'trash' | 'restore' | 'delete'

export function change(items: Item[], ids: string[], action: Action, dest = ROOT): Item[] {
  const index = tree(items)
  const { workspace, roots } = index.selection(ids, action === 'restore' || action === 'delete')
  const branch = roots.flatMap((root) => index.subtree(root, action !== 'copy'))
  if (action !== 'copy' && (roots.some(index.readOnly) || branch.some((x) => x.owner)))
    throw new Error('Shared items are read-only. Make a copy first.')
  if (action === 'move' || action === 'copy') {
    if (!index.target(workspace, dest)) throw new Error('Choose a writable folder in this workspace.')
    if (branch.some((x) => x.id === dest))
      throw new Error('Choose a destination outside the selected folder.')
  }
  const affected = new Set(branch.map((x) => x.id))
  if (action === 'delete') return items.filter((x) => !affected.has(x.id))

  const top = new Set(roots.map((x) => x.id))
  const now = Date.now()
  if (action === 'trash') {
    return items.map((x) =>
      affected.has(x.id)
        ? {
            ...x,
            grants: [],
            link: undefined,
            ...(top.has(x.id) ? { deleted: now, modified: now } : {}),
          }
        : x,
    )
  }

  const reserve = names(items, workspace)
  if (action === 'copy') {
    checkSpace(items, workspace, total(branch))
    const remap = new Map(branch.map((x) => [x.id, id()]))
    const copies = branch.map((x) => {
      const parent = top.has(x.id) ? dest : remap.get(x.parent)!
      return {
        id: remap.get(x.id)!,
        workspace,
        parent,
        modified: now,
        tint: x.tint,
        name: reserve(parent, x.name),
        tags: x.tags?.slice(),
        grants: [],
        versions: x.versions.map((v) => ({ ...v, id: id() })),
      }
    })
    return items.concat(copies)
  }

  return items.map((x) => {
    if (!top.has(x.id)) return x
    if (action === 'move' && dest === x.parent) return x
    const parent = action === 'restore' ? (index.target(workspace, x.parent) ? x.parent : ROOT) : dest
    return { ...x, parent, name: reserve(parent, x.name), modified: now, deleted: undefined }
  })
}

export function importFiles(items: Item[], workspace: Workspace, parent: string, files: File[]): Item[] {
  if (!files.length) throw new Error('Choose at least one file.')
  if (!tree(items).target(workspace, parent))
    throw new Error('Choose a writable folder in this workspace.')
  if (files.some((f) => f.size > MAX_FILE)) throw new Error('The maximum file size is 32 MB.')
  checkSpace(
    items,
    workspace,
    files.reduce((size, f) => size + f.size, 0),
  )

  const reserve = names(items, workspace)
  const added: Item[] = []
  const folders = new Map<string, string>()
  const now = Date.now()
  for (const file of files) {
    const parts = (file.webkitRelativePath || file.name).split('/').map(safeName)
    const leaf = parts.pop()!
    if (leaf !== safeName(file.name)) throw new Error('File and path names must match.')
    let dest = parent
    for (const part of parts) {
      const key = JSON.stringify([dest, part])
      let next = folders.get(key)
      if (!next) {
        next = id()
        folders.set(key, next)
        added.push({
          id: next,
          parent: dest,
          workspace,
          name: reserve(dest, part),
          modified: now,
          tint: 'blue',
          grants: [],
          versions: [],
        })
      }
      dest = next
    }
    const type = file.type || 'application/octet-stream'
    added.push({
      id: id(),
      parent: dest,
      workspace,
      name: reserve(dest, leaf),
      modified: now,
      grants: [],
      versions: [{ id: id(), at: now, type, size: file.size, blob: file.slice(0, file.size, type) }],
    })
  }
  return items.concat(added)
}

async function read(version?: Version): Promise<Blob> {
  if (version?.blob) return version.blob
  if (version?.url) {
    const url = new URL(version.url, location.href)
    if (url.origin !== location.origin || !/^https?:$/.test(url.protocol))
      throw new Error('The download must come from this site.')
    const response = await fetch(url, { credentials: 'same-origin', redirect: 'error' })
    if (response.ok) return response.blob()
  }
  throw new Error('This version is unavailable. Check your connection and try again.')
}

export function deliver(blob: Blob, name: string) {
  const anchor = document.createElement('a')
  anchor.download = safeName(name)
  anchor.href = URL.createObjectURL(blob)
  document.body.append(anchor)
  try {
    anchor.click()
  } finally {
    anchor.remove()
    // Leave time for the browser's download manager to claim the object URL.
    setTimeout(() => URL.revokeObjectURL(anchor.href), 60_000)
  }
}

export async function downloadVersion(version: Version, name: string): Promise<void> {
  deliver(await read(version), name)
}

export async function download(items: Item[], ids: string[]): Promise<void> {
  const index = tree(items)
  const { roots } = index.selection(ids)
  if (roots.length === 1 && !folder(roots[0])) {
    deliver(await read(current(roots[0])), roots[0].name)
    return
  }

  // Store each file as it arrives. Avoid loading the entire selection into a
  // second compression buffer, particularly for media that is already compressed.
  const { Zip, ZipPassThrough } = await import('fflate')
  const chunks: BlobPart[] = []
  const zip = new Zip((error, chunk) => {
    if (error) throw error
    chunks.push(chunk)
  })
  const names = new Set<string>()
  const paths = new Map<string, string>()
  try {
    for (const root of roots) {
      for (const x of index.subtree(root, false)) {
        if (paths.size >= 65534) throw new Error('Too many ZIP entries. Download smaller groups.')
        const path = x === root ? available(names, x.name) : paths.get(x.parent) + '/' + safeName(x.name)
        paths.set(x.id, path)
        const entry = new ZipPassThrough(path + (folder(x) ? '/' : ''))
        zip.add(entry)
        if (!folder(x)) {
          const blob = await read(current(x))
          entry.push(new Uint8Array(await blob.arrayBuffer()), true)
        } else {
          entry.push(new Uint8Array(), true)
        }
      }
    }
    zip.end()
  } catch (error) {
    zip.terminate()
    throw error
  }
  deliver(
    new Blob(chunks, { type: 'application/zip' }),
    (roots.length === 1 ? roots[0].name.slice(0, 251) : 'Tool Tracker') + '.zip',
  )
}
