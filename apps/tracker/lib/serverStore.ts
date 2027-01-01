import { ApiError, client, type Call } from './api.ts'
import { categoryOf } from './tracker.ts'
import type { Catalog, Collection, Entry, Field, Payment, RecordItem, Subscription, Template, Tool, Values } from './tracker.ts'
import type { State, Workspace } from './types.ts'
import type { Handover, Member, ReviewEvent, ReviewState, Role, TeamState } from './team.ts'
import { expensePlan } from './obligations.ts'
import type { Draft, Drafts } from './drafts.ts'
import type { AttachmentList, Attachments, FileTarget } from './attachments.ts'
import type { EmailChoice, EmailDefaults, EmailTarget, ReminderEmails } from './reminderEmails.ts'

// A Store backed by /api/v2. It loads the signed-in person's personal
// workspace, and one of their teams (organization workspaces) as the
// tracker's team workspace, and turns each saved State into the
// API calls for what changed. Tools, subscriptions (with their payment
// ledger), records, approvals and templates are on the server so far;
// lib/features.ts keeps the other parts out of server builds until their
// APIs are connected. Members, invitations and branches change through
// `team`, not through a saved State.

type Row = {
  id: string
  revision: number
  createdAt: string
  updatedAt: string
  archivedAt: string | null
  // Team workspaces only: where the item belongs and who works on it.
  branch?: string | null
  assigneeId?: string | null
}
type ServerTool = Row & {
  name: string
  description: string
  category: string
  department?: string
  departments: string[]
  website: string | null
  access: Tool['access']
  status: Tool['status']
}
type Money = { amount: string; currency: string }
type ServerSubscription = Row & {
  name: string
  description: string
  category: string
  department?: string
  departments?: string[]
  toolId: string | null
  status: Subscription['status']
  cost: Money
  cycle: Subscription['cycle']
  renewal: string
  cancelBy?: string | null
  trialEnds?: string | null
  autoRenew?: boolean | null
  plan: string
  seats: number
  anchorDay: number
  basis?: NonNullable<Subscription['basis']>
  upper?: string
  rate?: string
  baseAmount?: string
}
type ServerPayment = {
  id: string
  createdAt: string
  date: string
  amount: Money
  note?: string
  reversesId?: string
  sequence?: number
  action?: 'Payment' | 'Waiver' | 'Reversal'
  dueOn?: string
  actual?: Money
  waived?: Money
  movedTo?: string
  billBase?: Money
  billRate?: string
  cycleAtEntry?: Subscription['cycle']
  originalAnchor?: number
  planName?: string
  planLabel?: string
}
type ServerTemplate = {
  id: string
  key?: string
  revision: number
  archivedAt: string | null
  version: number
  name: string
  fields: Field[]
  featured?: string[]
  recordOnly?: boolean
}
type ServerRow = { rowId: string; values: Record<string, string | boolean> }
type ServerRecord = Row & {
  name: string
  description: string
  category: string
  department?: string
  departments?: string[]
  templateId: string
  templateVersion: number
  values: Record<string, string | boolean | ServerRow[]>
  status: RecordItem['status']
  followUp: RecordItem['schedule'] | null
  progress: RecordItem['progress'] | null
  occurrences: NonNullable<RecordItem['occurrences']>
  related: { kind: Entry['kind']; id: string } | null
  // Where an expense record's payment history stands, when it has one.
  ledger?: { entries: number; renewal?: string } | null
  reviews?: { state: ReviewState; note: string; byUserId: string; revision: number; at: string }[]
  handovers?: { fromUserId: string | null; toUserId: string | null; byUserId: string; reason: string; at: string }[]
}
type ServerWorkspace = {
  id: string
  name: string
  kind: 'personal' | 'organization'
  branches?: string[]
  you?: { role: Role; branch?: string; department?: string }
}
type ServerMember = {
  userId: string
  name: string
  email?: string
  role: Role
  branch?: string
  department?: string
  isYou: boolean
}
type ServerInvitation = {
  id: string
  role: Role
  name?: string
  email?: string
  branch?: string
  department?: string
  token?: string
}
type ServerCollection = {
  id: string
  key?: string
  shareToken?: string
  name: string
  color: string
  listed: boolean
  allowContributions?: boolean
  commentsEnabled?: boolean
  isOwner?: boolean
  revision: number
  items: { kind: Entry['kind']; id: string; contributedBy?: string }[]
}
type ServerActivity = { id: string; createdAt: string; actorId: string; action: string }
// Everything one person sees in one workspace, in a single answer.
type Snapshot = {
  tools: ServerTool[]
  subscriptions: ServerSubscription[]
  payments: (ServerPayment & { subscriptionId: string })[]
  records: ServerRecord[]
  recordPayments: (ServerPayment & { recordId: string })[]
  // Ids of the items this person starred.
  favorites: string[]
  templates: ServerTemplate[]
  // Older and record-only versions that the records were saved with.
  templateVersions: ServerTemplate[]
  collections: ServerCollection[]
  // Teams only; the last two for supervisors.
  members?: ServerMember[]
  invitations?: ServerInvitation[]
  activity?: ServerActivity[]
}
type Page<T> = { entries: T[]; nextCursor?: string }
type Kept = Tool | Subscription | RecordItem
type Ref = { id: string; revision: number }

export class NotYetAvailable extends Error {}

// Map.groupBy, for phones whose browser does not have it yet.
function groupBy<T>(rows: T[], key: (row: T) => string) {
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const group = groups.get(key(row))
    if (group) group.push(row)
    else groups.set(key(row), [row])
  }
  return groups
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const num = (n: number) => String(Math.round(n * 100) / 100)
const dec = (m: Money | string | undefined) =>
  m === undefined ? undefined : Number(typeof m === 'string' ? m : m.amount)

function departmentsOf(x: { department: string; departments?: string[] }) {
  return [
    ...new Set((x.departments?.length ? x.departments : [x.department]).map((d) => d.trim()).filter(Boolean)),
  ]
}
function departmentsFrom(row: { department?: string; departments?: string[] }) {
  const list = row.departments ?? (row.department ? [row.department] : [])
  return { department: list[0] ?? row.department ?? '', ...(list.length > 1 ? { departments: list } : {}) }
}

