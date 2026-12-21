import assert from 'node:assert/strict'
import test from 'node:test'
import { NotYetAvailable, serverStore, subscriptionInput, toolEntry, toolInput } from '../lib/serverStore.ts'
import { client, ApiError } from '../lib/api.ts'
import { advance } from '../lib/tracker.ts'
import { reverseEntry, settle } from '../lib/finance.ts'

const W = '11111111-1111-4111-8111-111111111111'
const seed = () => ({
  items: [],
  events: [],
  revision: 1,
  catalog: { entries: [], collections: [], templates: [] },
})

// A tiny in-memory stand-in for the v2 tools and subscriptions API.
function fakeApi() {
  const tools = new Map()
  const plans = new Map()
  const ledgers = new Map()
  const favorites = new Set()
  const calls = []
  let n = 0
  const nextId = () => '00000000-0000-4000-8000-' + String(++n).padStart(12, '0')
  const table = (name) => (name === 'tools' ? tools : name === 'subscriptions' ? plans : undefined)
  const find = (id) => tools.get(id) ?? plans.get(id)
  const call = async (path, init = {}) => {
    calls.push({ path, ...init })
    const method = init.method ?? 'GET'
    if (path === 'workspaces') return { body: { entries: [{ id: W, kind: 'personal' }] } }
    const url = new URL('http://x/' + path)
    const parts = url.pathname.split('/').filter(Boolean)
    const rows = table(parts[2])
    if (parts[2] === 'subscriptions' && parts[4] === 'payments' && method === 'GET')
      return { body: { entries: [...(ledgers.get(parts[3]) ?? [])].reverse() } }
    if (parts[2] === 'subscriptions' && parts.length === 4 && method === 'GET')
      return { body: plans.get(parts[3]), revision: plans.get(parts[3]).revision }
    if (parts[2] === 'subscriptions' && parts.length > 4 && method === 'POST') {
      const plan = plans.get(parts[3])
      if (plan.revision !== init.revision) throw new ApiError('stale', 412)
      const ledger = ledgers.get(plan.id) ?? []
      ledgers.set(plan.id, ledger)
      const money = (amount) => ({ amount: Number(amount).toFixed(2), currency: plan.cost.currency })
      let line
      if (parts[4] === 'settlements') {
        const b = init.body
        const due = plan.renewal
        const paid = ledger
          .filter((l) => l.dueOn === due && l.action === 'Payment' && !l.movedTo && !l.reversed)
          .reduce((s, l) => s + Number(l.amount.amount), 0)
        const bill = Number(b.actual ?? plan.cost.amount)
        const closes = b.waive || Number(b.amount) + paid === bill
        const movedTo = closes
          ? advance({ renewal: due, cycle: plan.cycle, anchorDay: plan.anchorDay })
          : undefined
        line = {
          action: b.waive ? 'Waiver' : 'Payment',
          date: b.date,
          amount: money(b.amount),
          actual: money(bill),
          dueOn: due,
          ...(movedTo ? { movedTo } : {}),
          ...(b.waive ? { waived: money(bill - paid) } : {}),
          ...(b.note ? { note: b.note } : {}),
        }
        if (movedTo) plan.renewal = movedTo
      } else {
        const target = ledger.find((l) => l.id === parts[5])
        target.reversed = true
        plan.renewal = target.dueOn
        line = {
          action: 'Reversal',
          date: init.body.date,
          amount: target.amount,
          reversesId: target.id,
          dueOn: target.dueOn,
          note: init.body.reason,
        }
      }
      plan.revision += 1
      const row = { id: nextId(), createdAt: new Date().toISOString(), sequence: ledger.length + 1, ...line }
      ledger.push(row)
      return { body: row }
    }
    if (rows && parts.length === 3 && method === 'GET') {
      const archived = url.searchParams.get('archived') === 'true'
      const fav = url.searchParams.get('favorite') === 'true'
      return {
        body: {
          entries: [...rows.values()].filter(
            (t) => !!t.archivedAt === archived && (!fav || favorites.has(t.id)),
          ),
        },
      }
    }
    if (rows && method === 'POST') {
      const id = nextId()
      const now = new Date().toISOString()
      const row = {
        id,
        revision: 1,
        createdAt: now,
        updatedAt: now,
        archivedAt: null,
        departments: [],
        ...init.body,
      }
      if (parts[2] === 'subscriptions') row.anchorDay = Number(row.renewal.slice(-2))
      rows.set(id, row)
      return { body: row, revision: 1 }
    }
    if (rows && method === 'PUT') {
      const row = rows.get(parts[3])
      if (row.revision !== init.revision) throw new ApiError('stale', 412)
      const next = { ...row, departments: [], ...init.body, revision: row.revision + 1 }
      rows.set(row.id, next)
      return { body: next, revision: next.revision }
    }
    if (parts[2] === 'archive') {
      for (const t of init.body.targets) {
        const row = find(t.id)
        if (row.revision !== t.revision) throw new ApiError('stale', 412)
        row.revision += 1
        row.archivedAt = init.body.action === 'archive' ? new Date().toISOString() : null
      }
      return { body: undefined }
    }
    if (rows && method === 'DELETE') {
      const row = rows.get(parts[3])
      if (!row.archivedAt) throw new ApiError('live', 409)
      if (row.revision !== init.revision) throw new ApiError('stale', 412)
      rows.delete(row.id)
      return { body: undefined }
    }
    if (parts[2] === 'favorites') {
      if (init.body.favorite) favorites.add(init.body.target.id)
      else favorites.delete(init.body.target.id)
      return { body: undefined }
    }
    throw new Error('unexpected ' + method + ' ' + path)
  }
  return { call, calls, tools, plans, ledgers, favorites }
}

