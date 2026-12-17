import { client, type Call } from './api.ts'
import type { Entry, Tool } from './tracker.ts'
import type { State } from './types.ts'

// A Store backed by /api/v2. It loads the signed-in person's personal
// workspace and turns each saved State into the API calls for what
// changed. Only tools are on the server so far; lib/features.ts keeps the
// other parts out of server builds until their APIs are connected.

type ServerTool = {
  id: string
  revision: number
  createdAt: string
  updatedAt: string
  archivedAt: string | null
  name: string
  description: string
  category: string
  department?: string
  departments: string[]
  website: string | null
  access: Tool['access']
  status: Tool['status']
}
type Page<T> = { entries: T[]; nextCursor?: string }

export class NotYetAvailable extends Error {}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function toolInput(x: Tool) {
  const departments = [
    ...new Set((x.departments?.length ? x.departments : [x.department]).map((d) => d.trim()).filter(Boolean)),
  ]
  return {
    name: x.name.trim(),
    description: x.description ?? '',
    category: x.category.trim(),
    ...(departments.length ? { department: departments[0], departments } : {}),
    website: x.website?.trim() || null,
    access: x.access,
    status: x.status,
  }
}

export function toolEntry(t: ServerTool, id: string, favorite: boolean): Tool {
  return {
    kind: 'tool',
    id,
    workspace: 'personal',
    name: t.name,
    description: t.description,
    category: t.category,
    department: t.department ?? '',
    ...((t.departments ?? []).length > 1 ? { departments: t.departments } : {}),
    website: t.website ?? '',
    access: t.access,
    status: t.status,
    collections: [],
    attachments: [],
    ...(favorite ? { favorite: true } : {}),
    created: Date.parse(t.createdAt),
    modified: Date.parse(t.updatedAt),
    ...(t.archivedAt ? { deleted: Date.parse(t.archivedAt) } : {}),
  }
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const tools = (state: State) =>
  new Map(
    (state.catalog?.entries ?? [])
      .filter((x): x is Tool => x.kind === 'tool' && x.workspace === 'personal')
      .map((x) => [x.id, x]),
  )
// What the server keeps for each tool; local-only details such as the
// modified time do not count as a change.
const fingerprint = (state: State) =>
  [...tools(state).values()]
    .map((x) => [x.id, toolInput(x), !!x.deleted, !!x.favorite] as const)
    .sort((a, b) => a[0].localeCompare(b[0]))
const others = (state: State) =>
  (state.catalog?.entries ?? []).filter((x) => x.kind !== 'tool' || x.workspace !== 'personal')

export function serverStore(call: Call = client()) {
  let workspace = ''
  let last: State | undefined
  // Client entry id → server id and revision. New entries keep the id the
  // browser gave them until the next full load.
  const refs = new Map<string, { id: string; revision: number }>()
  const local = new Map<string, string>()

  async function all<T>(path: string) {
    const rows: T[] = []
    let cursor: string | undefined
    do {
      const sep = path.includes('?') ? '&' : '?'
      const { body } = await call<Page<T>>(
        path + sep + 'limit=100' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''),
      )
      rows.push(...body.entries)
      cursor = body.nextCursor
    } while (cursor)
    return rows
  }

  async function fetchState(seed: () => State): Promise<State> {
    if (!workspace) {
      const { body } = await call<Page<{ id: string; kind: string }>>('workspaces')
      const personal = body.entries.find((x) => x.kind === 'personal')
      if (!personal) throw new Error('Your workspace is unavailable. Reload and try again.')
      workspace = personal.id
    }
    const at = 'workspaces/' + workspace + '/tools'
    const [live, archived, starred, starredArchived] = await Promise.all([
      all<ServerTool>(at),
      all<ServerTool>(at + '?archived=true'),
      all<ServerTool>(at + '?favorite=true'),
      all<ServerTool>(at + '?favorite=true&archived=true'),
    ])
    const favorites = new Set([...starred, ...starredArchived].map((t) => t.id))
    const base = last ?? seed()
    const entries: Entry[] = [...live, ...archived].map((t) => {
      const id = local.get(t.id) ?? t.id
      refs.set(id, { id: t.id, revision: t.revision })
      return toolEntry(t, id, favorites.has(t.id))
    })
    return {
      ...base,
      catalog: {
        ...base.catalog!,
        entries: [...others(base), ...entries],
      },
    }
  }

  async function load(seed: () => State): Promise<State> {
    const fresh = await fetchState(seed)
    if (last && same(fingerprint(fresh), fingerprint(last))) return last
    last = { ...fresh, revision: (last?.revision ?? fresh.revision) + (last ? 1 : 0) }
    return last
  }

  const at = (path: string) => 'workspaces/' + workspace + '/' + path

  async function saveTool(before: Tool | undefined, after: Tool) {
    let ref = refs.get(after.id)
    if (!ref) {
      const { body } = await call<ServerTool>(at('tools'), {
        method: 'POST',
        key: UUID.test(after.id) ? after.id : crypto.randomUUID(),
        body: toolInput(after),
      })
      ref = { id: body.id, revision: body.revision }
      refs.set(after.id, ref)
      local.set(body.id, after.id)
      before = toolEntry(body, after.id, false)
    } else if (!before || !same(toolInput(before), toolInput(after))) {
      const { body } = await call<ServerTool>(at('tools/' + ref.id), {
        method: 'PUT',
        revision: ref.revision,
        body: toolInput(after),
      })
      ref.revision = body.revision
    }
    if (!!before?.deleted !== !!after.deleted) {
      await call(at('archive'), {
        method: 'POST',
        key: crypto.randomUUID(),
        body: {
          action: after.deleted ? 'archive' : 'restore',
          targets: [{ kind: 'tool', id: ref.id, revision: ref.revision }],
        },
      })
      ref.revision += 1
    }
    if (!!before?.favorite !== !!after.favorite)
      await call(at('favorites'), {
        method: 'PUT',
        body: { target: { kind: 'tool', id: ref.id }, favorite: !!after.favorite },
      })
  }

  async function save(next: State): Promise<void> {
    if (!last) throw new Error('Your workspace is still loading. Try again in a moment.')
    if (next.revision !== last.revision + 1)
      throw new Error('The workspace changed in another tab. Reload before trying again.')
    if (!same(others(next), others(last)) || !same(next.catalog?.collections, last.catalog?.collections))
      throw new NotYetAvailable('This part of Tool Tracker is not available in your account yet.')
    const before = tools(last)
    const after = tools(next)
    // Record progress after every call, so a retry after a failure resumes
    // instead of repeating work.
    let saved = last
    for (const [id, tool] of before) {
      if (after.has(id)) continue
      const ref = refs.get(id)
      if (!tool.deleted) throw new NotYetAvailable('Move the tool to Trash before deleting it.')
      if (ref) await call(at('tools/' + ref.id), { method: 'DELETE', revision: ref.revision })
      refs.delete(id)
      saved = {
        ...saved,
        catalog: { ...saved.catalog!, entries: (saved.catalog?.entries ?? []).filter((x) => x.id !== id) },
      }
      last = saved
    }
    for (const [id, tool] of after) {
      const old = tools(saved).get(id)
      if (old && same(old, tool)) continue
      await saveTool(old, tool)
      saved = {
        ...saved,
        catalog: {
          ...saved.catalog!,
          entries: [...(saved.catalog?.entries ?? []).filter((x) => x.id !== id), tool],
        },
      }
      last = saved
    }
    last = next
  }

  return { mode: 'server' as const, load, save }
}