export function toolInput(x: Tool) {
  const departments = departmentsOf(x)
  return {
    name: x.name.trim(),
    description: x.description ?? '',
    category: categoryOf(x.category),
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
    ...departmentsFrom(t),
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

// `toolId` is the server id of the linked tool, or null.
export function subscriptionInput(x: Subscription, toolId: string | null) {
  const departments = departmentsOf(x)
  const basis = x.basis ?? 'Exact'
  return {
    name: x.name.trim(),
    description: x.description ?? '',
    category: categoryOf(x.category),
    departments,
    toolId,
    status: x.status,
    cost: { amount: num(basis === 'Percentage' ? (x.baseAmount ?? 0) : x.cost), currency: x.currency },
    cycle: x.cycle,
    renewal: x.renewal,
    cancelBy: x.cancelBy ?? null,
    trialEnds: x.trialEnds ?? null,
    autoRenew: x.autoRenew ?? null,
    plan: (x.plan ?? '').trim(),
    seats: x.seats,
    basis,
    ...(basis === 'Range' && x.upper !== undefined ? { upper: num(x.upper) } : {}),
    ...(basis === 'Percentage' && x.rate !== undefined
      ? { rate: num(x.rate), baseAmount: num(x.baseAmount ?? 0) }
      : {}),
  }
}

export function paymentEntry(p: ServerPayment, id: string, reversalOf?: string): Payment {
  const reversal = p.action === 'Reversal' || !!p.reversesId
  const amount = dec(p.amount) ?? 0
  const waived = dec(p.waived)
  return {
    id,
    date: p.date,
    amount: reversal ? -Math.abs(amount) : amount,
    currency: p.amount.currency as Payment['currency'],
    ...(p.note ? { note: p.note } : {}),
    action: reversal ? 'Reversal' : (p.action ?? 'Payment'),
    ...(reversalOf ? { reversalOf } : {}),
    ...(p.dueOn ? { dueOn: p.dueOn } : {}),
    ...(p.actual ? { actual: dec(p.actual) } : {}),
    ...(waived !== undefined ? { waived: reversal ? -waived : waived } : {}),
    ...(p.movedTo && !reversal ? { movedTo: p.movedTo } : {}),
    ...(p.billBase ? { billBase: dec(p.billBase) } : {}),
    ...(p.billRate ? { billRate: Number(p.billRate) } : {}),
    ...(p.cycleAtEntry ? { cycleAtEntry: p.cycleAtEntry } : {}),
    ...(p.originalAnchor ? { originalAnchor: p.originalAnchor } : {}),
    ...(p.planName ? { planName: p.planName } : {}),
    ...(p.planLabel ? { planLabel: p.planLabel } : {}),
    enteredAt: Date.parse(p.createdAt),
  }
}

export function subscriptionEntry(
  s: ServerSubscription,
  id: string,
  favorite: boolean,
  toolId: string | undefined,
  payments: Payment[],
): Subscription {
  const basis = s.basis ?? 'Exact'
  return {
    kind: 'subscription',
    id,
    workspace: 'personal',
    name: s.name,
    description: s.description,
    category: s.category,
    ...departmentsFrom(s),
    ...(toolId ? { toolId } : {}),
    status: s.status,
    cost: dec(s.cost) ?? 0,
    currency: s.cost.currency as Subscription['currency'],
    cycle: s.cycle,
    renewal: s.renewal,
    ...(s.cancelBy ? { cancelBy: s.cancelBy } : {}),
    ...(s.trialEnds ? { trialEnds: s.trialEnds } : {}),
    ...(typeof s.autoRenew === 'boolean' ? { autoRenew: s.autoRenew } : {}),
    anchorDay: s.anchorDay,
    plan: s.plan,
    seats: s.seats,
    basis,
    ...(s.upper !== undefined ? { upper: dec(s.upper) } : {}),
    ...(s.rate !== undefined ? { rate: dec(s.rate) } : {}),
    ...(s.baseAmount !== undefined ? { baseAmount: dec(s.baseAmount) } : {}),
    payments,
    collections: [],
    attachments: [],
    ...(favorite ? { favorite: true } : {}),
    created: Date.parse(s.createdAt),
    modified: Date.parse(s.updatedAt),
    ...(s.archivedAt ? { deleted: Date.parse(s.archivedAt) } : {}),
  }
}

// A template field as the server takes it: every key the kind uses, and
// nothing else (the server refuses unknown keys).
export function fieldInput(f: Field): Record<string, unknown> {
  return {
    id: f.id,
    label: f.label.trim(),
    required: !!f.required,
    kind: f.kind,
    ...(f.kind === 'choice' ? { options: (f.options ?? []).map((o) => o.trim()) } : {}),
    ...(f.kind === 'group' ? { children: (f.children ?? []).map(fieldInput) } : {}),
    ...((f.kind === 'money' || f.kind === 'calculation') && f.unit ? { unit: f.unit } : {}),
    ...(f.kind === 'calculation' && f.formula
      ? {
          formula: {
            mode: f.formula.mode,
            left: f.formula.left,
            ...(f.formula.mode !== 'sum' && f.formula.right ? { right: f.formula.right } : {}),
            ...((f.formula.mode === 'sum' || f.formula.mode === 'sumProduct') && f.formula.group
              ? { group: f.formula.group }
              : {}),
          },
        }
      : {}),
    ...(f.kind === 'date' && f.due !== undefined ? { due: f.due } : {}),
    ...(f.showWhen ? { showWhen: { source: f.showWhen.source, equals: f.showWhen.equals } } : {}),
  }
}

export function templateInput(t: Template) {
  return {
    name: t.name.trim(),
    fields: t.fields.map(fieldInput),
    ...(t.featured !== undefined ? { featured: t.featured } : {}),
    ...(t.localOnly ? { recordOnly: true } : {}),
  }
}

export function templateEntry(t: ServerTemplate, id: string): Template {
  return {
    id,
    workspace: 'personal',
    name: t.name,
    version: t.version,
    fields: t.fields,
    ...(t.featured ? { featured: t.featured } : {}),
    ...(t.archivedAt ? { archived: true } : {}),
    ...(t.recordOnly ? { localOnly: true } : {}),
  }
}

// The tracker keeps a row's id inside the row as _rowId; the server keeps
// it beside the row's values. Rows without a UUID get a new one.
export function valuesInput(values: Values) {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(values))
    out[key] = Array.isArray(value)
      ? value.map(({ _rowId, ...row }) => ({
          rowId: typeof _rowId === 'string' && UUID.test(_rowId) ? _rowId : crypto.randomUUID(),
          values: row,
        }))
      : value
  return out
}
export function valuesEntry(values: ServerRecord['values']): Values {
  const out: Values = {}
  for (const [key, value] of Object.entries(values))
    out[key] = Array.isArray(value) ? value.map((row) => ({ _rowId: row.rowId, ...row.values })) : value
  return out
}

// Parts of a record the server does not keep yet. Saving one is refused
// rather than dropped. A team record's approvals are kept; a personal
// workspace has no one to approve.
export function unsupportedRecord(x: RecordItem) {
  if (x.reviews?.length && x.workspace !== 'team') return 'Approvals are only for team records.'
  return ''
}

// The review action that moves a record from one state to the next.
export function reviewAction(from: ReviewState, to: ReviewState) {
  if (to === 'Submitted') return 'Submit'
  if (to === 'Approved') return 'Approve'
  if (to === 'Returned') return from === 'Approved' ? 'Reopen' : 'Return'
  if (from === 'Submitted') return 'Withdraw'
  throw new NotYetAvailable('This review step is not available.')
}

// A team member as the tracker shows one.
export function memberEntry(m: ServerMember): Member {
  return {
    id: m.userId,
    name: m.name,
    email: m.email ?? '',
    role: m.role,
    branch: m.branch ?? '',
    department: m.department ?? '',
    state: 'Active',
  }
}
// The tracker assigns work by name, so two members may not share one: members
// with the same name get their email address behind it, or a number where the
// address isn't shown.
export function distinctNames(members: ServerMember[]): ServerMember[] {
  const used = new Set<string>()
  return members.map((m, i) => {
    const alike = members.filter((x) => x.name === m.name)
    let name = alike.length > 1 ? m.name + ' (' + (m.email ?? alike.indexOf(m) + 1) + ')' : m.name
    if (used.has(name)) name += ' #' + (i + 1)
    used.add(name)
    return { ...m, name }
  })
}
// A pending invitation, listed with the members it will join.
export function invitedEntry(i: ServerInvitation): Member {
  return {
    id: 'invite:' + i.id,
    name: i.name || 'Invited ' + i.role.toLowerCase(),
    email: i.email ?? '',
    role: i.role,
    branch: i.branch ?? '',
    department: i.department ?? '',
    state: 'Invited',
  }
}
const activityText: Record<string, string> = {
  'workspace.created': 'created the team workspace',
  'workspace.branches': 'changed the branches',
  'member.joined': 'joined the team',
  'member.left': 'left the team',
  'member.removed': 'removed a member',
  'member.updated': 'changed a member’s branch or department',
  'member.role_changed': 'changed a member’s role',
  'invitation.created': 'created an invitation link',
  'invitation.revoked': 'cancelled an invitation link',
}
export function teamActivity(rows: ServerActivity[], names: Map<string, string>) {
  return rows
    .filter((r) => activityText[r.action])
    .map((r) => ({ at: Date.parse(r.createdAt), message: (names.get(r.actorId) ?? 'A former member') + ' ' + activityText[r.action] }))
}

// An expense record's ledger as the tracker keeps it: the bill worked out
// from the record, with the server's payment history.
export function withLedger(row: RecordItem, renewal: string | undefined, payments: Payment[]): RecordItem {
  if (!payments.length) return row
  const previous = { renewal: renewal ?? '', payments } as Subscription
  return { ...row, expenseLedger: expensePlan({ ...row, expenseLedger: previous }) }
}

// What the server keeps for a record, with its template named the way the
// tracker names it. Used to tell whether anything changed.
export function recordShape(x: RecordItem) {
  const departments = departmentsOf(x)
  return {
    name: x.name.trim(),
    description: x.description ?? '',
    category: categoryOf(x.category),
    departments,
    template: [x.template.id, x.template.version, !!x.template.localOnly],
    values: x.values,
    status: x.status,
    followUp: x.schedule ?? null,
    progress: x.progress ?? null,
    occurrences: x.occurrences ?? [],
    related: x.relatedId ?? null,
  }
}

export function recordEntry(
  r: ServerRecord,
  id: string,
  favorite: boolean,
  template: Template,
  relatedId: string | undefined,
): RecordItem {
  return {
    kind: 'record',
    id,
    workspace: 'personal',
    name: r.name,
    description: r.description,
    category: r.category,
    ...departmentsFrom(r),
    template,
    values: valuesEntry(r.values),
    status: r.status,
    ...(r.followUp ? { schedule: r.followUp } : {}),
    ...(r.progress ? { progress: r.progress } : {}),
    ...(r.occurrences.length ? { occurrences: r.occurrences } : {}),
    ...(relatedId ? { relatedId } : {}),
    collections: [],
    attachments: [],
    ...(favorite ? { favorite: true } : {}),
    created: Date.parse(r.createdAt),
    modified: Date.parse(r.updatedAt),
    ...(r.archivedAt ? { deleted: Date.parse(r.archivedAt) } : {}),
  }
}

// Compares as JSON with object keys in order: the server's JSON columns do
// not keep the order the page wrote them in.
const sorted = (x: unknown): unknown =>
  Array.isArray(x)
    ? x.map(sorted)
    : x && typeof x === 'object'
      ? Object.fromEntries(
          Object.entries(x)
            .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
            .map(([k, v]) => [k, sorted(v)]),
        )
      : x
const same = (a: unknown, b: unknown) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b))
const KEY = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/
// Names one version of a tracker template; a record-only form can share its
// number with a published one.
const versionKey = (t: Template) => t.id + '@' + t.version + (t.localOnly ? '@local' : '')
// Where a team item belongs and who works on it, as the tracker names them.
const placement = (x: Entry) =>
  x.workspace === 'team' ? { branch: x.branch || null, assignee: x.assignee || null } : {}