const tool = (over = {}) => ({
  kind: 'tool',
  id: crypto.randomUUID(),
  workspace: 'personal',
  name: 'Figma',
  description: '',
  category: 'Design',
  department: 'Studio',
  website: 'https://figma.com',
  access: 'Subscription',
  status: 'Active',
  collections: [],
  attachments: [],
  modified: 1,
  ...over,
})
const withEntries = (state, entries) => ({
  ...state,
  revision: state.revision + 1,
  catalog: { ...state.catalog, entries },
})

test('maps tools to and from the API without losing departments', () => {
  const input = toolInput(tool({ departments: ['Studio', 'Marketing', 'Studio'], website: ' ' }))
  assert.deepEqual(input, {
    name: 'Figma',
    description: '',
    category: 'Design',
    department: 'Studio',
    departments: ['Studio', 'Marketing'],
    website: null,
    access: 'Subscription',
    status: 'Active',
  })
  assert.equal('department' in toolInput(tool({ department: '' })), false)
  const entry = toolEntry(
    {
      id: 'a',
      revision: 2,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-02T00:00:00Z',
      archivedAt: '2026-01-03T00:00:00Z',
      name: 'A',
      description: '',
      category: 'C',
      departments: ['X', 'Y'],
      department: 'X',
      website: null,
      access: 'Free',
      status: 'Inactive',
    },
    'local-id',
    true,
  )
  assert.equal(entry.id, 'local-id')
  assert.equal(entry.website, '')
  assert.deepEqual(entry.departments, ['X', 'Y'])
  assert.equal(entry.favorite, true)
  assert.equal(entry.deleted, Date.parse('2026-01-03T00:00:00Z'))
})

