import { client, type Call } from './api.ts'
import type { Entry, Payment, Subscription, Tool } from './tracker.ts'
import type { State } from './types.ts'

// A Store backed by /api/v2. It loads the signed-in person's personal
// workspace and turns each saved State into the API calls for what
// changed. Tools and subscriptions (with their payment ledger) are on the
// server so far; lib/features.ts keeps the other parts out of server
// builds until their APIs are connected.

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
type Page<T> = { entries: T[]; nextCursor?: string }
type Kept = Tool | Subscription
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

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const kept = (x: Entry): x is Kept =>
  (x.kind === 'tool' || x.kind === 'subscription') && x.workspace === 'personal'
const entries = (state: State) => new Map((state.catalog?.entries ?? []).filter(kept).map((x) => [x.id, x]))
const others = (state: State) => (state.catalog?.entries ?? []).filter((x) => !kept(x))
// What the server keeps for each entry; local-only details such as the
// modified time do not count as a change.
const fingerprint = (state: State) =>
  [...entries(state).values()]
    .map((x) => [
      x.id,
      x.kind === 'tool' ? toolInput(x) : subscriptionInput(x, x.toolId ?? null),
      x.kind === 'subscription' ? x.payments.map((p) => p.id) : [],
      !!x.deleted,
      !!x.favorite,
    ])
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])))

export function serverStore(call: Call = client()) {
  let workspace = ''
  let last: State | undefined
  // Client id → server id and revision, and back. New entries and payments
  // keep the id the browser gave them until the next full load.
  const refs = new Map<string, Ref>()
  const local = new Map<string, string>()
  const paymentIds = new Map<string, string>()
  const localPayment = new Map<string, string>()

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
      for (const map of [refs, local, paymentIds, localPayment]) map.clear()
    }
    const [tools, plans] = await Promise.all([
      both<ServerTool>('tools'),
      both<ServerSubscription>('subscriptions'),
    ])
    const histories = await Promise.all(
      plans.rows.map((s) => all<ServerPayment>(at('subscriptions/' + s.id + '/payments'))),
    )
    const base = last ?? seed()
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
    return { ...base, catalog: { ...base.catalog!, entries: [...others(base), ...loaded] } }
  }

  async function load(seed: () => State): Promise<State> {
    const fresh = await fetchState(seed)
    if (last && same(fingerprint(fresh), fingerprint(last))) return last
    last = { ...fresh, revision: (last?.revision ?? fresh.revision) + (last ? 1 : 0) }
    return last
  }

  const kindPath = (x: Kept) => (x.kind === 'tool' ? 'tools' : 'subscriptions')
  const input = (x: Kept) =>
    x.kind === 'tool' ? toolInput(x) : subscriptionInput(x, (x.toolId && refs.get(x.toolId)?.id) || null)

  // Sends the ledger lines added since `before`, in order. Each one moves
  // the subscription's revision on by one.
  async function sendPayments(ref: Ref, before: Subscription | undefined, after: Subscription) {
    const known = new Set((before?.payments ?? []).map((p) => p.id))
    const added = after.payments.filter((p) => !known.has(p.id))
    for (const p of added) {
      const path = at('subscriptions/' + ref.id)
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
        body: input(after),
      })
      ref = { id: body.id, revision: body.revision }
      refs.set(after.id, ref)
      local.set(body.id, after.id)
      before = { ...after, payments: [], deleted: undefined, favorite: undefined } as Kept
      if (after.kind === 'subscription') await sendPayments(ref, undefined, after)
    } else {
      // Settlements and reversals move the schedule on the server, so read
      // the plan back before deciding whether its terms still differ.
      let current: unknown = before && input(before)
      if (after.kind === 'subscription' && (await sendPayments(ref, before as Subscription, after))) {
        const { body } = await call<ServerSubscription>(at('subscriptions/' + ref.id))
        ref.revision = body.revision
        current = input(subscriptionEntry(body, after.id, false, after.toolId, after.payments))
      }
      if (!same(current, input(after))) {
        const { body } = await call<Row>(at(kindPath(after) + '/' + ref.id), {
          method: 'PUT',
          revision: ref.revision,
          body: input(after),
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
    if (!same(others(next), others(last)) || !same(next.catalog?.collections, last.catalog?.collections))
      throw new NotYetAvailable('This part of Tool Tracker is not available in your account yet.')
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
    for (const [id, entry] of before) {
      if (after.has(id)) continue
      if (!entry.deleted) throw new NotYetAvailable('Move the item to Trash before deleting it.')
      const ref = refs.get(id)
      if (ref) await call(at(kindPath(entry) + '/' + ref.id), { method: 'DELETE', revision: ref.revision })
      refs.delete(id)
      keep(id)
    }
    // Tools first, so a new subscription can link to a tool saved in the
    // same change.
    const order = [...after].sort(([, a], [, b]) => (a.kind === b.kind ? 0 : a.kind === 'tool' ? -1 : 1))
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