// Which workspaces the server holds for this account: always the personal
// one, and the team one once the person belongs to a team.
function scope(hasTeam: () => boolean) {
  const kept = (x: { workspace: Workspace }) => x.workspace === 'personal' || (x.workspace === 'team' && hasTeam())
  const entries = (state: State) =>
    new Map((state.catalog?.entries ?? []).filter((x): x is Kept => kept(x)).map((x) => [x.id, x]))
  const others = (state: State) => (state.catalog?.entries ?? []).filter((x) => !kept(x))
  const keptTemplates = (state: State) =>
    new Map((state.catalog?.templates ?? []).filter(kept).map((t) => [t.id, t]))
  const otherTemplates = (state: State) => (state.catalog?.templates ?? []).filter((t) => !kept(t))
  const keptCollections = (state: State) =>
    new Map((state.catalog?.collections ?? []).filter(kept).map((g) => [g.id, g]))
  const otherCollections = (state: State) => (state.catalog?.collections ?? []).filter((g) => !kept(g))
  // What the server keeps for each entry; local-only details such as the
  // modified time do not count as a change.
  const fingerprint = (state: State): unknown[][] =>
    [...entries(state).values()]
      .map((x) => [
        x.id,
        x.kind === 'tool'
          ? toolInput(x)
          : x.kind === 'subscription'
            ? subscriptionInput(x, x.toolId ?? null)
            : recordShape(x),
        x.kind === 'subscription' ? x.payments.map((p) => p.id) : [],
        !!x.deleted,
        !!x.favorite,
        placement(x),
        x.kind === 'record' ? (x.reviews ?? []).map((r) => r.state) : [],
        [...x.collections].sort(),
      ] as unknown[])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0])))
      .concat(
        [...keptTemplates(state).values()]
          .map((t) => [t.id, templateInput(t), !!t.archived, false, false])
          .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
      )
      .concat([[state.catalog?.team ?? null]])
      .concat(
        [...keptCollections(state).values()]
          .map((g) => [g.id, collectionInput(g), contributions(g), shareOf(g), g.owned !== false])
          .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
      )
  return {
    kept,
    entries,
    others,
    keptTemplates,
    otherTemplates,
    keptCollections,
    otherCollections,
    fingerprint,
  }
}