test('creates, edits, stars, archives and restores tools on the server', async () => {
  const api = fakeApi()
  const store = serverStore(api.call)
  let state = await store.load(seed)
  assert.deepEqual(state.catalog.entries, [])

  const figma = tool()
  state = withEntries(state, [figma])
  await store.save(state)
  assert.equal(api.tools.size, 1)
  const created = api.calls.find((c) => c.method === 'POST')
  assert.equal(created.key, figma.id)

  const edited = { ...figma, name: 'Figma Pro', favorite: true }
  state = withEntries(state, [edited])
  await store.save(state)
  const row = [...api.tools.values()][0]
  assert.equal(row.name, 'Figma Pro')
  assert.equal(row.revision, 2)
  assert.ok(api.favorites.has(row.id))

  state = withEntries(state, [{ ...edited, deleted: 5 }])
  await store.save(state)
  assert.ok(row.archivedAt || api.tools.get(row.id).archivedAt)
  state = withEntries(state, [{ ...edited }])
  await store.save(state)
  assert.equal(api.tools.get(row.id).archivedAt, null)

  // Saving the same state again makes no calls.
  const before = api.calls.length
  state = withEntries(state, [{ ...edited }])
  await store.save(state)
  assert.equal(api.calls.length, before)

  // A fresh load (another device) sees the same tool, starred.
  const other = await serverStore(api.call).load(seed)
  assert.equal(other.catalog.entries.length, 1)
  assert.equal(other.catalog.entries[0].name, 'Figma Pro')
  assert.equal(other.catalog.entries[0].favorite, true)
})

test('refuses parts that are not on the server yet and stale tabs', async () => {
  const api = fakeApi()
  const store = serverStore(api.call)
  const state = await store.load(seed)
  await assert.rejects(store.save({ ...state, revision: state.revision + 2 }), /another tab/)
  await assert.rejects(
    store.save(withEntries(state, [{ ...tool(), kind: 'record' }])),
    (e) => e instanceof NotYetAvailable,
  )
  const kept = withEntries(state, [tool()])
  await store.save(kept)
  await assert.rejects(store.save(withEntries(kept, [])), /Move the item to Trash/)
})

test('deletes a trashed tool for good at its current revision', async () => {
  const api = fakeApi()
  const store = serverStore(api.call)
  let state = await store.load(seed)
  const figma = tool()
  state = withEntries(state, [figma])
  await store.save(state)
  state = withEntries(state, [{ ...figma, deleted: 9 }])
  await store.save(state)
  state = withEntries(state, [])
  await store.save(state)
  const removed = api.calls.find((c) => c.method === 'DELETE')
  assert.equal(removed.revision, 2)
  assert.equal(api.tools.size, 0)
})

const plan = (over = {}) => ({
  kind: 'subscription',
  id: crypto.randomUUID(),
  workspace: 'personal',
  name: 'Figma seats',
  description: '',
  category: 'Design',
  department: 'Studio',
  status: 'Active',
  cost: 100,
  currency: 'GHS',
  cycle: 'Monthly',
  renewal: '2026-10-31',
  anchorDay: 31,
  plan: '',
  seats: 2,
  payments: [],
  collections: [],
  attachments: [],
  modified: 1,
  ...over,
})

test('maps subscription terms for the API', () => {
  const pct = subscriptionInput(plan({ basis: 'Percentage', rate: 2.5, baseAmount: 1000, cost: 25 }), null)
  assert.deepEqual(pct.cost, { amount: '1000', currency: 'GHS' })
  assert.equal(pct.rate, '2.5')
  assert.equal(pct.baseAmount, '1000')
  const range = subscriptionInput(
    plan({ basis: 'Range', upper: 150.5, departments: ['Studio', 'Ops'] }),
    't1',
  )
  assert.equal(range.upper, '150.5')
  assert.equal(range.toolId, 't1')
  assert.deepEqual(range.departments, ['Studio', 'Ops'])
  assert.equal(subscriptionInput(plan(), null).basis, 'Exact')
})

