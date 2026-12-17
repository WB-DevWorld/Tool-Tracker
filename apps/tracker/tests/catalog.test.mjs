import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { advance, day, money, monthly, shift } from '../lib/tracker.ts'
import {
  activeSubs,
  brandKey,
  collectionPublic,
  pastMonths,
  recordText,
  sampleCatalog,
} from '../lib/catalog.ts'

function sample() {
  const templates = ['team', 'personal'].flatMap((workspace) =>
    ['Equipment service', 'Expense', 'Log'].map((name, i) => ({
      workspace,
      id: workspace + i,
      name,
      version: 1,
      fields: [{ id: 'asset', label: 'Equipment ID', kind: 'text' }],
    })),
  )
  return sampleCatalog(templates)
}

function plan(id, patch = {}) {
  return {
    id,
    name: 'Plan ' + id,
    kind: 'subscription',
    workspace: 'team',
    status: 'Active',
    cycle: 'Monthly',
    currency: 'GHS',
    cost: 95,
    seats: 5,
    renewal: '2026-01-31',
    plan: 'Business',
    collections: [],
    payments: [],
    attachments: [],
    description: '',
    category: 'Software',
    department: 'Finance',
    modified: 1,
    ...patch,
  }
}

// Fix local noon to avoid month boundaries changing with the clock or time zone.
function january(t) {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 0, 31, 12).getTime() })
}

test('workspace fixtures have unique IDs and local subscription, template and collection links', () => {
  const { entries, collections } = sample()
  assert.equal(new Set(entries.map((row) => row.id)).size, entries.length)
  assert.ok(entries.some((row) => row.workspace === 'personal' && row.kind === 'subscription'))
  assert.ok(entries.some((row) => row.workspace === 'team' && row.kind === 'subscription'))
  for (const row of entries) {
    for (const id of row.collections)
      assert.ok(collections.some((c) => c.id === id && c.workspace === row.workspace))
    if (row.kind === 'record') assert.equal(row.template.workspace, row.workspace)
    if (row.kind === 'subscription')
      assert.ok(
        entries.some((x) => x.kind === 'tool' && x.id === row.toolId && x.workspace === row.workspace),
      )
  }
})

test('fresh samples isolate nested values, payments and collection permissions', () => {
  const first = sample()
  const second = sample()
  const byId = (id) => second.entries.find((x) => x.id === id)
  const row = first.entries.find((x) => x.kind === 'record' && x.values.parts)
  const paid = first.entries.find((x) => x.kind === 'subscription' && x.payments.length)
  row.values.parts[0].part = 'Changed'
  paid.payments[0].amount = 999999
  first.collections[0].shared = true
  assert.notEqual(byId(row.id).values.parts[0].part, 'Changed')
  assert.notEqual(byId(paid.id).payments[0].amount, 999999)
  assert.ok(second.collections.every((c) => !c.shared && !c.shareId))
})

test('each sample tool has a local mark and unrelated names get no guessed brand', () => {
  const tools = sample().entries.filter((row) => row.kind === 'tool')
  for (const tool of tools) {
    const key = brandKey(tool.name.toUpperCase())
    assert.ok(key, tool.name)
    assert.match(
      readFileSync(new URL('../public/brands/' + key + '.svg', import.meta.url), 'utf8'),
      /<svg\b/,
    )
  }
  assert.equal(brandKey('Slackline repair kit'), undefined)
  assert.equal(brandKey('Local supplier'), undefined)
})

test('active subscriptions are ordered by renewal without including paused, cancelled, trashed or other entries', () => {
  const rows = [
    plan('later', { renewal: '2026-03-12' }),
    plan('paused', { status: 'Paused' }),
    plan('gone', { deleted: 123 }),
    plan('cancelled', { status: 'Cancelled' }),
    plan('overdue', { renewal: '2025-12-15' }),
    plan('next'),
    { kind: 'tool', status: 'Active' },
    { kind: 'record', status: 'Complete' },
  ]
  const original = structuredClone(rows)
  assert.deepEqual(
    activeSubs(rows).map((x) => x.id),
    ['overdue', 'next', 'later'],
  )
  assert.deepEqual(rows, original)
})