// What the server keeps for a collection.
export function collectionInput(g: Collection) {
  return {
    name: g.name.trim(),
    color: g.color,
    listed: !!g.listed,
    allowContributions: !!g.allowContributions,
    commentsEnabled: !!g.commentsEnabled,
  }
}
// The collection's read-only link, or null.
const shareOf = (g: Collection) => (g.shared && g.shareId ? g.shareId : null)
const contributions = (g: Collection) =>
  (g.contributions ?? []).map((c) => c.tool + ':' + c.by).sort()

// A collection as the tracker keeps it. `id` maps a server item id to the
// id the page uses.
export function collectionEntry(g: ServerCollection, localId: string, w: Workspace, id: (x: string) => string): Collection {
  const by = g.items.filter((i) => i.contributedBy)
  return {
    id: localId,
    workspace: w,
    name: g.name,
    color: g.color,
    ...(g.listed ? { listed: true } : {}),
    ...(g.allowContributions ? { allowContributions: true } : {}),
    ...(g.commentsEnabled ? { commentsEnabled: true } : {}),
    ...(g.isOwner === false ? { owned: false } : {}),
    ...(g.shareToken ? { shared: true, shareId: g.shareToken } : {}),
    ...(by.length ? { contributions: by.map((i) => ({ tool: id(i.id), by: i.contributedBy! })) } : {}),
  }
}