test('saves subscriptions linked to tools, with partial payments, waivers and reversals', async () => {
  const api = fakeApi()
  const store = serverStore(api.call)
  let state = await store.load(seed)
  const figma = tool()
  let seats = plan({ toolId: figma.id })
  state = withEntries(state, [figma, seats])
  await store.save(state)
  const row = [...api.plans.values()][0]
  assert.equal(row.toolId, [...api.tools.values()][0].id)

  // Pay 40 of 100: the period stays open on both sides.
  seats = settle(seats, { date: '2026-11-01', amount: 40 })
  state = withEntries(state, [figma, seats])
  await store.save(state)
  assert.equal(api.plans.get(row.id).renewal, '2026-10-31')
  // Pay the rest: the server moves the renewal and no extra edit is sent.
  seats = settle(seats, { date: '2026-11-02', amount: 60 })
  state = withEntries(state, [figma, seats])
  const puts = api.calls.filter((c) => c.method === 'PUT').length
  await store.save(state)
  assert.equal(api.plans.get(row.id).renewal, '2026-11-30')
  assert.equal(api.calls.filter((c) => c.method === 'PUT').length, puts)

  // Undo the last payment: the server reverses the matching line.
  const lastPaid = seats.payments.at(-1)
  seats = reverseEntry(seats, lastPaid.id, 'Entered twice')
  state = withEntries(state, [figma, seats])
  await store.save(state)
  const ledger = api.ledgers.get(row.id)
  assert.equal(ledger.at(-1).action, 'Reversal')
  assert.equal(ledger.at(-1).reversesId, ledger[1].id)
  assert.equal(api.plans.get(row.id).renewal, '2026-10-31')

  // Waive what is left with a reason.
  seats = settle(seats, { date: '2026-11-03', amount: 0, waive: true, note: 'Credit' })
  state = withEntries(state, [figma, seats])
  await store.save(state)
  assert.equal(api.ledgers.get(row.id).at(-1).action, 'Waiver')

  // Another device sees the same plan, link and ledger.
  const other = await serverStore(api.call).load(seed)
  const copy = other.catalog.entries.find((x) => x.kind === 'subscription')
  const linked = other.catalog.entries.find((x) => x.kind === 'tool')
  assert.equal(copy.toolId, linked.id)
  assert.equal(copy.renewal, '2026-11-30')
  assert.deepEqual(
    copy.payments.map((p) => [p.action, p.amount]),
    [
      ['Payment', 40],
      ['Payment', 60],
      ['Reversal', -60],
      ['Waiver', 0],
    ],
  )
  assert.equal(copy.payments[2].reversalOf, copy.payments[1].id)
  // Reloading this device changes nothing.
  assert.equal(await store.load(seed), state)
})

test('a load after saving keeps the ids the page already uses', async () => {
  const api = fakeApi()
  const store = serverStore(api.call)
  let state = await store.load(seed)
  const figma = tool()
  state = withEntries(state, [figma])
  await store.save(state)
  const again = await store.load(seed)
  assert.equal(again, state)
  assert.equal(again.catalog.entries[0].id, figma.id)
})

test('the API client sends revisions and keys and explains failures', async () => {
  const seen = []
  const call = client(async (url, init) => {
    seen.push({ url, init })
    return url.endsWith('/bad')
      ? new Response('{"code":"X"}', { status: 412 })
      : new Response('{"ok":1}', { status: 200, headers: { etag: '"4"' } })
  })
  const result = await call('workspaces/x/tools/1', { method: 'PUT', revision: 3, key: 'k', body: { a: 1 } })
  assert.deepEqual(result, { body: { ok: 1 }, revision: 4 })
  assert.equal(seen[0].url, '/api/v2/workspaces/x/tools/1')
  assert.equal(seen[0].init.headers['if-match'], '"3"')
  assert.equal(seen[0].init.headers['idempotency-key'], 'k')
  await assert.rejects(
    call('bad'),
    (e) => e instanceof ApiError && e.status === 412 && /changed this item/.test(e.message),
  )
})

test('a different account signing in on the same page starts clean', async () => {
  const first = fakeApi()
  const second = fakeApi()
  let current = first
  const OTHER = '22222222-2222-4222-8222-222222222222'
  const call = (path, init) =>
    current === second && path === 'workspaces'
      ? Promise.resolve({ body: { entries: [{ id: OTHER, kind: 'personal' }] } })
      : current.call(current === second ? path.replace(OTHER, W) : path, init)
  const store = serverStore(call)
  let state = await store.load(seed)
  state = withEntries(state, [tool({ name: 'First account tool' })])
  await store.save(state)
  current = second
  const next = await store.load(seed)
  assert.deepEqual(next.catalog.entries, [])
  await store.save(withEntries(next, [tool({ name: 'Second account tool' })]))
  assert.equal(first.tools.size, 1)
  assert.equal([...second.tools.values()][0].name, 'Second account tool')
})