test('monthly equivalents keep currencies separate, use the full plan price once and round only for display', () => {
  const rows = [
    plan('local', { cost: 200, seats: 10 }),
    plan('annual', { cost: 1000, cycle: 'Yearly' }),
    plan('quarterly', { cost: 75, cycle: 'Quarterly' }),
    plan('weekly', { cost: 12, cycle: 'Weekly' }),
    plan('foreign', { cost: 1250.5, currency: 'USD' }),
    plan('held', { cost: 800, status: 'Paused' }),
  ]
  const sum = (currency) =>
    activeSubs(rows)
      .filter((s) => s.currency === currency)
      .reduce((n, s) => n + monthly(s), 0)
  assert.equal(monthly(rows[3]), 52)
  assert.equal(money(sum('GHS'), 'GHS'), 'GHS 360.33')
  assert.equal(money(sum('USD'), 'USD'), 'USD 1,250.50')
  assert.equal(money(sum('NGN'), 'NGN'), 'NGN 0.00')
  assert.equal(money(monthly(plan('third', { cycle: 'Quarterly', cost: 100 })) * 3), 'GHS 100.00')
})

test('calendar arithmetic uses local dates and crosses month and year boundaries', (t) => {
  january(t)
  assert.equal(day(), '2026-01-31')
  assert.equal(shift(1), '2026-02-01')
  assert.equal(shift(-31), '2025-12-31')
  assert.equal(advance(plan('weekly', { cycle: 'Weekly', renewal: '2026-12-29' })), '2027-01-05')
  assert.equal(advance(plan('quarter', { cycle: 'Quarterly', renewal: '2026-11-30' })), '2027-02-28')
  assert.equal(advance(plan('leap', { cycle: 'Yearly', renewal: '2028-02-29' })), '2029-02-28')
})

test('a 31st-day payment schedule recovers its anchor after every short month, including leap February', () => {
  const row = plan('end', { anchorDay: 31 })
  const expected = ['2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']
  for (const next of expected) {
    row.renewal = advance(row)
    assert.equal(row.renewal, next)
  }
  const leap = { ...row, renewal: '2028-01-31' }
  assert.equal(advance(leap), '2028-02-29')
  assert.equal(advance({ ...leap, renewal: advance(leap) }), '2028-03-31')
  const quarterly = { ...row, cycle: 'Quarterly', renewal: '2026-01-31' }
  assert.equal(advance(quarterly), '2026-04-30')
  assert.equal(advance({ ...quarterly, renewal: advance(quarterly) }), '2026-07-31')
})

test('recorded payments survive status changes and never become monthly projections', (t) => {
  january(t)
  const rows = [
    plan('annual', {
      cost: 1200,
      cycle: 'Yearly',
      payments: [
        { id: 'a', date: '2025-12-31', amount: 1140, currency: 'GHS' },
        { id: 'outside', date: '2025-10-31', amount: 35 },
      ],
    }),
    plan('monthly', { cost: 80 }),
    plan('past', { status: 'Cancelled', payments: [{ id: 'b', date: '2026-01-02', amount: 48 }] }),
    plan('pause', { status: 'Paused', payments: [{ id: 'c', date: '2026-01-03', amount: 12.25 }] }),
    plan('deleted', { deleted: 12, payments: [{ id: 'z', date: '2026-01-01', amount: 53 }] }),
  ]
  const months = pastMonths(rows, 3, 'GHS')
  assert.deepEqual(
    months.map((m) => [m.period, m.amount]),
    [
      ['2025-11', 0],
      ['2025-12', 1140],
      ['2026-01', 113.25],
    ],
  )
  assert.deepEqual(months[2].payments.map((p) => p.name).sort(), [
    'Plan deleted',
    'Plan past',
    'Plan pause',
  ])
  assert.equal(
    activeSubs(rows).reduce((n, s) => n + monthly(s), 0),
    180,
  )
  assert.equal(rows[0].payments[0].name, undefined)
})

