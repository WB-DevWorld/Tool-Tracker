import assets from './assets.json' with { type: 'json' }
import { LIMIT, MAX_FILE, ROOT, type Workspace, type Item, type Log, type State } from './types.ts'
import { type Catalog, type Entry, type Template, type Field, currencies } from './tracker.ts'
import { isolate, mergeScope } from './workspace.ts'
import { roleOf } from './team.ts'
import { referenceIds } from './fields.ts'
import { intervals, isDate } from './schedule.ts'
import { amountTypes } from './finance.ts'

// TTBACKUP 1 has no compression, executable fields or paths to extract.
// The header commits to the manifest. Each uploaded file revision has its own
// digest, so verifying even a large backup needs only one file in memory.
const magic = 'TTBACKUP1\n'
const headerSize = magic.length + 64 + 4
const metadataLimit = 16 * 1024 * 1024
const maxRows = 50000
type Manifest = {
  workspace: Workspace
  saved: number
  catalog: Catalog
  items: Item[]
  events: Log[]
  hashes: string[]
}
export type RestorePreview = {
  saved: number
  counts: ReturnType<typeof countBackup>
  state: State
}

function guard(valid: unknown, message = 'This backup contains invalid workspace data.'): asserts valid {
  if (!valid) throw new Error(message)
}
function canManage(data: State, workspace: Workspace): asserts data is State & { catalog: Catalog } {
  guard(
    data.catalog &&
      (workspace === 'personal' ||
        (workspace === 'team' && data.catalog.team && roleOf(data.catalog) === 'Supervisor')),
    'Switch to a supervisor to manage team backups.',
  )
}
const text = (v: unknown): v is string => typeof v === 'string' && v.length <= 262144
const words = (v: unknown): v is string => text(v) && !!v.trim()
const key = (v: unknown) =>
  words(v) &&
  /^[A-Za-z0-9._-]{1,160}$/.test(v) &&
  !Object.hasOwn(Object.prototype, v) &&
  v !== 'prototype' &&
  v !== '.' &&
  v !== '..'
const stamp = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 8640000000000000
const object = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v)
const optionalText = (...fields: unknown[]) => fields.every((v) => v === undefined || text(v))
const optionalFlags = (...fields: unknown[]) =>
  fields.every((v) => v === undefined || typeof v === 'boolean')
