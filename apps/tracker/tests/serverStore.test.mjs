import assert from 'node:assert/strict'
import test from 'node:test'
import {
  NotYetAvailable,
  reviewAction,
  distinctNames,
  fieldInput,
  serverStore,
  subscriptionInput,
  templateInput,
  toolEntry,
  toolInput,
} from '../lib/serverStore.ts'
import { client, ApiError } from '../lib/api.ts'
import { advance } from '../lib/tracker.ts'
import { reverseEntry, settle } from '../lib/finance.ts'
import { applyExpenseLedger, expensePlan } from '../lib/obligations.ts'

const W = '11111111-1111-4111-8111-111111111111'
const T = '22222222-2222-4222-8222-222222222222'
const ME = 'user-me'
const AMA = 'user-ama'
const seed = () => ({
  items: [],
  events: [],
  revision: 1,
  catalog: { entries: [], collections: [], templates: [] },
})

// A tiny in-memory stand-in for the v2 tools and subscriptions API.
function fakeApi({ team = false, others = [] } = {}) {
  const org = {
    id: T,
    name: 'Studio',
    kind: 'organization',
    branches: ['Osu', 'Kumasi'],
    you: { role: 'Supervisor' },
  }
  const members = [
    { userId: ME, name: 'Jo Lead', email: 'jo@example.com', role: 'Supervisor', isYou: true },
    { userId: AMA, name: 'Ama Mensah', role: 'Staff', branch: 'Osu', department: 'Ops', isYou: false },
  ]
  const invitations = []
  const groups = new Map()
  const tools = new Map()
  const plans = new Map()
  const records = new Map()
  const templates = new Map()
  const ledgers = new Map()
  const favorites = new Set()
  const emailChoices = new Map()
  let emailDefaults = { enabled: false, before: [7, 1, 0], after: [1], sending: false }
  const calls = []
  let n = 0
  const nextId = () => '00000000-0000-4000-8000-' + String(++n).padStart(12, '0')
  const table = (name) =>
    name === 'tools' ? tools : name === 'subscriptions' ? plans : name === 'records' ? records : undefined
  const find = (id) => tools.get(id) ?? plans.get(id) ?? records.get(id)
  // A template is its latest row plus every version, as the server keeps it.
  const form = (t, version = t.version) => {
    const v = t.versions.find((x) => x.version === version)
    return {
      id: t.id,
      ...(t.key ? { key: t.key } : {}),
      revision: t.revision,
      archivedAt: t.archivedAt,
      version: v.version,
      name: v.name,
      fields: v.fields,
      ...(v.featured ? { featured: v.featured } : {}),
      ...(v.recordOnly ? { recordOnly: true } : {}),
    }
  }
  const call = async (path, init = {}) => {
    calls.push({ path, ...init })
    const method = init.method ?? 'GET'
    if (path === 'workspaces' && method === 'POST') {
      team = true
      org.name = init.body.name
      return { body: org }
    }
    if (path === 'workspaces?limit=100')
      return { body: { entries: [{ id: W, name: 'Personal', kind: 'personal' }, ...(team ? [{ ...org }] : []), ...others] } }
    if (path === 'me/reminder-emails') {
      if (method === 'PUT') emailDefaults = { ...init.body, sending: false }
      return { body: emailDefaults }
    }
    if (path === 'invitations/accept') {
      team = true
      return { body: org }
    }
    const url = new URL('http://x/' + path)
    const parts = url.pathname.split('/').filter(Boolean)
    const ws = parts[1]
    if (parts[2] === 'snapshot') {
      const mine = (map) => [...map.values()].filter((row) => row.ws === ws)
      const lines = (map, key) =>
        mine(map).flatMap((row) => (ledgers.get(row.id) ?? []).map((line) => ({ ...line, [key]: row.id })))
      const supervisor = org.you.role === 'Supervisor'
      const used = mine(records).map((r) => r.templateId + '@' + r.templateVersion)
      const body = structuredClone({
        tools: mine(tools),
        subscriptions: mine(plans),
        payments: lines(plans, 'subscriptionId'),
        records: mine(records),
        recordPayments: lines(records, 'recordId'),
        favorites: [...favorites],
        templates: mine(templates).filter((t) => !t.recordOnly).map((t) => form(t)),
        templateVersions: mine(templates).flatMap((t) =>
          t.versions
            .filter((v) => used.includes(t.id + '@' + v.version) && (t.recordOnly || v.version !== t.version))
            .map((v) => form(t, v.version)),
        ),
        collections: mine(groups),
        ...(ws !== W
          ? {
              members,
              ...(supervisor
                ? {
                    invitations,
                    activity: [
                      { id: 'a1', createdAt: new Date(0).toISOString(), actorId: ME, action: 'invitation.created' },
                    ],
                  }
                : {}),
            }
          : {}),
      })
      const tag = JSON.stringify(body)
      return init.known === tag ? { body: undefined, tag, unchanged: true } : { body, tag }
    }
    if (parts[2] === 'reminder-emails') {
      if (method === 'GET')
        return { body: { entries: [...emailChoices.values()].filter((c) => c.ws === ws).map(({ ws: _, ...c }) => c) } }
      const key = parts[3] + ':' + parts[4]
      if (!find(parts[4])) throw new ApiError('Gone', 404)
      if (init.body.mode === 'default') emailChoices.delete(key)
      else emailChoices.set(key, { ws, target: { kind: parts[3], id: parts[4] }, ...init.body })
      return { body: init.body }
    }
    if (parts[2] === 'collections') {
      if (parts.length === 3 && method === 'GET')
        return { body: { entries: [...groups.values()].filter((g) => g.ws === ws) } }
      if (parts.length === 3 && method === 'POST') {
        const g = { id: nextId(), key: init.key, ws, revision: 1, items: [], listed: false, ...init.body }
        groups.set(g.id, g)
        return { body: g }
      }
      const g = groups.get(parts[3])
      if (parts[4] === 'share') {
        if (init.body.token) g.shareToken = init.body.token
        else delete g.shareToken
        return { body: g }
      }
      if (parts[4] === 'comments') {
        g.comments ??= []
        if (method === 'GET') return { body: { enabled: g.commentsEnabled, comments: g.comments } }
        if (method === 'DELETE') g.comments = g.comments.filter((c) => c.id !== parts[5])
        else g.comments.push({ id: nextId(), ...init.body })
        return { body: g.comments.at(-1) }
      }
      if (parts[4] === 'items') {
        const { target, included } = init.body
        g.items = g.items.filter((i) => i.id !== target.id)
        if (included) g.items.push({ kind: target.kind, id: target.id, ...(api.asStaff ? { contributedBy: ME } : {}) })
        return { body: undefined }
      }
      if (g.revision !== init.revision) throw new ApiError('stale', 412)
      if (method === 'DELETE') {
        groups.delete(g.id)
        return { body: undefined }
      }
      Object.assign(g, init.body, { revision: g.revision + 1 })
      return { body: g }
    }
    if (parts[2] === 'members' && method === 'GET') return { body: { entries: members } }
    if (parts[2] === 'members' && method === 'PATCH') {
      Object.assign(members.find((m) => m.userId === parts[3]), init.body)
      return { body: {} }
    }
    if (parts[2] === 'members' && method === 'DELETE') {
      members.splice(members.findIndex((m) => m.userId === parts[3]), 1)
      const handTo = url.searchParams.get('handTo')
      for (const row of [...tools.values(), ...plans.values(), ...records.values()])
        if (row.assigneeId === parts[3]) Object.assign(row, { assigneeId: handTo, revision: row.revision + 1 })
      return { body: undefined }
    }
    if (parts[2] === 'invitations' && method === 'GET') return { body: { entries: invitations } }
    if (parts[2] === 'invitations' && method === 'POST') {
      const made = { id: nextId(), ...init.body, token: 'token-' + n }
      invitations.push(made)
      return { body: made }
    }
    if (parts[2] === 'invitations' && method === 'DELETE') {
      invitations.splice(invitations.findIndex((i) => i.id === parts[3]), 1)
      return { body: undefined }
    }
    if (parts[2] === 'activity')
      return { body: { entries: [{ id: 'a1', createdAt: new Date(0).toISOString(), actorId: ME, action: 'invitation.created' }] } }
    if (parts[2] === 'branches') {
      org.branches = init.body.branches
      return { body: init.body }
    }
    if (parts[2] === 'records' && parts[4] === 'reviews') {
      const r = records.get(parts[3])
      if (r.revision !== init.revision) throw new ApiError('stale', 412)
      const state = { Submit: 'Submitted', Approve: 'Approved', Return: 'Returned', Reopen: 'Returned', Withdraw: 'Open' }[init.body.action]
      r.reviews = [...(r.reviews ?? []), { state, note: init.body.note ?? '', byUserId: ME, revision: r.revision + 1, at: new Date().toISOString() }]
      r.revision += 1
      return { body: r }
    }
    const rows = table(parts[2])
    if (parts[2] === 'templates') {
      if (parts.length === 3 && method === 'GET') {
        const archived = url.searchParams.get('archived') === 'true'
        return {
          body: {
            entries: [...templates.values()]
              .filter((t) => t.ws === ws && !t.recordOnly && !!t.archivedAt === archived)
              .map((t) => form(t)),
          },
        }
      }
      if (parts.length === 3 && method === 'POST') {
        const { key, recordOnly, ...version } = init.body
        if (key && [...templates.values()].some((t) => t.ws === ws && t.key === key)) throw new ApiError('taken', 409)
        const t = {
          id: nextId(),
          ws,
          key,
          revision: 1,
          version: 1,
          archivedAt: null,
          recordOnly: !!recordOnly,
          versions: [{ version: 1, recordOnly: !!recordOnly, ...version }],
        }
        templates.set(t.id, t)
        return { body: form(t), revision: 1 }
      }
      const t = templates.get(parts[3])
      if (parts[4] === 'versions' && method === 'GET') return { body: form(t, Number(parts[5])) }
      if (t.revision !== init.revision) throw new ApiError('stale', 412)
      t.revision += 1
      if (parts[4] === 'archived') {
        t.archivedAt = init.body.archived ? new Date().toISOString() : null
        return { body: form(t), revision: t.revision }
      }
      const { recordOnly, ...version } = init.body
      const next = Math.max(...t.versions.map((v) => v.version)) + 1
      t.versions.push({ version: next, recordOnly: !!recordOnly, ...version })
      if (!recordOnly) Object.assign(t, { version: next, recordOnly: false })
      return { body: form(t, next), revision: t.revision }
    }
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
    // An expense record's ledger moves its follow-up, as the server does.
    if (parts[2] === 'records' && parts[4] === 'payments' && method === 'GET')
      return { body: { entries: [...(ledgers.get(parts[3]) ?? [])].reverse() } }
    if (parts[2] === 'records' && parts.length > 4 && method === 'POST') {
      const r = records.get(parts[3])
      if (r.revision !== init.revision) throw new ApiError('stale', 412)
      const ledger = ledgers.get(r.id) ?? []
      ledgers.set(r.id, ledger)
      const money = (amount) => ({ amount: Number(amount).toFixed(2), currency: r.values.currency })
      const s = r.followUp ?? { source: 'due', date: r.values.due, lead: 7, repeat: 'Monthly' }
      const anchor = s.anchor ?? Number(s.date.slice(-2))
      let line
      let date = s.date
      if (parts[4] === 'settlements') {
        const b = init.body
        const paid = ledger
          .filter((l) => l.dueOn === s.date && l.action === 'Payment' && !l.movedTo && !l.reversed)
          .reduce((sum, l) => sum + Number(l.amount.amount), 0)
        const bill = Number(b.actual ?? r.values.amount)
        const movedTo =
          b.waive || Number(b.amount) + paid === bill
            ? advance({ renewal: s.date, cycle: 'Monthly', anchorDay: anchor })
            : undefined
        line = {
          action: b.waive ? 'Waiver' : 'Payment',
          date: b.date,
          amount: money(b.amount),
          actual: money(bill),
          dueOn: s.date,
          cycleAtEntry: 'Monthly',
          originalAnchor: anchor,
          ...(movedTo ? { movedTo } : {}),
        }
        if (movedTo) date = movedTo
        r.followUp = { ...s, date, closed: false, anchor }
      } else {
        const target = ledger.find((l) => l.id === parts[5])
        target.reversed = true
        date = target.dueOn
        line = {
          action: 'Reversal',
          date: init.body.date,
          amount: target.amount,
          reversesId: target.id,
          dueOn: target.dueOn,
          note: init.body.reason,
        }
        r.followUp = { ...s, date, closed: false, anchor }
      }
      r.values = { ...r.values, due: date }
      r.revision += 1
      const row = { id: nextId(), createdAt: new Date().toISOString(), sequence: ledger.length + 1, ...line }
      ledger.push(row)
      r.ledger = { entries: ledger.length, renewal: line.movedTo ?? line.dueOn }
      return { body: row }
    }
    if (rows && parts.length === 4 && method === 'GET') return { body: rows.get(parts[3]), revision: rows.get(parts[3]).revision }
    if (rows && parts.length === 3 && method === 'GET') {
      const archived = url.searchParams.get('archived') === 'true'
      const fav = url.searchParams.get('favorite') === 'true'
      return {
        body: {
          entries: [...rows.values()].filter(
            (t) => t.ws === ws && !!t.archivedAt === archived && (!fav || favorites.has(t.id)),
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
        ws,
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
  const api = { call, calls, tools, plans, records, templates, ledgers, favorites, members, invitations, org, groups, emailChoices }
  return api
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
    store.save(withEntries(state, [{ ...tool(), workspace: 'team' }])),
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
  assert.deepEqual(result, { body: { ok: 1 }, revision: 4, tag: '"4"' })
  assert.equal(seen[0].url, '/api/v2/workspaces/x/tools/1')
  assert.equal(seen[0].init.headers['if-match'], '"3"')
  assert.equal(seen[0].init.headers['idempotency-key'], 'k')
  await assert.rejects(
    call('bad'),
    (e) => e instanceof ApiError && e.status === 412 && /changed this item/.test(e.message),
  )
})

test('the API client sends the tag it knows and understands "nothing changed"', async () => {
  let sent
  const call = client(async (_, init) => {
    sent = init.headers
    return sent['if-none-match'] === 'W/"a"'
      ? new Response(null, { status: 304 })
      : new Response('{"tools":[]}', { status: 200, headers: { etag: 'W/"a"' } })
  })
  const first = await call('workspaces/x/snapshot')
  assert.equal('if-none-match' in sent, false)
  assert.equal(first.tag, 'W/"a"')
  assert.deepEqual(await call('workspaces/x/snapshot', { known: first.tag }), {
    body: undefined,
    tag: 'W/"a"',
    unchanged: true,
  })
})

test('opening and returning take few requests, however many items there are', async () => {
  const api = fakeApi({ team: true })
  const now = new Date(0).toISOString()
  const row = { revision: 1, createdAt: now, updatedAt: now, archivedAt: null, departments: [], description: '' }
  for (const ws of [W, T])
    for (let i = 0; i < 300; i++) {
      const id = crypto.randomUUID()
      api.plans.set(id, {
        ...row, id, ws, name: 'Plan ' + i, category: 'Design', toolId: null, status: 'Active',
        cost: { amount: '10.00', currency: 'USD' }, cycle: 'Monthly', renewal: '2027-02-01', anchorDay: 1, plan: '', seats: 1,
      })
      api.ledgers.set(id, [
        { id: crypto.randomUUID(), createdAt: now, date: '2027-01-01', amount: { amount: '10.00', currency: 'USD' }, sequence: 1, action: 'Payment' },
      ])
    }
  const store = serverStore(api.call)
  const opened = await store.load(seed)
  assert.equal(opened.catalog.entries.length, 600)
  assert.ok(opened.catalog.entries.every((x) => x.payments.length === 1))
  assert.equal(api.calls.length, 3)

  // Nothing changed: the page keeps the very same state, so it draws nothing.
  api.calls.length = 0
  assert.equal(await store.load(seed), opened)
  assert.equal(api.calls.length, 3)

  // A colleague changes one item: only then is the workspace read again.
  const [plan] = [...api.plans.values()].filter((x) => x.ws === T)
  Object.assign(plan, { name: 'Renamed', revision: 2 })
  const next = await store.load(seed)
  assert.equal(next.catalog.entries.find((x) => x.id === plan.id).name, 'Renamed')
  assert.equal(next.revision, opened.revision + 1)

  // The team's own name counts too, though no item changed.
  api.org.name = 'Studio North'
  assert.equal((await store.load(seed)).catalog.team.name, 'Studio North')
})

test('opens each of several teams, and keeps their items apart', async () => {
  const X = '33333333-3333-4333-8333-333333333333'
  const second = { id: X, name: 'Studio', kind: 'organization', branches: ['Tema'], you: { role: 'Supervisor' } }
  const others = [second]
  const api = fakeApi({ team: true, others })
  const store = serverStore(api.call)
  // Without a choice, or with one that is gone, the first team opens.
  store.team.choose('gone')
  let state = await store.load(seed)
  assert.equal(store.team.current(), T)
  assert.deepEqual(store.team.teams(), [{ id: T, name: 'Studio' }, { id: X, name: 'Studio (2)' }])
  for (const name of ['One', 'Two']) {
    state = withEntries(state, [...state.catalog.entries, tool({ workspace: 'team', name })])
    await store.save(state)
  }
  const first = state

  store.team.choose(X)
  state = await store.load(seed)
  assert.equal(store.team.current(), X)
  assert.deepEqual(state.catalog.team.branches, ['Tema'])
  assert.deepEqual(state.catalog.entries, [])
  // A page still holding the first team can't save it into this one.
  assert.ok(state.revision > first.revision)
  await assert.rejects(store.save(withEntries(first, [tool({ workspace: 'team' })])), /changed in another tab/)
  await store.save(withEntries(state, [tool({ workspace: 'team', name: 'Three' })]))
  const names = (ws) => [...api.tools.values()].filter((t) => t.ws === ws).map((t) => t.name)
  assert.deepEqual([names(T), names(X)], [['One', 'Two'], ['Three']])

  // Someone who loses the open team is back in the other one.
  others.length = 0
  state = await store.load(seed)
  assert.equal(store.team.current(), T)
  assert.deepEqual(state.catalog.entries.map((e) => e.name), ['One', 'Two'])

  // A team that was just joined opens.
  others.push(second)
  const accept = serverStore((path, init) =>
    path === 'invitations/accept' ? Promise.resolve({ body: second }) : api.call(path, init),
  )
  await accept.load(seed)
  await accept.team.accept('token')
  await accept.load(seed)
  assert.equal(accept.team.current(), X)
})

test('an edit keeps links to items this person can’t see', async () => {
  const api = fakeApi({ team: true })
  const lead = serverStore(api.call)
  let state = await lead.load(seed)
  const van = tool({ workspace: 'team', name: 'Van', branch: 'Kumasi' })
  const plan = {
    ...tool({ workspace: 'team' }), kind: 'subscription', name: 'Insurance', status: 'Active', toolId: van.id,
    cost: 10, currency: 'USD', cycle: 'Monthly', renewal: '2027-02-01', anchorDay: 1, plan: '', seats: 1, payments: [],
  }
  const form = serviceForm({ id: 'team-service', workspace: 'team' })
  state = withCatalog(state, [van, plan, visit(form, { workspace: 'team', relatedId: van.id })], [form])
  await lead.save(state)
  const [vanId] = api.tools.keys()

  // Staff of another branch don't get the van, only what links to it.
  const staff = serverStore(async (path, init) => {
    const answer = await api.call(path, init)
    return path.endsWith('/snapshot') && answer.body ? { body: { ...answer.body, tools: [] } } : answer
  })
  state = await staff.load(seed)
  const edited = state.catalog.entries.map((x) => ({ ...x, description: 'Checked' }))
  state = withEntries(state, edited)
  await staff.save(state)
  const [saved] = api.plans.values()
  const [record] = api.records.values()
  assert.deepEqual([saved.description, saved.toolId], ['Checked', vanId])
  assert.deepEqual([record.description, record.related], ['Checked', { kind: 'tool', id: vanId }])

  // Taking the link off still works.
  await staff.save(withEntries(state, edited.map(({ toolId: _, relatedId: __, ...x }) => x)))
  assert.equal([...api.plans.values()][0].toolId, null)
  assert.equal([...api.records.values()][0].related, null)
})

test('a slow load never brings back what was there before a save', async () => {
  const api = fakeApi()
  let release
  let hold
  const store = serverStore(async (path, init) => {
    const answer = await api.call(path, init)
    if (path.endsWith('/snapshot') && hold) await hold
    return answer
  })
  const state = await store.load(seed)
  hold = new Promise((done) => (release = done))
  const slow = store.load(seed)
  const saving = store.save(withEntries(state, [tool({ name: 'New' })]))
  await new Promise((done) => setTimeout(done, 10))
  hold = undefined
  release()
  await Promise.all([slow, saving])
  assert.deepEqual((await store.load(seed)).catalog.entries.map((e) => e.name), ['New'])
})

test('a different account signing in on the same page starts clean', async () => {
  const first = fakeApi()
  const second = fakeApi()
  let current = first
  const OTHER = '22222222-2222-4222-8222-222222222222'
  const call = (path, init) =>
    current === second && path === 'workspaces?limit=100'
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

const serviceForm = (over = {}) => ({
  id: 'personal-service',
  workspace: 'personal',
  name: 'Service visit',
  version: 1,
  featured: ['next'],
  fields: [
    { id: 'next', label: 'Next service', kind: 'date', due: true },
    {
      id: 'parts',
      label: 'Parts',
      kind: 'group',
      children: [
        { id: 'qty', label: 'Qty', kind: 'number', required: true, options: ['stray'] },
        { id: 'price', label: 'Price', kind: 'money', unit: 'USD' },
      ],
    },
    {
      id: 'total',
      label: 'Total',
      kind: 'calculation',
      unit: 'USD',
      formula: { mode: 'sumProduct', left: 'qty', right: 'price', group: 'parts' },
    },
  ],
  ...over,
})
const visit = (template, over = {}) => ({
  kind: 'record',
  id: crypto.randomUUID(),
  workspace: 'personal',
  name: 'AC service',
  description: '',
  category: 'Maintenance',
  department: 'Operations',
  departments: ['Operations', 'Production'],
  template,
  values: {
    next: '2027-03-31',
    parts: [{ _rowId: '6f1c2a4e-2b7d-4c1e-9a55-0d3e8b7f1c22', qty: '2', price: '10.00' }],
    total: '20.00',
  },
  status: 'Complete',
  schedule: { source: 'next', date: '2027-03-31', repeat: 'Quarterly', lead: 14 },
  occurrences: [{ date: '2026-12-21', due: '2026-12-31', note: 'Done', label: 'Q4' }],
  collections: [],
  attachments: [],
  modified: 1,
  ...over,
})
const withCatalog = (state, entries, templates) => ({
  ...state,
  revision: state.revision + 1,
  catalog: { ...state.catalog, entries, templates },
})

test('maps template fields to exactly the keys the server takes', () => {
  const [, group, total] = templateInput(serviceForm()).fields
  assert.deepEqual(group.children[0], { id: 'qty', label: 'Qty', required: true, kind: 'number' })
  assert.deepEqual(total.formula, { mode: 'sumProduct', left: 'qty', right: 'price', group: 'parts' })
  assert.equal(
    'right' in fieldInput({ id: 's', label: 'S', kind: 'calculation', formula: { mode: 'sum', left: 'a', right: 'b' } }).formula,
    false,
  )
})

test('saves a record with its starter template, follow-up and rows, and loads it back', async () => {
  const api = fakeApi()
  const store = serverStore(api.call)
  let state = await store.load(() => ({ ...seed(), catalog: { ...seed().catalog, templates: [serviceForm()] } }))
  const form = serviceForm()
  const linked = tool()
  const row = visit(form, { relatedId: linked.id })
  state = withCatalog(state, [linked, row], [form])
  await store.save(state)
  const [made] = api.templates.values()
  assert.equal(made.key, 'personal-service')
  const [stored] = api.records.values()
  assert.equal(stored.templateId, made.id)
  assert.equal(stored.parts, undefined)
  assert.deepEqual(stored.values.parts[0], {
    rowId: '6f1c2a4e-2b7d-4c1e-9a55-0d3e8b7f1c22',
    values: { qty: '2', price: '10.00' },
  })
  assert.deepEqual(stored.related, { kind: 'tool', id: [...api.tools.values()][0].id })
  assert.deepEqual(stored.departments, ['Operations', 'Production'])
  assert.equal(stored.followUp.repeat, 'Quarterly')

  // A fresh page sees the same record, template and follow-up.
  const fresh = await serverStore(api.call).load(seed)
  const loaded = fresh.catalog.entries.find((x) => x.kind === 'record')
  assert.equal(loaded.template.id, 'personal-service')
  assert.deepEqual(loaded.values.parts, row.values.parts)
  assert.deepEqual(loaded.schedule, row.schedule)
  assert.equal(loaded.occurrences[0].label, 'Q4')
  assert.equal(loaded.relatedId, [...api.tools.values()][0].id)
  assert.deepEqual(
    fresh.catalog.templates.filter((t) => t.id === 'personal-service').map((t) => t.version),
    [1],
  )
})

test('publishes template edits, keeps record-only forms off the list, and archives', async () => {
  const api = fakeApi()
  const store = serverStore(api.call)
  let state = await store.load(seed)
  const v1 = serviceForm({ id: 'mine', name: 'Mine' })
  state = withCatalog(state, [], [v1])
  await store.save(state)
  const v2 = { ...v1, version: 2, name: 'Mine, renamed' }
  state = withCatalog(state, [], [v2])
  await store.save(state)
  const own = { ...v2, version: 3, localOnly: true, name: 'Just this one' }
  state = withCatalog(state, [visit(own)], [v2])
  await store.save(state)
  const [t] = api.templates.values()
  assert.deepEqual(
    t.versions.map((v) => [v.version, v.name, v.recordOnly]),
    [
      [1, 'Mine', false],
      [2, 'Mine, renamed', false],
      [3, 'Just this one', true],
    ],
  )
  assert.equal(t.version, 2)
  state = withCatalog(state, state.catalog.entries, [{ ...v2, archived: true }])
  await store.save(state)
  assert.ok(t.archivedAt)
  const fresh = await serverStore(api.call).load(seed)
  assert.deepEqual(
    fresh.catalog.templates.map((x) => [x.id, x.version, !!x.archived]),
    [['mine', 2, true]],
  )
  const record = fresh.catalog.entries.find((x) => x.kind === 'record')
  assert.deepEqual([record.template.version, record.template.localOnly], [3, true])
})

test('a payment whose answer got lost is not blamed on someone else when it is sent again', async () => {
  const api = fakeApi()
  let lost = false
  const store = serverStore(async (path, init) => {
    const answer = await api.call(path, init)
    if (lost && path.endsWith('/settlements')) throw new ApiError('Tool Tracker is unreachable.', 0)
    return answer
  })
  const start = await store.load(seed)
  const seats = plan({})
  const saved = withEntries(start, [seats])
  await store.save(saved)
  const pay = () => withEntries(saved, [settle(seats, { date: '2026-11-01', amount: 40 })])

  lost = true
  await assert.rejects(store.save(pay()), /unreachable/)
  lost = false
  await assert.rejects(store.save(pay()), /may already be saved/)
  assert.equal([...api.ledgers.values()][0].length, 1)

  // Without a lost answer, a newer version is still someone's change.
  const other = serverStore(api.call)
  const state = await other.load(seed)
  const mine = state.catalog.entries.find((x) => x.kind === 'subscription')
  ;[...api.plans.values()][0].revision += 1
  await assert.rejects(
    other.save(withEntries(state, [settle(mine, { date: '2026-11-02', amount: 10 })])),
    /stale/,
  )
})

test('pays an expense record on the server and loads its ledger back', async () => {
  const api = fakeApi()
  const store = serverStore(api.call)
  let state = await store.load(seed)
  const form = {
    id: 'personal-recurring',
    workspace: 'personal',
    name: 'Recurring expense',
    version: 1,
    fields: [
      { id: 'currency', label: 'Currency', kind: 'choice', options: ['GHS', 'USD'], required: true },
      { id: 'basis', label: 'Amount type', kind: 'choice', options: ['Exact', 'Estimate'], required: true },
      { id: 'amount', label: 'Amount', kind: 'number' },
      { id: 'due', label: 'Due date', kind: 'date', due: true },
    ],
  }
  let bill = {
    ...visit(form),
    name: 'Office internet',
    status: 'Complete',
    values: { currency: 'GHS', basis: 'Exact', amount: '100', due: '2026-10-31' },
  }
  delete bill.schedule
  delete bill.occurrences
  state = withCatalog(state, [bill], [form])
  await store.save(state)
  const [stored] = api.records.values()
  const pay = async (change) => {
    bill = applyExpenseLedger(bill, change(expensePlan(bill)))
    state = withCatalog(state, [bill], [form])
    const puts = api.calls.filter((c) => c.method === 'PUT').length
    await store.save(state)
    // The server moves the follow-up itself, so no edit follows the payment.
    assert.equal(api.calls.filter((c) => c.method === 'PUT').length, puts)
  }

  await pay((l) => settle(l, { date: '2026-11-01', amount: 40 }))
  assert.equal(stored.followUp.date, '2026-10-31')
  await pay((l) => settle(l, { date: '2026-11-02', amount: 60 }))
  assert.deepEqual([stored.followUp.date, stored.followUp.closed, stored.values.due], ['2026-11-30', false, '2026-11-30'])
  await pay((l) => reverseEntry(l, l.payments.at(-1).id, 'Entered twice'))
  assert.equal(stored.followUp.date, '2026-10-31')
  const ledger = api.ledgers.get(stored.id)
  assert.equal(ledger.at(-1).reversesId, ledger[1].id)
  assert.match(api.calls.filter((c) => c.method === 'POST').at(-1).path, /records\/.+\/payments\/.+\/reversals$/)

  // Another device sees the same bill and history.
  const copy = (await serverStore(api.call).load(seed)).catalog.entries.find((x) => x.kind === 'record')
  assert.deepEqual(
    copy.expenseLedger.payments.map((p) => [p.action, p.amount]),
    [
      ['Payment', 40],
      ['Payment', 60],
      ['Reversal', -60],
    ],
  )
  assert.equal(copy.expenseLedger.renewal, '2026-10-31')
  assert.equal(copy.expenseLedger.cost, 100)
  // Reloading this device changes nothing.
  assert.equal(await store.load(seed), state)
})

test('refuses record parts the server does not keep yet', async () => {
  const api = fakeApi()
  const store = serverStore(api.call)
  const state = await store.load(seed)
  const form = serviceForm()
  await assert.rejects(
    store.save(
      withCatalog(state, [visit(form, { reviews: [{ state: 'Submitted', at: 1, by: 'Ama', note: '' }] })], [form]),
    ),
    (e) => e instanceof NotYetAvailable && /team records/.test(e.message),
  )
  assert.equal(api.records.size, 0)
})

test('loads the team workspace with its members, and saves team items by branch and assignee', async () => {
  const api = fakeApi({ team: true })
  api.invitations.push({ id: 'i1', role: 'Viewer', name: 'Kofi', branch: 'Kumasi' })
  const store = serverStore(api.call)
  let state = await store.load(seed)
  const team = state.catalog.team
  assert.equal(team.name, 'Studio')
  assert.equal(team.current, ME)
  assert.deepEqual(team.branches, ['Osu', 'Kumasi'])
  assert.deepEqual(
    team.members.map((m) => [m.id, m.name, m.role, m.branch, m.state]),
    [
      [ME, 'Jo Lead', 'Supervisor', '', 'Active'],
      [AMA, 'Ama Mensah', 'Staff', 'Osu', 'Active'],
      ['invite:i1', 'Kofi', 'Viewer', 'Kumasi', 'Invited'],
    ],
  )
  assert.deepEqual(team.activity.map((a) => a.message), ['Jo Lead created an invitation link'])

  const mine = tool({ name: 'Notes' })
  const shared = tool({ workspace: 'team', name: 'Printer', branch: 'Osu', assignee: 'Ama Mensah' })
  state = withEntries(state, [mine, shared])
  await store.save(state)
  const rows = [...api.tools.values()]
  assert.deepEqual(
    rows.map((r) => [r.ws, r.name, r.branch ?? null, r.assigneeId ?? null]),
    [
      [W, 'Notes', null, null],
      [T, 'Printer', 'Osu', AMA],
    ],
  )
  // Members are not part of a saved State.
  await assert.rejects(
    store.save({ ...state, revision: state.revision + 1, catalog: { ...state.catalog, team: { ...team, current: AMA } } }),
    (e) => e instanceof NotYetAvailable,
  )
  // An assignee who left can't be given new work.
  await assert.rejects(
    store.save(withEntries(state, [mine, { ...shared, assignee: 'Someone Gone' }])),
    /no longer on the team/,
  )

  const fresh = await serverStore(api.call).load(seed)
  const printer = fresh.catalog.entries.find((e) => e.name === 'Printer')
  assert.deepEqual([printer.workspace, printer.branch, printer.assignee], ['team', 'Osu', 'Ama Mensah'])
  assert.equal(fresh.catalog.entries.find((e) => e.name === 'Notes').workspace, 'personal')
})

test('keeps work with the right person when two members share a name', async () => {
  const api = fakeApi({ team: true })
  const kofi = { name: 'Kofi Mensah', role: 'Staff', branch: 'Osu', isYou: false }
  api.members.push(
    { ...kofi, userId: 'user-kofi-1', email: 'kofi@example.com' },
    { ...kofi, userId: 'user-kofi-2', email: 'mensah@example.com' },
  )
  const store = serverStore(api.call)
  let state = await store.load(seed)
  const second = 'Kofi Mensah (mensah@example.com)'
  assert.deepEqual(
    state.catalog.team.members.map((m) => m.name),
    ['Jo Lead', 'Ama Mensah', 'Kofi Mensah (kofi@example.com)', second],
  )
  await store.save(withEntries(state, [tool({ workspace: 'team', name: 'Drill', branch: 'Osu', assignee: second })]))
  const [row] = api.tools.values()
  assert.equal(row.assigneeId, 'user-kofi-2')

  // Changing only the notes, after a fresh load, leaves it with them.
  const later = serverStore(api.call)
  state = await later.load(seed)
  const drill = state.catalog.entries.find((e) => e.name === 'Drill')
  assert.equal(drill.assignee, second)
  await later.save(withEntries(state, [{ ...drill, description: 'New battery' }]))
  assert.equal([...api.tools.values()][0].description, 'New battery')
  assert.equal([...api.tools.values()][0].assigneeId, 'user-kofi-2')
})

test('tells members with the same name apart without their email address', () => {
  const member = (userId, name) => ({ userId, name, role: 'Staff', isYou: false })
  assert.deepEqual(
    distinctNames([member('a', 'Kofi'), member('b', 'Kofi'), member('c', 'Ama'), member('d', 'Kofi (2)')]).map((m) => m.name),
    ['Kofi (1)', 'Kofi (2)', 'Ama', 'Kofi (2) #4'],
  )
})

test('sends each approval step for a team record and loads the history with names', async () => {
  const api = fakeApi({ team: true })
  const store = serverStore(api.call)
  let state = await store.load(seed)
  const form = serviceForm({ id: 'team-service', workspace: 'team' })
  const row = visit(form, { workspace: 'team', status: 'Complete', branch: 'Osu' })
  state = withCatalog(state, [row], [form])
  await store.save(state)
  const [made] = api.templates.values()
  assert.deepEqual([made.ws, made.key], [T, 'team-service'])
  const submitted = { ...row, reviews: [{ state: 'Submitted', at: 1, by: 'Jo Lead', note: '' }] }
  state = withCatalog(state, [submitted], [form])
  await store.save(state)
  const approved = {
    ...submitted,
    reviews: [...submitted.reviews, { state: 'Approved', at: 2, by: 'Jo Lead', note: '' }],
  }
  state = withCatalog(state, [approved], [form])
  await store.save(state)
  assert.equal(reviewAction('Submitted', 'Open'), 'Withdraw')
  assert.throws(() => reviewAction('Approved', 'Open'), NotYetAvailable)
  const reopened = {
    ...approved,
    reviews: [...approved.reviews, { state: 'Returned', at: 3, by: 'Jo Lead', note: 'Fix the date' }],
  }
  state = withCatalog(state, [reopened], [form])
  await store.save(state)
  const sent = api.calls.filter((c) => c.path.endsWith('/reviews')).map((c) => [c.body.action, c.body.note])
  assert.deepEqual(sent, [
    ['Submit', undefined],
    ['Approve', undefined],
    ['Reopen', 'Fix the date'],
  ])
  const fresh = await serverStore(api.call).load(seed)
  const loaded = fresh.catalog.entries.find((e) => e.kind === 'record')
  assert.deepEqual(
    loaded.reviews.map((r) => [r.state, r.by, r.note, r.branch]),
    [
      ['Submitted', 'Jo Lead', '', 'Osu'],
      ['Approved', 'Jo Lead', '', 'Osu'],
      ['Returned', 'Jo Lead', 'Fix the date', 'Osu'],
    ],
  )
})

test('starts or joins a team, invites by link, and removes a member with a handover', async () => {
  const api = fakeApi()
  const store = serverStore(api.call)
  let state = await store.load(seed)
  assert.equal(state.catalog.team, undefined)
  // Team items wait until there is a team.
  await assert.rejects(
    store.save(withEntries(state, [tool({ workspace: 'team' })])),
    (e) => e instanceof NotYetAvailable && /Create or join a team/.test(e.message),
  )
  await assert.rejects(store.team.invite({ name: 'A', email: '', role: 'Staff', branch: '', department: '' }), /Create or join/)
  await store.team.create('Studio North')
  state = await store.load(seed)
  assert.equal(state.catalog.team.name, 'Studio North')

  const token = await store.team.invite({ name: 'Kofi', email: '', role: 'Staff', branch: 'Osu', department: 'Ops' })
  assert.match(token, /^token-/)
  assert.deepEqual(api.invitations.at(-1), { id: api.invitations.at(-1).id, role: 'Staff', name: 'Kofi', branch: 'Osu', department: 'Ops', token })
  state = await store.load(seed)
  const invited = state.catalog.team.members.find((m) => m.state === 'Invited')
  await store.team.cancelInvite(invited.id)
  assert.equal(api.invitations.length, 0)

  await store.team.setBranches(['Osu', 'Kumasi', 'Tema'])
  await store.team.changeAccess(AMA, { role: 'Viewer', branch: '', department: 'Finance' })
  assert.deepEqual(
    api.calls.filter((c) => c.method === 'PATCH').map((c) => c.body),
    [{ role: 'Viewer', branch: null, department: 'Finance' }],
  )
  state = await store.load(seed)
  assert.deepEqual(state.catalog.team.branches, ['Osu', 'Kumasi', 'Tema'])

  state = withEntries(state, [tool({ workspace: 'team', name: 'Van', assignee: 'Ama Mensah' })])
  await store.save(state)
  await store.team.remove(AMA, ME)
  assert.match(api.calls.at(-1).path, /members\/user-ama\?handTo=user-me$/)
  state = await store.load(seed)
  assert.equal(state.catalog.entries.find((e) => e.name === 'Van').assignee, 'Jo Lead')
  await assert.rejects(store.team.remove('invite:x'), /not joined/)
})

test('staff keep an unpublished team form with their record instead of publishing it', async () => {
  const api = fakeApi({ team: true })
  api.org.you = { role: 'Staff', branch: 'Osu' }
  const store = serverStore(api.call)
  let state = await store.load(seed)
  const form = serviceForm({ id: 'team-service', workspace: 'team' })
  state = withCatalog(state, [visit(form, { workspace: 'team', branch: 'Osu' })], [form])
  await store.save(state)
  const sent = api.calls.find((c) => c.method === 'POST' && c.path.endsWith('/templates'))
  assert.equal(sent.body.recordOnly, true)
  assert.equal('key' in sent.body, false)
})

test('saves collections and which items are in them, and loads them back', async () => {
  const api = fakeApi()
  const store = serverStore(api.call)
  let state = await store.load(seed)
  const a = tool({ name: 'Figma' })
  const b = tool({ name: 'Slack' })
  const group = { id: crypto.randomUUID(), workspace: 'personal', name: 'Design', color: '#2089fc' }
  state = {
    ...withEntries(state, [{ ...a, collections: [group.id] }, b]),
  }
  state.catalog.collections = [group]
  await store.save(state)
  const [made] = api.groups.values()
  assert.deepEqual([made.name, made.color, made.listed], ['Design', '#2089fc', false])
  const serverA = [...api.tools.values()].find((t) => t.name === 'Figma').id
  assert.deepEqual(made.items, [{ kind: 'tool', id: serverA }])

  // Rename, move an item, then delete the collection; the items stay.
  const renamed = { ...group, name: 'Design tools' }
  state = withEntries(state, [{ ...a, collections: [] }, { ...b, collections: [group.id] }])
  state.catalog.collections = [renamed]
  await store.save(state)
  assert.equal(made.name, 'Design tools')
  assert.deepEqual(made.items.map((i) => i.id), [[...api.tools.values()].find((t) => t.name === 'Slack').id])

  const fresh = await serverStore(api.call).load(seed)
  assert.deepEqual(fresh.catalog.collections.map((g) => [g.id, g.name, g.workspace]), [[group.id, 'Design tools', 'personal']])
  assert.deepEqual(
    fresh.catalog.entries.filter((e) => e.collections.length).map((e) => e.name),
    ['Slack'],
  )

  // A read-only link uses the page's token, and can be turned off.
  const link = crypto.randomUUID()
  state = withEntries(state, state.catalog.entries)
  state.catalog.collections = [{ ...renamed, shared: true, shareId: link }]
  await store.save(state)
  assert.equal(made.shareToken, link)
  const shared = (await serverStore(api.call).load(seed)).catalog.collections[0]
  assert.deepEqual([shared.shared, shared.shareId], [true, link])
  state = withEntries(state, state.catalog.entries)
  state.catalog.collections = [renamed]
  await store.save(state)
  assert.equal(made.shareToken, undefined)

  state = withEntries(state, [a, b])
  state.catalog.collections = []
  await store.save(state)
  assert.equal(api.groups.size, 0)
  assert.equal(api.tools.size, 2)
})

test('keeps collection settings, ownership and comments on the server', async () => {
  const api = fakeApi({ team: true })
  const store = serverStore(api.call)
  let state = await store.load(seed)
  const group = {
    id: crypto.randomUUID(),
    workspace: 'team',
    name: 'Ops',
    color: '#2089fc',
    listed: true,
    allowContributions: true,
    commentsEnabled: true,
  }
  state = withEntries(state, [])
  state.catalog.collections = [group]
  await store.save(state)
  const [made] = api.groups.values()
  assert.deepEqual([made.allowContributions, made.commentsEnabled], [true, true])
  const said = await store.comments.add(group.id, 'Hello')
  assert.deepEqual((await store.comments.list(group.id)).comments.map((c) => c.body), ['Hello'])
  await store.comments.remove(group.id, said.id)
  assert.equal((await store.comments.list(group.id)).comments.length, 0)

  made.isOwner = false
  const [seen] = (await serverStore(api.call).load(seed)).catalog.collections
  assert.deepEqual([seen.allowContributions, seen.commentsEnabled, seen.owned], [true, true, false])
})

test('keeps email reminder choices on the server', async () => {
  const api = fakeApi()
  const store = serverStore(api.call)
  let state = await store.load(seed)
  const seats = plan()
  const target = { id: seats.id, kind: 'subscription', workspace: 'personal' }
  // Unsaved items have no reminder on the server yet.
  await assert.rejects(store.reminders.choice(target), /Save this item first/)
  state = withEntries(state, [seats])
  await store.save(state)
  const serverId = [...api.plans.keys()][0]

  assert.deepEqual(await store.reminders.defaults(), {
    enabled: false,
    before: [7, 1, 0],
    after: [1],
    sending: false,
  })
  await store.reminders.saveDefaults({ enabled: true, before: [3], after: [] })
  assert.equal((await store.reminders.defaults()).enabled, true)

  assert.deepEqual(await store.reminders.choice(target), { mode: 'default', before: [], after: [] })
  await store.reminders.choose(target, { mode: 'custom', before: [14, 0], after: [2] })
  assert.deepEqual(await store.reminders.choice(target), { mode: 'custom', before: [14, 0], after: [2] })
  assert.ok(api.calls.some((c) => c.path === 'workspaces/' + W + '/reminder-emails/subscription/' + serverId))
  await store.reminders.choose(target, { mode: 'default', before: [], after: [] })
  assert.equal(api.emailChoices.size, 0)
})