export function serverStore(call: Call = client()) {
  let workspace = ''
  // The team workspace, when the person belongs to one.
  let team: ServerWorkspace | undefined
  // Every team the person belongs to, and the one they want open. Without a
  // choice, or once they left it, that is the team they joined first.
  let teams: ServerWorkspace[] = []
  let chosen: string | undefined
  let last: State | undefined
  // Counts on when another account or team opens, so the page never takes an
  // older state for a newer one, or saves it into the wrong workspace.
  let revision = 0
  // Client id → server id and revision, and back. New entries and payments
  // keep the id the browser gave them until the next full load.
  const refs = new Map<string, Ref>()
  const local = new Map<string, string>()
  const paymentIds = new Map<string, string>()
  const localPayment = new Map<string, string>()
  // Items whose last payment got no answer, so it may be saved already.
  const unanswered = new Set<string>()
  // Tracker template id → server template; server template id → tracker id;
  // tracker template version (versionKey) → server version number.
  const templateRefs = new Map<string, Ref>()
  const templateLocal = new Map<string, string>()
  const versions = new Map<string, number>()
  // Team members: user id → name, and name → user id, since the tracker
  // assigns work by name.
  const names = new Map<string, string>()
  const people = new Map<string, string>()
  const { entries, others, keptTemplates, otherTemplates, keptCollections, otherCollections, fingerprint } =
    scope(() => !!team)
  // Linked items this person can't see, as another branch's tool: server id →
  // kind. Saving sends such a link back as it was instead of dropping it.
  const unseen = new Map<string, Entry['kind']>()
  // Tracker collection id → server collection and revision.
  const collectionRefs = new Map<string, Ref>()
  const collectionLocal = new Map<string, string>()

  const spaceId = (w: Workspace) => (w === 'team' ? team!.id : workspace)
  const at = (path: string, w: Workspace = 'personal') => 'workspaces/' + spaceId(w) + '/' + path

  // The last answer for each workspace, by its server id. The server sends it
  // again only when something in it changed.
  const snapshots = new Map<string, { tag?: string; body: Snapshot }>()
  async function snapshot(w: Workspace) {
    const id = spaceId(w)
    const old = snapshots.get(id)
    const { body, tag, unchanged } = await call<Snapshot>(at('snapshot', w), { known: old?.tag })
    if (unchanged && old) return { body: old.body, unchanged }
    snapshots.set(id, { tag, body })
    return { body, unchanged: false }
  }

  function ledger(rows: ServerPayment[]) {
    return [...rows]
      .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0) || a.createdAt.localeCompare(b.createdAt))
      .map((p) => {
        const id = localPayment.get(p.id) ?? p.id
        paymentIds.set(id, p.id)
        const reversalOf = p.reversesId ? (localPayment.get(p.reversesId) ?? p.reversesId) : undefined
        return paymentEntry(p, id, reversalOf)
      })
  }

  const nameOf = (userId: string | null | undefined) =>
    userId ? (names.get(userId) ?? 'A former member') : undefined
  // A loaded item, moved into the team workspace with its branch, assignee,
  // handovers and approvals when it came from there.
  function place<T extends Entry>(
    entry: T,
    row: Row & Pick<Partial<ServerRecord>, 'reviews' | 'handovers'>,
    w: Workspace,
  ): T {
    if (w !== 'team') return entry
    const reviews: ReviewEvent[] | undefined = row.reviews?.map((r) => ({
      state: r.state,
      at: Date.parse(r.at),
      by: nameOf(r.byUserId)!,
      note: r.note,
      ...(row.branch ? { branch: row.branch } : {}),
    }))
    const handovers: Handover[] | undefined = row.handovers?.map((h) => ({
      at: Date.parse(h.at),
      from: nameOf(h.fromUserId) ?? 'Unassigned',
      to: nameOf(h.toUserId),
      by: nameOf(h.byUserId)!,
      reason: h.reason,
    }))
    return {
      ...entry,
      workspace: 'team',
      ...(row.branch ? { branch: row.branch } : {}),
      ...(row.assigneeId ? { assignee: nameOf(row.assigneeId) } : {}),
      ...(reviews?.length ? { reviews } : {}),
      ...(handovers?.length ? { handovers } : {}),
    }
  }

  // The team as the tracker shows it. Supervisors also see pending
  // invitations and the membership history.
  function teamFrom(space: Snapshot | undefined): TeamState | undefined {
    names.clear()
    people.clear()
    if (!team || !space) return undefined
    const { invitations = [], activity = [] } = space
    const members = distinctNames(space.members ?? [])
    for (const m of members) {
      names.set(m.userId, m.name)
      people.set(m.name, m.userId)
    }
    const you = members.find((m) => m.isYou)
    return {
      name: team.name,
      current: you?.userId ?? '',
      members: [...members.map(memberEntry), ...invitations.map(invitedEntry)],
      branches: team.branches ?? [],
      activity: teamActivity(activity, names),
    }
  }

  async function fetchState(seed: () => State): Promise<State> {
    // Checked on every load: after a sign-out, another person may sign in
    // on the same page, and nothing of the last account may carry over.
    const { body } = await call<Page<ServerWorkspace>>('workspaces?limit=100')
    const personal = body.entries.find((x) => x.kind === 'personal')
    if (!personal) throw new Error('Your workspace is unavailable. Reload and try again.')
    const found = body.entries.filter((x) => x.kind === 'organization')
    const organization = found.find((x) => x.id === chosen) ?? found[0]
    if (personal.id !== workspace || organization?.id !== team?.id) {
      workspace = personal.id
      revision = Math.max(revision, last?.revision ?? 0)
      last = undefined
      for (const map of [
        refs,
        local,
        paymentIds,
        localPayment,
        templateRefs,
        templateLocal,
        versions,
        collectionRefs,
        collectionLocal,
        unseen,
        snapshots,
      ])
        map.clear()
    }
    const sameTeam = same(organization, team)
    team = organization
    teams = found
    const spaces = team ? (['personal', 'team'] as const) : (['personal'] as const)
    const answers = await Promise.all(spaces.map((w) => snapshot(w)))
    if (last && sameTeam && answers.every((x) => x.unchanged)) return last
    const teamState = teamFrom(answers[1]?.body)
    const loaded = answers.map((x, i) => readSpace(spaces[i], x.body))
    const base = last ?? seed()
    const fromServer = loaded.flatMap((x) => x.templates)
    const known = new Set(fromServer.map((t) => t.id))
    // Starter templates stay in the browser until something uses them.
    const templates = [
      ...otherTemplates(base),
      ...[...keptTemplates(base).values()].filter((t) => !known.has(t.id)),
      ...fromServer,
    ]
    const catalog: Catalog = {
      ...base.catalog!,
      entries: [...others(base), ...loaded.flatMap((x) => x.entries)],
      templates,
      collections: [
        ...otherCollections(base),
        ...loaded.flatMap((x) => x.collections),
      ],
    }
    if (teamState) catalog.team = teamState
    else delete catalog.team
    return { ...base, catalog }
  }

  // One workspace's templates and items.
  function readSpace(w: Workspace, space: Snapshot) {
    // The pages list live items first, then those in Trash.
    const liveFirst = <T extends { archivedAt: string | null }>(rows: T[]) => [
      ...rows.filter((x) => !x.archivedAt),
      ...rows.filter((x) => x.archivedAt),
    ]
    const favorites = new Set(space.favorites)
    const seen = new Set([...space.tools, ...space.subscriptions, ...space.records].map((x) => x.id))
    for (const s of space.subscriptions) if (s.toolId && !seen.has(s.toolId)) unseen.set(s.toolId, 'tool')
    for (const { related } of space.records)
      if (related && !seen.has(related.id)) unseen.set(related.id, related.kind)
    const payments = groupBy(space.payments, (p) => p.subscriptionId)
    const recordPayments = groupBy(space.recordPayments, (p) => p.recordId)
    // A template keeps the id the tracker gave it (its key), so starter
    // templates are found by name.
    const templateId = (t: ServerTemplate) => t.key ?? templateLocal.get(t.id) ?? t.id
    const forms = new Map<string, ServerTemplate>()
    const listed = liveFirst(space.templates)
    for (const t of listed) {
      templateRefs.set(templateId(t), { id: t.id, revision: t.revision })
      templateLocal.set(t.id, templateId(t))
      forms.set(t.id + '@' + t.version, t)
    }
    for (const t of space.templateVersions) {
      forms.set(t.id + '@' + t.version, t)
      if (!templateRefs.has(templateId(t))) {
        templateRefs.set(templateId(t), { id: t.id, revision: t.revision })
        templateLocal.set(t.id, templateId(t))
      }
    }
    const form = (t: ServerTemplate, archivedAt = t.archivedAt) => ({
      ...templateEntry({ ...t, archivedAt }, templateId(t)),
      workspace: w,
    })
    const templates = listed.map((t) => {
      const entry = form(t)
      versions.set(versionKey(entry), t.version)
      return entry
    })
    const loaded: Entry[] = liveFirst(space.tools).map((t) => {
      const id = local.get(t.id) ?? t.id
      refs.set(id, { id: t.id, revision: t.revision })
      return place(toolEntry(t, id, favorites.has(t.id)), t, w)
    })
    liveFirst(space.subscriptions).forEach((s) => {
      const id = local.get(s.id) ?? s.id
      refs.set(id, { id: s.id, revision: s.revision })
      const toolId = s.toolId ? (local.get(s.toolId) ?? s.toolId) : undefined
      loaded.push(place(subscriptionEntry(s, id, favorites.has(s.id), toolId, ledger(payments.get(s.id) ?? [])), s, w))
    })
    liveFirst(space.records).forEach((r) => {
      const id = local.get(r.id) ?? r.id
      refs.set(id, { id: r.id, revision: r.revision })
      const template = form(forms.get(r.templateId + '@' + r.templateVersion)!, null)
      versions.set(versionKey(template), template.version)
      const relatedId = r.related ? (local.get(r.related.id) ?? r.related.id) : undefined
      const row = place(recordEntry(r, id, favorites.has(r.id), template, relatedId), r, w)
      loaded.push(withLedger(row, r.ledger?.renewal, ledger(recordPayments.get(r.id) ?? [])))
    })
    // Collections, and which of them each item is in.
    const itemId = (id: string) => local.get(id) ?? id
    const memberOf = new Map<string, string[]>()
    const collections = space.collections.map((g) => {
      const id = collectionLocal.get(g.id) ?? g.key ?? g.id
      collectionRefs.set(id, { id: g.id, revision: g.revision })
      collectionLocal.set(g.id, id)
      for (const item of g.items) memberOf.set(itemId(item.id), [...(memberOf.get(itemId(item.id)) ?? []), id])
      return collectionEntry(g, id, w, itemId)
    })
    const entries = loaded.map((x) => (memberOf.has(x.id) ? { ...x, collections: memberOf.get(x.id)! } : x))
    return { templates, entries, collections }
  }

  // Loads and saves wait for each other. A load that ends after a save, or
  // after the person moved to another team, would bring the older items back.
  let turn: Promise<unknown> = Promise.resolve()
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const result = turn.then(work)
    turn = result.catch(() => {})
    return result
  }

  async function load(seed: () => State): Promise<State> {
    const fresh = await fetchState(seed)
    if (fresh === last) return last
    // A team change (members, branches) shows even when no item changed.
    if (last && same(fingerprint(fresh), fingerprint(last))) return last
    last = { ...fresh, revision: last ? last.revision + 1 : Math.max(revision + 1, fresh.revision) }
    return last
  }

  const kindPath = (x: Kept) =>
    x.kind === 'tool' ? 'tools' : x.kind === 'subscription' ? 'subscriptions' : 'records'
  // The server id of an item another one links to.
  const linked = (id: string | undefined) =>
    id === undefined ? undefined : (refs.get(id)?.id ?? (unseen.has(id) ? id : undefined))
  // What the server keeps, in a form that needs no server calls to work out.
  const basic = (x: Kept) =>
    x.kind === 'tool'
      ? toolInput(x)
      : x.kind === 'subscription'
        ? subscriptionInput(x, linked(x.toolId) ?? null)
        : recordShape(x)
  const plain = (x: Kept) => ({ ...basic(x), ...placement(x) })
  // A team item's branch and assignee as the server takes them.
  function placed(x: Kept) {
    if (x.workspace !== 'team') return {}
    const assigneeId = x.assignee ? people.get(x.assignee) : null
    if (assigneeId === undefined)
      throw new Error(x.assignee + ' is no longer on the team. Choose someone else.')
    return { branch: x.branch || null, assigneeId }
  }
  const input = async (x: Kept) => ({
    ...(x.kind === 'record' ? await recordInput(x) : basic(x)),
    ...placed(x),
  })
  // The state being saved, to find the kind of a record's related item.
  let pending: State | undefined
  // One idempotency key per template version, so a retry after a failure
  // cannot publish the same version twice.
  const attempts = new Map<string, string>()

  // Makes sure the server has this version of the template, publishing it
  // (or keeping it for one record) when it does not, and returns where.
  async function ensureVersion(t: Template) {
    const k = versionKey(t)
    const ref = templateRefs.get(t.id)
    const known = versions.get(k)
    if (ref && known !== undefined) return { id: ref.id, version: known }
    const key = attempts.get(k) ?? crypto.randomUUID()
    attempts.set(k, key)
    // Only supervisors publish a team's templates. Anyone else keeps the
    // form with their record, as the tracker does for their own edits, and
    // leaves the starter's name free for a supervisor to publish.
    const designer = t.workspace !== 'team' || team?.you?.role === 'Supervisor'
    const body = templateInput(designer ? t : { ...t, localOnly: true })
    const { body: made } = ref
      ? await call<ServerTemplate>(at('templates/' + ref.id + '/versions', t.workspace), {
          method: 'POST',
          key,
          revision: ref.revision,
          body,
        })
      : await call<ServerTemplate>(at('templates', t.workspace), {
          method: 'POST',
          key,
          body: { ...body, ...(designer && KEY.test(t.id) ? { key: t.id } : {}) },
        })
    templateRefs.set(t.id, { id: made.id, revision: made.revision })
    templateLocal.set(made.id, t.id)
    versions.set(k, made.version)
    return { id: made.id, version: made.version }
  }

  async function recordInput(x: RecordItem) {
    const problem = unsupportedRecord(x)
    if (problem) throw new NotYetAvailable(problem)
    if (x.template.workspace !== x.workspace)
      throw new NotYetAvailable('Use a template from this workspace for the record.')
    const pin = await ensureVersion(x.template)
    const related = linked(x.relatedId)
    const relatedKind =
      pending?.catalog?.entries.find((e) => e.id === x.relatedId)?.kind ?? unseen.get(x.relatedId ?? '')
    return {
      name: x.name.trim(),
      description: x.description ?? '',
      category: categoryOf(x.category),
      departments: departmentsOf(x),
      templateId: pin.id,
      templateVersion: pin.version,
      values: valuesInput(x.values),
      status: x.status,
      followUp: x.schedule ?? null,
      progress: x.progress ?? null,
      occurrences: x.occurrences ?? [],
      related: related && relatedKind ? { kind: relatedKind, id: related } : null,
    }
  }

  // Publishes new and changed templates and moves them in and out of the
  // archive. Unchanged starter templates stay in the browser.
  async function saveTemplates(before: State, after: State) {
    const old = keptTemplates(before)
    for (const [id, t] of keptTemplates(after)) {
      const prior = old.get(id)
      const changed = !prior || prior.version !== t.version || !same(templateInput(prior), templateInput(t))
      if (changed) await ensureVersion(t)
      if (!!prior?.archived === !!t.archived) continue
      if (!templateRefs.has(id)) await ensureVersion(t)
      const ref = templateRefs.get(id)!
      const { body } = await call<ServerTemplate>(at('templates/' + ref.id + '/archived', t.workspace), {
        method: 'PUT',
        revision: ref.revision,
        body: { archived: !!t.archived },
      })
      ref.revision = body.revision
    }
    for (const id of old.keys())
      if (!keptTemplates(after).has(id) && templateRefs.has(id))
        throw new NotYetAvailable('Archive the template instead of removing it.')
  }

  // Sends the ledger lines added since `before`, in order. Each one moves
  // the subscription's or expense record's revision on by one.
  async function sendPayments(
    ref: Ref,
    kind: 'subscriptions' | 'records',
    w: Workspace,
    before: Payment[],
    after: Payment[],
  ) {
    const known = new Set(before.map((p) => p.id))
    const added = after.filter((p) => !known.has(p.id))
    for (const p of added) {
      const path = at(kind + '/' + ref.id, w)
      const options = {
        method: 'POST',
        key: UUID.test(p.id) ? p.id : crypto.randomUUID(),
        revision: ref.revision,
      }
      const send = () =>
        p.action === 'Reversal'
          ? call<ServerPayment>(
              path + '/payments/' + (paymentIds.get(p.reversalOf ?? '') ?? p.reversalOf) + '/reversals',
              {
                ...options,
                body: { date: p.date, reason: (p.note ?? '').trim().slice(0, 160) || 'Correction' },
              },
            )
          : call<ServerPayment>(path + '/settlements', {
              ...options,
              body: {
                date: p.date,
                amount: num(p.action === 'Waiver' ? 0 : p.amount),
                ...(p.actual !== undefined ? { actual: num(p.actual) } : {}),
                ...(p.billBase !== undefined ? { billBase: num(p.billBase) } : {}),
                ...(p.action === 'Waiver' ? { waive: true } : {}),
                ...(p.note ? { note: p.note } : {}),
              },
            })
      const { body } = await send().catch((error: unknown) => {
        const status = error instanceof ApiError ? error.status : undefined
        if (status === 412 && unanswered.has(ref.id))
          throw new ApiError('Your last try may already be saved. Reload to check before you try again.', 412)
        if (status === 0 || (status !== undefined && status >= 500)) unanswered.add(ref.id)
        throw error
      })
      unanswered.delete(ref.id)
      ref.revision += 1
      paymentIds.set(p.id, body.id)
      localPayment.set(body.id, p.id)
    }
    return added.length > 0
  }

  async function saveEntry(before: Kept | undefined, after: Kept) {
    const w = after.workspace
    let ref = refs.get(after.id)
    if (!ref) {
      const { body } = await call<Row>(at(kindPath(after), w), {
        method: 'POST',
        key: UUID.test(after.id) ? after.id : crypto.randomUUID(),
        body: await input(after),
      })
      ref = { id: body.id, revision: body.revision }
      refs.set(after.id, ref)
      local.set(body.id, after.id)
      before = { ...after, payments: [], reviews: [], deleted: undefined, favorite: undefined } as unknown as Kept
      if (after.kind === 'subscription') await sendPayments(ref, 'subscriptions', w, [], after.payments)
    } else {
      // Settlements and reversals move the schedule on the server, so read
      // the plan back before deciding whether its terms still differ.
      let current: unknown = before && plain(before)
      if (
        after.kind === 'subscription' &&
        (await sendPayments(
          ref,
          'subscriptions',
          w,
          (before as Subscription | undefined)?.payments ?? [],
          after.payments,
        ))
      ) {
        const { body } = await call<ServerSubscription>(at('subscriptions/' + ref.id, w))
        ref.revision = body.revision
        current = plain(place(subscriptionEntry(body, after.id, false, after.toolId, after.payments), body, w))
      }
      // An expense payment moves the record's follow-up on the server too.
      if (
        after.kind === 'record' &&
        (await sendPayments(
          ref,
          'records',
          w,
          (before as RecordItem | undefined)?.expenseLedger?.payments ?? [],
          after.expenseLedger?.payments ?? [],
        ))
      ) {
        const { body } = await call<ServerRecord>(at('records/' + ref.id, w))
        ref.revision = body.revision
        current = plain(place(recordEntry(body, after.id, false, after.template, after.relatedId), body, w))
      }
      if (!same(current, plain(after))) {
        const { body } = await call<Row>(at(kindPath(after) + '/' + ref.id, w), {
          method: 'PUT',
          revision: ref.revision,
          body: await input(after),
        })
        ref.revision = body.revision
      }
    }
    // Approvals: each new step in the record's review history, in order,
    // after any edit it follows (a submitted record can't be edited).
    if (after.kind === 'record') {
      const earlier = (before as RecordItem | undefined)?.reviews ?? []
      const steps = after.reviews ?? []
      if (steps.length < earlier.length) throw new NotYetAvailable('A review step cannot be removed.')
      let state: ReviewState = earlier.at(-1)?.state ?? 'Open'
      for (const step of steps.slice(earlier.length)) {
        const { body } = await call<ServerRecord>(at('records/' + ref.id + '/reviews', w), {
          method: 'POST',
          revision: ref.revision,
          body: { action: reviewAction(state, step.state), ...(step.note ? { note: step.note } : {}) },
        })
        ref.revision = body.revision
        state = step.state
      }
    }
    if (!!before?.deleted !== !!after.deleted) {
      await call(at('archive', w), {
        method: 'POST',
        key: crypto.randomUUID(),
        body: {
          action: after.deleted ? 'archive' : 'restore',
          targets: [{ kind: after.kind, id: ref.id, revision: ref.revision }],
        },
      })
      ref.revision += 1
    }
    if (!!before?.favorite !== !!after.favorite)
      await call(at('favorites', w), {
        method: 'PUT',
        body: { target: { kind: after.kind, id: ref.id }, favorite: !!after.favorite },
      })
  }

  async function save(next: State): Promise<void> {
    if (!last) throw new Error('Your workspace is still loading. Try again in a moment.')
    if (next.revision !== last.revision + 1)
      throw new Error('The workspace changed in another tab. Reload before trying again.')
    if (!team && !same(others(next), others(last)))
      throw new NotYetAvailable('Create or join a team under Team before adding team items.')
    if (
      !same(others(next), others(last)) ||
      !same(otherCollections(next), otherCollections(last)) ||
      !same(otherTemplates(next), otherTemplates(last))
    )
      throw new NotYetAvailable('This part of Tool Tracker is not available in your account yet.')
    // Members, invitations and branches change through `team` below.
    if (!same(next.catalog?.team, last.catalog?.team))
      throw new NotYetAvailable('Team members and branches are managed under Team.')
    pending = next
    const before = entries(last)
    const after = entries(next)
    // Record progress after every call, so a retry after a failure resumes
    // instead of repeating work.
    let saved = last
    const keep = (id: string, entry?: Kept) => {
      const rest = (saved.catalog?.entries ?? []).filter((x) => x.id !== id)
      saved = { ...saved, catalog: { ...saved.catalog!, entries: entry ? [...rest, entry] : rest } }
      last = saved
    }
    await saveTemplates(last, next)
    saved = { ...saved, catalog: { ...saved.catalog!, templates: next.catalog?.templates ?? [] } }
    last = saved
    const groupsBefore = keptCollections(last)
    const groupsAfter = keptCollections(next)
    await saveCollections(groupsBefore, groupsAfter)
    for (const [id, entry] of before) {
      if (after.has(id)) continue
      if (!entry.deleted) throw new NotYetAvailable('Move the item to Trash before deleting it.')
      const ref = refs.get(id)
      if (ref)
        await call(at(kindPath(entry) + '/' + ref.id, entry.workspace), {
          method: 'DELETE',
          revision: ref.revision,
        })
      refs.delete(id)
      keep(id)
    }
    // Tools first, then subscriptions, then records, so a new item can link
    // to one saved in the same change.
    const rank = { tool: 0, subscription: 1, record: 2 }
    const order = [...after].sort(([, a], [, b]) => rank[a.kind] - rank[b.kind])
    for (const [id, entry] of order) {
      const old = entries(saved).get(id)
      if (old && same(old, entry)) continue
      if (old && old.workspace !== entry.workspace)
        throw new NotYetAvailable('Items cannot move between workspaces yet.')
      await saveEntry(old, entry)
      keep(id, entry)
    }
    // Memberships, once every item and collection has a server id.
    for (const [id, entry] of after) {
      const was = new Set(before.get(id)?.collections ?? [])
      const now = new Set(entry.collections)
      for (const g of new Set([...was, ...now])) {
        if (was.has(g) === now.has(g) || !groupsAfter.has(g)) continue
        const group = collectionRefs.get(g)
        const ref = refs.get(id)
        if (!group || !ref) continue
        await call(at('collections/' + group.id + '/items', entry.workspace), {
          method: 'PUT',
          body: { target: { kind: entry.kind, id: ref.id }, included: now.has(g) },
        })
      }
    }
    for (const [id, g] of groupsBefore) {
      if (groupsAfter.has(id)) continue
      const ref = collectionRefs.get(id)
      if (ref) await call(at('collections/' + ref.id, g.workspace), { method: 'DELETE', revision: ref.revision })
      collectionRefs.delete(id)
    }
    last = next
  }

  // New and changed collections. Deleting one waits until its items are saved.
  async function saveCollections(before: Map<string, Collection>, after: Map<string, Collection>) {
    for (const [id, g] of after) {
      const old = before.get(id)
      const ref = collectionRefs.get(id)
      if (!ref) {
        const { body } = await call<ServerCollection>(at('collections', g.workspace), {
          method: 'POST',
          key: UUID.test(id) ? id : crypto.randomUUID(),
          body: collectionInput(g),
        })
        collectionRefs.set(id, { id: body.id, revision: body.revision })
        collectionLocal.set(body.id, id)
        if (shareOf(g)) await share(g)
        continue
      } else if (!old || !same(collectionInput(old), collectionInput(g))) {
        const { body } = await call<ServerCollection>(at('collections/' + ref.id, g.workspace), {
          method: 'PUT',
          revision: ref.revision,
          body: collectionInput(g),
        })
        ref.revision = body.revision
      }
      if (old && shareOf(old) !== shareOf(g)) await share(g)
    }
  }
  // Links use the page's own token (a random UUID), so the link it shows is
  // the one that works.
  async function share(g: Collection) {
    const token = shareOf(g)
    await call(at('collections/' + collectionRefs.get(g.id)!.id + '/share', g.workspace), {
      method: 'PUT',
      body: { token: token && UUID.test(token) ? token : token ? crypto.randomUUID() : null },
    })
  }

  // Team membership. Each call changes the server at once; load again to
  // see the result.
  const teamPath = (path: string) => {
    if (!team) throw new Error('Create or join a team first.')
    return at(path, 'team')
  }
  const userId = (memberId: string) => {
    if (memberId.startsWith('invite:')) throw new Error('This person has not joined yet.')
    return encodeURIComponent(memberId)
  }
  const teamApi = {
    // Teams that share a name get a number, so each can be told apart.
    teams: () =>
      teams.map(({ id, name }, i) => {
        const before = teams.slice(0, i).filter((t) => t.name === name).length
        return { id, name: before ? name + ' (' + (before + 1) + ')' : name }
      }),
    current: () => team?.id,
    // The team that the next load opens.
    choose(id: string | undefined) {
      chosen = id
    },
    // A team that was just started or joined is the one to open.
    async create(name: string) {
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
      const { body } = await call<ServerWorkspace>('workspaces', {
        method: 'POST',
        key: crypto.randomUUID(),
        body: { name: name.trim(), timeZone },
      })
      chosen = body.id
    },
    // Returns the invitation token. It is shown once: share the link privately.
    async invite(entry: Pick<Member, 'name' | 'email' | 'role' | 'branch' | 'department'>) {
      const { body } = await call<ServerInvitation>(teamPath('invitations'), {
        method: 'POST',
        key: crypto.randomUUID(),
        body: {
          role: entry.role,
          ...(entry.name.trim() ? { name: entry.name.trim() } : {}),
          ...(entry.email.trim() ? { email: entry.email.trim() } : {}),
          ...(entry.branch ? { branch: entry.branch } : {}),
          ...(entry.department.trim() ? { department: entry.department.trim() } : {}),
        },
      })
      return body.token ?? ''
    },
    async cancelInvite(memberId: string) {
      await call(teamPath('invitations/' + encodeURIComponent(memberId.replace(/^invite:/, ''))), {
        method: 'DELETE',
      })
    },
    async changeAccess(memberId: string, values: Pick<Member, 'role' | 'branch' | 'department'>) {
      await call(teamPath('members/' + userId(memberId)), {
        method: 'PATCH',
        body: { role: values.role, branch: values.branch || null, department: values.department.trim() || null },
      })
    },
    // Open work goes to `successor` when given, otherwise to the supervisor queue.
    async remove(memberId: string, successor?: string) {
      const handTo = successor ? '?handTo=' + encodeURIComponent(successor) : ''
      await call(teamPath('members/' + userId(memberId) + handTo), { method: 'DELETE' })
    },
    async setBranches(branches: string[]) {
      await call(teamPath('branches'), { method: 'PUT', body: { branches } })
    },
    async accept(token: string) {
      const { body } = await call<ServerWorkspace>('invitations/accept', {
        method: 'POST',
        body: { token: token.trim() },
      })
      chosen = body.id
    },
  }

  // Email reminders: the person's defaults, and their choice for one
  // reminder (a record or subscription that has reached the server).
  const remote = (target: EmailTarget) => {
    const ref = refs.get(target.id)
    if (!ref) throw new Error('Save this item first, then choose its emails.')
    return at('reminder-emails/' + target.kind + '/' + ref.id, target.workspace as Workspace)
  }
  const reminders: ReminderEmails = {
    live: true,
    async defaults() {
      return (await call<EmailDefaults>('me/reminder-emails')).body
    },
    async saveDefaults(days) {
      return (await call<EmailDefaults>('me/reminder-emails', { method: 'PUT', body: days })).body
    },
    async choice(target) {
      remote(target)
      const id = refs.get(target.id)!.id
      const { body } = await call<{ entries: (EmailChoice & { target: { id: string } })[] }>(
        at('reminder-emails', target.workspace as Workspace),
      )
      const found = body.entries.find((x) => x.target.id === id)
      return found
        ? { mode: found.mode, before: found.before ?? [], after: found.after ?? [] }
        : { mode: 'default', before: [], after: [] }
    },
    async choose(target, choice) {
      await call(remote(target), { method: 'PUT', body: choice })
      return choice
    },
  }

  const drafts: Drafts = {
    async available() {
      return (await call<{ enabled: boolean }>('me/drafts')).body.enabled
    },
    async read(workspace, kind, text) {
      return (await call<Draft>(at('drafts', workspace), { method: 'POST', body: { kind, text } })).body
    },
  }
  // Comments on a team collection. They are read when a collection is opened,
  // so they are not part of the loaded workspace.
  const commentsAt = (collectionId: string, rest = '') => {
    const ref = collectionRefs.get(collectionId)
    if (!ref) throw new Error('Save this collection first.')
    return teamPath('collections/' + ref.id + '/comments' + rest)
  }
  const comments: CollectionComments = {
    async list(collectionId) {
      return (await call<{ enabled: boolean; comments: CollectionComment[] }>(commentsAt(collectionId))).body
    },
    async add(collectionId, body) {
      return (await call<CollectionComment>(commentsAt(collectionId), { method: 'POST', body: { body } })).body
    },
    async remove(collectionId, commentId) {
      await call(commentsAt(collectionId, '/' + commentId), { method: 'DELETE' })
    },
  }

  // Files on items that have reached the server.
  const filesAt = (target: FileTarget, rest = '') => at('attachments' + rest, target.workspace)
  const fileQuery = (target: FileTarget, more: Record<string, string> = {}) => {
    const ref = refs.get(target.id)
    if (!ref) throw new Error('Save this item first, then add its files.')
    return '?' + new URLSearchParams({ kind: target.kind, id: ref.id, ...more })
  }
  const attachments: Attachments = {
    async list(target) {
      const { body } = await call<AttachmentList>(filesAt(target, fileQuery(target)))
      return {
        ...body,
        entries: body.entries.map((x) =>
          x.paymentId ? { ...x, paymentId: localPayment.get(x.paymentId) ?? x.paymentId } : x,
        ),
      }
    },
    async add(target, file, key, payment) {
      const paymentId = payment && (paymentIds.get(payment) ?? payment)
      const query = fileQuery(target, { name: file.name, ...(paymentId ? { paymentId } : {}) })
      await call(filesAt(target, query), { method: 'POST', key, file })
    },
    async read(target, id) {
      return (await call<Blob>(filesAt(target, '/' + id + '/content'), { blob: true })).body
    },
    async remove(target, id) {
      await call(filesAt(target, '/' + id), { method: 'DELETE' })
    },
  }
  const lastingId = (id: string) => refs.get(id)?.id ?? id
  return {
    mode: 'server' as const,
    load: (seed: () => State) => inTurn(() => load(seed)),
    save: (next: State) => inTurn(() => save(next)),
    team: teamApi,
    reminders,
    drafts,
    comments,
    attachments,
    lastingId,
  }
}
export type CollectionComment = {
  id: string
  authorName: string
  body: string
  createdAt: string
  isAuthor: boolean
  canDelete: boolean
}
export type CollectionComments = {
  list(collectionId: string): Promise<{ enabled: boolean; comments: CollectionComment[] }>
  add(collectionId: string, body: string): Promise<CollectionComment>
  remove(collectionId: string, commentId: string): Promise<void>
}
export type TeamApi = ReturnType<typeof serverStore>['team']