const optionalTime = (...fields: unknown[]) => fields.every((v) => v === undefined || stamp(v))
const strings = (v: unknown) => Array.isArray(v) && v.every(text)
const ids = (v: unknown) => Array.isArray(v) && v.every(key)
const amount = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= Number.MAX_SAFE_INTEGER / 100
function validateTree(value: unknown, depth = 0) {
  guard(depth < 28, 'The backup has too many nested fields.')
  if (value === null || value === undefined || typeof value === 'boolean' || text(value)) return
  if (typeof value === 'number') {
    guard(Number.isFinite(value))
    return
  }
  if (Array.isArray(value)) {
    guard(value.length <= maxRows, 'This backup exceeds the row limit.')
    for (const v of value) validateTree(v, depth + 1)
    return
  }
  guard(object(value))
  for (const [k, v] of Object.entries(value as object)) {
    guard(!Object.hasOwn(Object.prototype, k) && k !== 'prototype' && k.length <= 256)
    validateTree(v, depth + 1)
  }
}
function unique(rows: { id: string }[]) {
  guard(Array.isArray(rows) && rows.length <= maxRows)
  const keys = new Set<string>()
  for (const row of rows) {
    guard(object(row) && key(row.id) && !keys.has(row.id), 'A backup ID is invalid or repeated.')
    keys.add(row.id)
  }
  return keys
}
function template(t: Template, space: Workspace) {
  guard(
    t.workspace === space &&
      key(t.id) &&
      words(t.name) &&
      Number.isSafeInteger(t.version) &&
      t.version > 0,
  )
  guard(optionalFlags(t.archived, t.localOnly))
  guard(t.featured === undefined || ids(t.featured))
  function fields(list: Field[], nested = false) {
    unique(list)
    guard(list.length > 0 && list.length <= 512)
    for (const f of list) {
      guard(
        words(f.label) &&
          [
            'text',
            'textarea',
            'email',
            'tel',
            'time',
            'url',
            'number',
            'date',
            'checkbox',
            'choice',
            'group',
            'money',
            'percent',
            'calculation',
            'link',
            'file',
          ].includes(f.kind),
      )
      guard(optionalFlags(f.required, f.due) && (!f.unit || currencies.includes(f.unit)))
      if (f.kind === 'group') {
        guard(!nested && Array.isArray(f.children))
        fields(f.children, true)
      }
      if (f.kind !== 'group') guard(f.children === undefined)
      if (f.options !== undefined) guard(strings(f.options))
      if (f.showWhen !== undefined) guard(key(f.showWhen.source) && text(f.showWhen.equals))
      if (f.formula !== undefined)
        guard(
          ['sum', 'multiply', 'sumProduct', 'percent'].includes(f.formula.mode) &&
            key(f.formula.left) &&
            (!f.formula.right || key(f.formula.right)) &&
            (!f.formula.group || key(f.formula.group)),
        )
    }
  }
  fields(t.fields)
}
function validateCatalog(c: Catalog, space: Workspace, other: Catalog, otherFiles: Set<string>) {
  const otherEntries = new Set(other.entries.map((x) => x.id))
  const otherTemplates = new Set(other.templates.map((x) => x.id))
  const otherCollections = new Set(other.collections.map((x) => x.id))
  // References to permanently removed evidence are legitimate. They must never
  // bind to a matching object in the other workspace.
  const file = (id: string) => key(id) && !otherFiles.has(id)
  const row = (id: string) => key(id) && !otherEntries.has(id)
  unique(c.templates)
  unique(c.collections)
  unique(c.entries)
  for (const t of c.templates) {
    guard(!otherTemplates.has(t.id))
    template(t, space)
  }
  for (const g of c.collections) {
    guard(
      g.workspace === space &&
        !otherCollections.has(g.id) &&
        words(g.name) &&
        text(g.color) &&
        /^#[a-f0-9]{6}$/i.test(g.color),
    )
    guard(!g.shared && !g.shareId && optionalFlags(g.listed, g.allowContributions, g.commentsEnabled))
    if (g.contributions !== undefined)
      guard(Array.isArray(g.contributions) && g.contributions.every((x) => row(x.tool) && text(x.by)))
  }
  function entry(e: Entry, snapshot = false) {
    guard(
      e.workspace === space &&
        row(e.id) &&
        words(e.name) &&
        stamp(e.modified) &&
        text(e.department) &&
        text(e.description) &&
        text(e.category),
    )
    guard(
      optionalText(e.branch, e.assignee) &&
        optionalFlags(e.favorite) &&
        optionalTime(e.created, e.deleted),
    )
    guard(e.departments === undefined || strings(e.departments))
    guard(!e.relatedId || row(e.relatedId))
    guard(
      ids(e.collections) &&
        e.collections.every((k) => !otherCollections.has(k)) &&
        ids(e.attachments) &&
        e.attachments.every(file),
    )
    if (e.pins !== undefined)
      guard(object(e.pins) && Object.entries(e.pins).every(([k, v]) => file(k) && key(v)))
    if (e.kind === 'tool') {
      guard(
        ['Free', 'Licensed', 'Subscription'].includes(e.access) &&
          ['Active', 'Inactive'].includes(e.status) &&
          text(e.website),
      )
      if (e.website) {
        let safe = false
        try {
          const url = new URL(e.website)
          safe = /^https?:\/\//i.test(e.website) && !!url.hostname && !url.username && !url.password
        } catch {
          /* rejected below */
        }
        guard(safe, 'A tool has an invalid website.')
      }
    } else if (e.kind === 'subscription') {
      guard(
        ['Active', 'Paused', 'Cancelled'].includes(e.status) &&
          currencies.includes(e.currency) &&
          amount(e.cost) &&
          e.cost >= 0 &&
          text(e.plan),
      )
      guard(
        ['Weekly', 'Monthly', 'Quarterly', 'Yearly'].includes(e.cycle) &&
          isDate(e.renewal) &&
          Number.isSafeInteger(e.seats) &&
          e.seats > 0,
      )
      guard(
        [e.cancelBy, e.trialEnds].every((v) => v === undefined || (text(v) && isDate(v))) &&
          (!e.cancelBy || e.cancelBy <= e.renewal) &&
          (e.autoRenew === undefined || typeof e.autoRenew === 'boolean'),
      )
      guard(!e.toolId || row(e.toolId))
      guard(!e.basis || amountTypes.includes(e.basis))
      guard([e.rate, e.baseAmount, e.upper].every((v) => v === undefined || amount(v)))
      guard(
        !e.expenseCadence || e.expenseCadence === 'Per event' || intervals.includes(e.expenseCadence),
      )
      guard(
        e.anchorDay === undefined ||
          (Number.isInteger(e.anchorDay) && e.anchorDay >= 1 && e.anchorDay <= 31),
      )
      unique(e.payments)
      for (const p of e.payments) {
        guard(
          amount(p.amount) &&
            isDate(p.date) &&
            (!p.currency || currencies.includes(p.currency)) &&
            (!p.note || text(p.note)),
        )
        guard(
          optionalText(p.note, p.planName, p.planLabel, p.reversalOf, p.cycleAtEntry) &&
            optionalTime(p.enteredAt),
        )
        guard([p.dueOn, p.movedTo].every((v) => v === undefined || (text(v) && isDate(v))))
        guard([p.actual, p.waived, p.billBase, p.billRate].every((v) => v === undefined || amount(v)))
        guard(!p.action || ['Payment', 'Reversal', 'Waiver'].includes(p.action))
        guard(p.action === 'Reversal' || p.amount >= 0)
        if (p.receipt) guard(file(p.receipt.file) && key(p.receipt.version) && words(p.receipt.name))
      }
    } else {
      guard(e.kind === 'record' && ['Complete', 'Draft'].includes(e.status) && object(e.values))
      template(e.template, space)
      const scalar = (v: unknown) => text(v) || typeof v === 'boolean'
      for (const value of Object.values(e.values)) {
        guard(
          scalar(value) ||
            (Array.isArray(value) && value.every((r) => object(r) && Object.values(r).every(scalar))),
        )
      }
      guard(referenceIds(e, 'link').every(row) && referenceIds(e, 'file').every(file))
      for (const f of e.template.fields) {
        const v = e.values[f.id]
        if (v === undefined) continue
        if (f.kind === 'group') guard(Array.isArray(v))
        else guard(scalar(v))
      }
      const follow = (e as { followUpOf?: string }).followUpOf
      if (follow !== undefined) guard(row(follow) && follow !== e.id)
      if (e.expenseLedger !== undefined) {
        guard(e.expenseLedger.kind === 'subscription')
        entry(e.expenseLedger)
      }
      for (const s of [e.schedule, e.progress])
        if (s)
          guard(
            key(s.source) &&
              text(s.date) &&
              (!s.date || isDate(s.date)) &&
              intervals.includes(s.repeat) &&
              Number.isFinite(s.lead) &&
              optionalFlags(s.closed) &&
              (!s.snooze || isDate(s.snooze)),
          )
      if (e.occurrences !== undefined)
        guard(
          Array.isArray(e.occurrences) &&
            e.occurrences.every(
              (x) =>
                optionalText(x.by, x.id) &&
                optionalTime(x.approvedAt) &&
                isDate(x.date) &&
                text(x.due) &&
                text(x.note) &&
                text(x.label),
            ),
        )
      if (e.reviews !== undefined) {
        guard(!snapshot && Array.isArray(e.reviews))
        for (const review of e.reviews) {
          guard(
            ['Open', 'Submitted', 'Returned', 'Approved'].includes(review.state) &&
              stamp(review.at) &&
              text(review.by) &&
              text(review.note),
          )
          const snap = (review as { snapshot?: Entry }).snapshot
          if (snap !== undefined) {
            guard(snap.id === e.id && snap.kind === 'record')
            entry(snap, true)
          }
        }
      }
    }
  }
  for (const e of c.entries) entry(e)
  const t = c.team
  if (space === 'team') {
    guard(
      t &&
        strings(t.branches) &&
        Array.isArray(t.activity) &&
        t.activity.every((a) => stamp(a.at) && text(a.message)),
    )
    unique(t.members)
    for (const m of t.members)
      guard(
        [m.name, m.email, m.branch, m.department].every(text) &&
          ['Supervisor', 'Staff', 'Viewer'].includes(m.role) &&
          ['Active', 'Invited', 'Revoked'].includes(m.state),
      )
    guard(roleOf(c) === 'Supervisor', 'The backup is missing an active supervisor.')
  } else guard(t === undefined)
}
function validate(manifest: Manifest, data: State & { catalog: Catalog }, space: Workspace) {
  const { workspace, items, events, catalog, hashes, saved } = manifest
  guard(space === workspace, 'Choose a backup for the current workspace.')
  guard(
    stamp(saved) &&
      object(catalog) &&
      Array.isArray(hashes) &&
      hashes.every((h) => text(h) && /^[a-f0-9]{64}$/.test(h)),
  )
  guard(
    Array.isArray(events) && events.every((e) => e.workspace === space && text(e.action) && stamp(e.at)),
  )
  unique(items)
  const otherFiles = new Set(data.items.filter((x) => x.workspace !== space).map((x) => x.id))
  const paths = new Map(items.map((x) => [x.id, x]))
  let total = 0
  for (const x of items) {
    guard(
      x.workspace === space &&
        !otherFiles.has(x.id) &&
        x.id !== ROOT &&
        words(x.name) &&
        x.name.length <= 255 &&
        !/^(\.|\.\.)$|[\/\\:\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(x.name),
    )
    guard(optionalTime(x.deleted, x.opened) && optionalText(x.owner) && optionalFlags(x.favorite))
    guard(
      stamp(x.modified) &&
        Array.isArray(x.grants) &&
        x.grants.every((g) => text(g.email) && ['Viewer', 'Editor'].includes(g.role)) &&
        !x.link,
    )
    guard(x.tags === undefined || strings(x.tags))
    guard(
      x.comments === undefined ||
        (Array.isArray(x.comments) && x.comments.every((c) => text(c.message) && stamp(c.at))),
    )
    unique(x.versions)
    guard(
      x.tint
        ? ['blue', 'violet', 'orange', 'teal', 'rose'].includes(x.tint) && !x.versions.length
        : !!x.versions.length,
    )
    let parent = x.parent
    for (let depth = 0; parent !== ROOT; depth++) {
      const folder = paths.get(parent)
      guard(folder?.tint && depth < 256, 'A folder is missing, too deep or contains a cycle.')
      parent = folder.parent
    }
    for (const v of x.versions) {
      guard(
        optionalText(v.note) &&
          stamp(v.at) &&
          Number.isSafeInteger(v.size) &&
          v.size >= 0 &&
          v.size <= MAX_FILE &&
          text(v.type) &&
          v.type.length < 256 &&
          v.blob === undefined,
      )
      total += v.size
      guard(total <= LIMIT, 'The restored workspace would exceed 128 MB.')
      if (v.url !== undefined) {
        guard(text(v.url) && v.url.startsWith('/samples/'), 'Only packaged samples can use a URL.')
        const name = v.url.slice(9)
        guard(
          Object.hasOwn(assets, name) && assets[name as keyof typeof assets] === v.size,
          'Unknown or mismatched sample file.',
        )
      }
    }
  }
  validateCatalog(
    catalog,
    space,
    isolate(data.catalog, space === 'team' ? 'personal' : 'team'),
    otherFiles,
  )
}
async function checksum(blob: Blob) {
  guard(globalThis.crypto?.subtle, 'Use a secure connection or localhost to verify backups.')
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}
export function countBackup(data: State, space: Workspace) {
  canManage(data, space)
  const c = isolate(data.catalog, space)
  const files = data.items.filter((x) => x.workspace === space && !x.tint)
  return {
    entries: c.entries.length,
    templates: c.templates.length,
    payments: c.entries.reduce(
      (n, x) =>
        n +
        (x.kind === 'subscription'
          ? x.payments.length
          : x.kind === 'record'
            ? (x.expenseLedger?.payments.length ?? 0)
            : 0),
      0,
    ),
    files: files.length,
    versions: files.reduce((n, x) => n + x.versions.length, 0),
  }
}
export async function makeBackup(data: State, space: Workspace): Promise<Blob> {
  canManage(data, space)
  const catalog = isolate(data.catalog, space)
  // Recipient tokens are transient, never part of an offline restore.
  catalog.collections = catalog.collections.map(({ shared, shareId, owned, ...group }) => group)
  const bodies: Blob[] = []
  const items = data.items
    .filter((x) => x.workspace === space)
    .map(({ link, versions, ...x }) => ({
      ...x,
      versions: versions.map(({ blob, ...v }) => {
        if (v.url === undefined) {
          guard(
            blob instanceof Blob && blob.size === v.size,
            'A file revision is missing. Restore it before exporting.',
          )
          bodies.push(blob)
        }
        return v
      }),
    }))
  const manifest: Manifest = {
    workspace: space,
    saved: Date.now(),
    catalog,
    items,
    events: data.events.filter((e) => e.workspace === space),
    hashes: [],
  }
  validate(manifest, data, space)
  for (const b of bodies) manifest.hashes.push(await checksum(b))
  const source = JSON.stringify(manifest)
  validateTree(JSON.parse(source))
  const meta = new Blob([source])
  guard(meta.size <= metadataLimit, 'The workspace metadata exceeds 16 MB.')
  const len = new DataView(new ArrayBuffer(4))
  len.setUint32(0, meta.size)
  return new Blob([magic, await checksum(meta), len, meta, ...bodies], {
    type: 'application/octet-stream',
  })
}
export async function previewBackup(blob: Blob, data: State, space: Workspace): Promise<RestorePreview> {
  canManage(data, space)
  guard(
    blob.size <= headerSize + metadataLimit + LIMIT && blob.size > headerSize,
    'The backup is empty or too large.',
  )
  const header = blob.slice(0, headerSize)
  guard(
    (await header.slice(0, magic.length).text()) === magic,
    'Choose a Tool Tracker v0.3 backup (.ttbackup).',
  )
  const size = new DataView(await header.slice(-4).arrayBuffer()).getUint32(0)
  guard(size <= metadataLimit && size + headerSize <= blob.size, 'The backup has an invalid size.')
  let cursor = headerSize + size
  const meta = blob.slice(headerSize, cursor)
  guard(
    (await checksum(meta)) === (await header.slice(magic.length, -4).text()),
    'The backup metadata is damaged.',
  )
  let manifest: Manifest
  try {
    manifest = JSON.parse(await meta.text())
    validateTree(manifest)
    validate(manifest, data, space)
  } catch (e) {
    throw new Error(
      e instanceof Error && e.constructor === Error
        ? e.message
        : 'The workspace format is invalid. Choose another backup.',
    )
  }
  const { catalog, items, events, hashes, saved } = manifest
  let index = 0
  for (const item of items)
    for (const v of item.versions) {
      if (v.url !== undefined) continue
      const bytes = blob.slice(cursor, cursor + v.size, v.type)
      guard(
        bytes.size === v.size && (await checksum(bytes)) === hashes[index++],
        'A file version is missing or damaged.',
      )
      v.blob = bytes
      cursor += v.size
    }
  guard(cursor === blob.size && index === hashes.length, 'Unexpected data in this backup.')
  const log = { action: 'Restored workspace backup', at: Date.now(), workspace: space }
  const state: State = {
    revision: data.revision + 1,
    catalog: mergeScope(data.catalog, space, catalog),
    items: [...items, ...data.items.filter((i) => i.workspace !== space)],
    events: [log, ...events, ...data.events.filter((e) => e.workspace !== space)].sort(
      (a, b) => b.at - a.at,
    ),
  }
  return { saved, counts: countBackup(state, space), state }
}