test('payment currency takes precedence and a missing legacy currency falls back to its subscription', (t) => {
  january(t)
  const rows = [
    plan('migrated', {
      currency: 'USD',
      payments: [
        { id: 'baseline', amount: 25, date: '2026-01-14' },
        { id: 'cedi', amount: 320, date: '2026-01-16', currency: 'GHS' },
        { id: 'another', amount: 5.5, date: '2026-01-28', currency: 'USD' },
      ],
    }),
  ]
  assert.equal(pastMonths(rows, 1, 'USD')[0].amount, 30.5)
  assert.equal(pastMonths(rows, 1, 'GHS')[0].amount, 320)
  assert.deepEqual(pastMonths(rows, 1, 'EUR')[0].payments, [])
})

test('search covers tool metadata, plan details, field labels and nested repeater values', () => {
  const { entries } = sample()
  const record = entries.find((x) => x.kind === 'record' && x.values.parts)
  const tool = entries.find((x) => x.kind === 'tool' && x.name === 'Figma')
  for (const term of ['equipment id', 'drain hose', 'ac-04', 'kojo mensah', 'operations'])
    assert.ok(recordText(record).includes(term), term)
  for (const term of ['figma.com', 'subscription', 'component libraries', 'product design'])
    assert.ok(recordText(tool).includes(term), term)
  const sub = plan('billing', { plan: 'Business Plus', currency: 'EUR' })
  for (const term of ['business plus', 'eur', '2026-01-31'])
    assert.ok(recordText(sub).includes(term), term)
  assert.ok(!recordText({ ...sub, attachments: ['private-object-id'] }).includes('private-object-id'))
})

test('collection output is an allowlist across mixed item types, owners and deletion states', () => {
  const c = {
    id: 'group',
    name: 'Shared list',
    workspace: 'team',
    shared: true,
    shareId: 'cap-1',
    color: 'red',
  }
  const tool = {
    kind: 'tool',
    workspace: 'team',
    id: '1',
    name: 'Private test tool',
    category: 'Design',
    description: 'staff only',
    website: 'https://example.test',
    department: 'Marketing',
    attachments: ['invoice'],
    collections: [c.id],
  }
  const entries = [
    tool,
    { ...tool, id: '2', workspace: 'personal' },
    { ...tool, id: '3', deleted: 1 },
    { ...tool, id: '4', collections: [] },
    plan('sensitive', { collections: [c.id] }),
    { ...tool, id: 'record', kind: 'record', values: { amount: '100' } },
  ]
  const result = collectionPublic({ entries, collections: [c], templates: [] }, 'cap-1')
  assert.deepEqual(result, {
    name: 'Shared list',
    tools: [{ name: 'Private test tool', category: 'Design' }],
  })
  result.tools[0].name = 'Changed'
  assert.equal(tool.name, 'Private test tool')
})

test('revoked, rotated, empty, unknown and removed collection links disclose nothing', () => {
  const item = { id: 'c', workspace: 'team', name: 'Shared list', shared: true, shareId: 'original' }
  const catalog = { collections: [item], entries: [], templates: [] }
  assert.deepEqual(collectionPublic(catalog, 'original'), { name: item.name, tools: [] })
  for (const key of ['', undefined, 'c', 'wrong'])
    assert.equal(collectionPublic(catalog, key), undefined)
  item.shared = false
  assert.equal(collectionPublic(catalog, 'original'), undefined)
  item.shareId = 'reissued'
  item.shared = true
  assert.equal(collectionPublic(catalog, 'original'), undefined)
  assert.ok(collectionPublic(catalog, 'reissued'))
  catalog.collections = []
  assert.equal(collectionPublic(catalog, 'reissued'), undefined)
})
