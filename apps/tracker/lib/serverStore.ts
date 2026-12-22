import { client, type Call } from './api.ts'
import type { Entry, Field, Payment, RecordItem, Subscription, Template, Tool, Values } from './tracker.ts'
import type { State } from './types.ts'
import { expensePlan } from './obligations.ts'

// A Store backed by /api/v2. It loads the signed-in person's personal
// workspace and turns each saved State into the API calls for what
// changed. Tools, subscriptions (with their payment ledger), records and
// templates are on the server so far; lib/features.ts keeps the other
// parts out of server builds until their APIs are connected.

type Row = { id: string; revision: number; createdAt: string; updatedAt: string; archivedAt: string | null }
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
}
type Page<T> = { entries: T[]; nextCursor?: string }
type Kept = Tool | Subscription | RecordItem
type Ref = { id: string; revision: number }

export class NotYetAvailable extends Error {}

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
    category: x.category.trim(),
    departments,
    toolId,
    status: x.status,
    cost: { amount: num(basis === 'Percentage' ? (x.baseAmount ?? 0) : x.cost), currency: x.currency },
    cycle: x.cycle,
    renewal: x.renewal,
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
// rather than dropped.
export function unsupportedRecord(x: RecordItem) {
  if (x.reviews?.length) return 'Record approvals are not available in your account yet.'
  return ''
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
    category: x.category.trim(),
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
const kept = (x: Entry): x is Kept => x.workspace === 'personal'
const entries = (state: State) => new Map((state.catalog?.entries ?? []).filter(kept).map((x) => [x.id, x]))
const others = (state: State) => (state.catalog?.entries ?? []).filter((x) => !kept(x))
const personalTemplates = (state: State) =>
  new Map((state.catalog?.templates ?? []).filter((t) => t.workspace === 'personal').map((t) => [t.id, t]))
const otherTemplates = (state: State) =>
  (state.catalog?.templates ?? []).filter((t) => t.workspace !== 'personal')
const KEY = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/
// Names one version of a tracker template; a record-only form can share its
// number with a published one.
const versionKey = (t: Template) => t.id + '@' + t.version + (t.localOnly ? '@local' : '')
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
    ] as unknown[])
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])))
    .concat(
      [...personalTemplates(state).values()]
        .map((t) => [t.id, templateInput(t), !!t.archived, false, false])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    )

export function serverStore(call: Call = client()) {
  let workspace = ''
  let last: State | undefined
  // Client id → server id and revision, and back. New entries and payments
  // keep the id the browser gave them until the next full load.
  const refs = new Map<string, Ref>()
  const local = new Map<string, string>()
  const paymentIds = new Map<string, string>()
  const localPayment = new Map<string, string>()
  // Tracker template id → server template; server template id → tracker id;
  // tracker template version (versionKey) → server version number.
  const templateRefs = new Map<string, Ref>()
  const templateLocal = new Map<string, string>()
  const versions = new Map<string, number>()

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
  const at = (path: string) => 'workspaces/' + workspace + '/' + path
  const both = <T>(path: string) =>
    Promise.all([
      all<T>(at(path)),
      all<T>(at(path + '?archived=true')),
      all<T>(at(path + '?favorite=true')),
      all<T>(at(path + '?favorite=true&archived=true')),
    ]).then(([live, archived, starred, starredArchived]) => ({
      rows: [...live, ...archived],
      favorites: new Set([...starred, ...starredArchived].map((x) => (x as { id: string }).id)),
    }))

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

  async function fetchState(seed: () => State): Promise<State> {
    // Checked on every load: after a sign-out, another person may sign in
    // on the same page, and nothing of the last account may carry over.
    const { body } = await call<Page<{ id: string; kind: string }>>('workspaces')
    const personal = body.entries.find((x) => x.kind === 'personal')
    if (!personal) throw new Error('Your workspace is unavailable. Reload and try again.')
    if (personal.id !== workspace) {
      workspace = personal.id
      last = undefined
      for (const map of [refs, local, paymentIds, localPayment, templateRefs, templateLocal, versions])
        map.clear()
    }
    const [tools, plans, records, live, shelved] = await Promise.all([
      both<ServerTool>('tools'),
      both<ServerSubscription>('subscriptions'),
      both<ServerRecord>('records'),
      all<ServerTemplate>(at('templates')),
      all<ServerTemplate>(at('templates?archived=true')),
    ])
    const histories = await Promise.all(
      plans.rows.map((s) => all<ServerPayment>(at('subscriptions/' + s.id + '/payments'))),
    )
    const recordHistories = await Promise.all(
      records.rows.map((r) =>
        r.ledger?.entries ? all<ServerPayment>(at('records/' + r.id + '/payments')) : [],
      ),
    )
    // A template keeps the id the tracker gave it (its key), so starter
    // templates are found by name.
    const templateId = (t: ServerTemplate) => t.key ?? templateLocal.get(t.id) ?? t.id
    const forms = new Map<string, ServerTemplate>()
    const listed = [...live, ...shelved]
    for (const t of listed) {
      templateRefs.set(templateId(t), { id: t.id, revision: t.revision })
      templateLocal.set(t.id, templateId(t))
      forms.set(t.id + '@' + t.version, t)
    }
    // Records may be pinned to an older or record-only version.
    const pinned = [...new Set(records.rows.map((r) => r.templateId + '@' + r.templateVersion))].filter(
      (k) => !forms.has(k),
    )
    const fetched = await Promise.all(
      pinned.map((k) => {
        const [id, version] = k.split('@')
        return call<ServerTemplate>(at('templates/' + id + '/versions/' + version)).then(({ body }) => body)
      }),
    )
    fetched.forEach((t, i) => forms.set(pinned[i], t))
    for (const t of fetched)
      if (!templateRefs.has(templateId(t))) {
        templateRefs.set(templateId(t), { id: t.id, revision: t.revision })
        templateLocal.set(t.id, templateId(t))
      }
    const base = last ?? seed()
    const serverTemplates = listed.map((t) => {
      const entry = templateEntry(t, templateId(t))
      versions.set(versionKey(entry), t.version)
      return entry
    })
    const known = new Set(serverTemplates.map((t) => t.id))
    // Starter templates stay in the browser until something uses them.
    const templates = [
      ...otherTemplates(base),
      ...[...personalTemplates(base).values()].filter((t) => !known.has(t.id)),
      ...serverTemplates,
    ]
    const loaded: Entry[] = tools.rows.map((t) => {
      const id = local.get(t.id) ?? t.id
      refs.set(id, { id: t.id, revision: t.revision })
      return toolEntry(t, id, tools.favorites.has(t.id))
    })
    plans.rows.forEach((s, i) => {
      const id = local.get(s.id) ?? s.id
      refs.set(id, { id: s.id, revision: s.revision })
      const toolId = s.toolId ? (local.get(s.toolId) ?? s.toolId) : undefined
      loaded.push(subscriptionEntry(s, id, plans.favorites.has(s.id), toolId, ledger(histories[i])))
    })
    records.rows.forEach((r, i) => {
      const id = local.get(r.id) ?? r.id
      refs.set(id, { id: r.id, revision: r.revision })
      const form = forms.get(r.templateId + '@' + r.templateVersion)!
      const template = templateEntry({ ...form, archivedAt: null }, templateId(form))
      versions.set(versionKey(template), form.version)
      const relatedId = r.related ? (local.get(r.related.id) ?? r.related.id) : undefined
      const row = recordEntry(r, id, records.favorites.has(r.id), template, relatedId)
      loaded.push(withLedger(row, r.ledger?.renewal, ledger(recordHistories[i])))
    })
    return {
      ...base,
      catalog: { ...base.catalog!, entries: [...others(base), ...loaded], templates },
    }
  }

  async function load(seed: () => State): Promise<State> {
    const fresh = await fetchState(seed)
    if (last && same(fingerprint(fresh), fingerprint(last))) return last
    last = { ...fresh, revision: (last?.revision ?? fresh.revision) + (last ? 1 : 0) }
    return last
  }

  const kindPath = (x: Kept) =>
    x.kind === 'tool' ? 'tools' : x.kind === 'subscription' ? 'subscriptions' : 'records'
  // What the server keeps, in a form that needs no server calls to work out.
  const plain = (x: Kept) =>
    x.kind === 'tool'
      ? toolInput(x)
      : x.kind === 'subscription'
        ? subscriptionInput(x, (x.toolId && refs.get(x.toolId)?.id) || null)
        : recordShape(x)
  const input = async (x: Kept) => (x.kind === 'record' ? recordInput(x) : plain(x))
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
    const body = templateInput(t)
    const { body: made } = ref
      ? await call<ServerTemplate>(at('templates/' + ref.id + '/versions'), {
          method: 'POST',
          key,
          revision: ref.revision,
          body,
        })
      : await call<ServerTemplate>(at('templates'), {
          method: 'POST',
          key,
          body: { ...body, ...(KEY.test(t.id) ? { key: t.id } : {}) },
        })
    templateRefs.set(t.id, { id: made.id, revision: made.revision })
    templateLocal.set(made.id, t.id)
    versions.set(k, made.version)
    return { id: made.id, version: made.version }
  }

  async function recordInput(x: RecordItem) {
    const problem = unsupportedRecord(x)
    if (problem) throw new NotYetAvailable(problem)
    const pin = await ensureVersion(x.template)
    const related = x.relatedId ? refs.get(x.relatedId) : undefined
    const relatedKind = pending?.catalog?.entries.find((e) => e.id === x.relatedId)?.kind
    return {
      name: x.name.trim(),
      description: x.description ?? '',
      category: x.category.trim(),
      departments: departmentsOf(x),
      templateId: pin.id,
      templateVersion: pin.version,
      values: valuesInput(x.values),
      status: x.status,
      followUp: x.schedule ?? null,
      progress: x.progress ?? null,
      occurrences: x.occurrences ?? [],
      related: related && relatedKind ? { kind: relatedKind, id: related.id } : null,
    }
  }

  // Publishes new and changed templates and moves them in and out of the
  // archive. Unchanged starter templates stay in the browser.
  async function saveTemplates(before: State, after: State) {
    const old = personalTemplates(before)
    for (const [id, t] of personalTemplates(after)) {
      const prior = old.get(id)
      const changed = !prior || prior.version !== t.version || !same(templateInput(prior), templateInput(t))
      if (changed) await ensureVersion(t)
      if (!!prior?.archived === !!t.archived) continue
      if (!templateRefs.has(id)) await ensureVersion(t)
      const ref = templateRefs.get(id)!
      const { body } = await call<ServerTemplate>(at('templates/' + ref.id + '/archived'), {
        method: 'PUT',
        revision: ref.revision,
        body: { archived: !!t.archived },
      })
      ref.revision = body.revision
    }
    for (const id of old.keys())
      if (!personalTemplates(after).has(id) && templateRefs.has(id))
        throw new NotYetAvailable('Archive the template instead of removing it.')
  }

  // Sends the ledger lines added since `before`, in order. Each one moves
  // the subscription's or expense record's revision on by one.
  async function sendPayments(ref: Ref, kind: 'subscriptions' | 'records', before: Payment[], after: Payment[]) {
    const known = new Set(before.map((p) => p.id))
    const added = after.filter((p) => !known.has(p.id))
    for (const p of added) {
      const path = at(kind + '/' + ref.id)
      const options = {
        method: 'POST',
        key: UUID.test(p.id) ? p.id : crypto.randomUUID(),
        revision: ref.revision,
      }
      const { body } =
        p.action === 'Reversal'
          ? await call<ServerPayment>(
              path + '/payments/' + (paymentIds.get(p.reversalOf ?? '') ?? p.reversalOf) + '/reversals',
              {
                ...options,
                body: { date: p.date, reason: (p.note ?? '').trim().slice(0, 160) || 'Correction' },
              },
            )
          : await call<ServerPayment>(path + '/settlements', {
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
      ref.revision += 1
      paymentIds.set(p.id, body.id)
      localPayment.set(body.id, p.id)
    }
    return added.length > 0
  }

  async function saveEntry(before: Kept | undefined, after: Kept) {
    let ref = refs.get(after.id)
    if (!ref) {
      const { body } = await call<Row>(at(kindPath(after)), {
        method: 'POST',
        key: UUID.test(after.id) ? after.id : crypto.randomUUID(),
        body: await input(after),
      })
      ref = { id: body.id, revision: body.revision }
      refs.set(after.id, ref)
      local.set(body.id, after.id)
      before = { ...after, payments: [], deleted: undefined, favorite: undefined } as Kept
      if (after.kind === 'subscription') await sendPayments(ref, 'subscriptions', [], after.payments)
    } else {
      // Settlements and reversals move the schedule on the server, so read
      // the plan back before deciding whether its terms still differ.
      let current: unknown = before && plain(before)
      if (
        after.kind === 'subscription' &&
        (await sendPayments(ref, 'subscriptions', (before as Subscription | undefined)?.payments ?? [], after.payments))
      ) {
        const { body } = await call<ServerSubscription>(at('subscriptions/' + ref.id))
        ref.revision = body.revision
        current = plain(subscriptionEntry(body, after.id, false, after.toolId, after.payments))
      }
      // An expense payment moves the record's follow-up on the server too.
      if (
        after.kind === 'record' &&
        (await sendPayments(
          ref,
          'records',
          (before as RecordItem | undefined)?.expenseLedger?.payments ?? [],
          after.expenseLedger?.payments ?? [],
        ))
      ) {
        const { body } = await call<ServerRecord>(at('records/' + ref.id))
        ref.revision = body.revision
        current = recordShape(recordEntry(body, after.id, false, after.template, after.relatedId))
      }
      if (!same(current, plain(after))) {
        const { body } = await call<Row>(at(kindPath(after) + '/' + ref.id), {
          method: 'PUT',
          revision: ref.revision,
          body: await input(after),
        })
        ref.revision = body.revision
      }
    }
    if (!!before?.deleted !== !!after.deleted) {
      await call(at('archive'), {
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
      await call(at('favorites'), {
        method: 'PUT',
        body: { target: { kind: after.kind, id: ref.id }, favorite: !!after.favorite },
      })
  }

  async function save(next: State): Promise<void> {
    if (!last) throw new Error('Your workspace is still loading. Try again in a moment.')
    if (next.revision !== last.revision + 1)
      throw new Error('The workspace changed in another tab. Reload before trying again.')
    if (
      !same(others(next), others(last)) ||
      !same(next.catalog?.collections, last.catalog?.collections) ||
      !same(otherTemplates(next), otherTemplates(last))
    )
      throw new NotYetAvailable('This part of Tool Tracker is not available in your account yet.')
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
    for (const [id, entry] of before) {
      if (after.has(id)) continue
      if (!entry.deleted) throw new NotYetAvailable('Move the item to Trash before deleting it.')
      const ref = refs.get(id)
      if (ref) await call(at(kindPath(entry) + '/' + ref.id), { method: 'DELETE', revision: ref.revision })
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
      await saveEntry(old, entry)
      keep(id, entry)
    }
    last = next
  }

  return { mode: 'server' as const, load, save }
}
