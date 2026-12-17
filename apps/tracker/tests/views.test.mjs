import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  applyQuery,
  emptyQuery,
  fieldsIn,
  columnValue,
  queryCount,
  parseCSV,
  autoMap,
  previewImport,
  importedTools,
  departments,
} from '../lib/views.ts'

const tool = (id, patch = {}) => ({
  workspace: 'team',
  kind: 'tool',
  id,
  name: 'Tool ' + id,
  category: 'Hosting',
  department: 'IT',
  status: 'Active',
  access: 'Licensed',
  ...patch,
})
const record = (id, values, f = 'service') => ({
  ...tool(id),
  kind: 'record',
  status: 'Complete',
  template: {
    id: f,
    name: 'Maintenance',
    fields: [
      { id: 'due', label: 'Next visit', kind: 'date' },
      { id: 'sum', label: 'Total', kind: 'number' },
      { id: 'paid', label: 'Paid', kind: 'checkbox' },
      {
        id: 'parts',
        label: 'Parts',
        kind: 'group',
        children: [
          { id: 'n', kind: 'text', label: 'Part' },
          { id: 'qty', kind: 'number', label: 'Quantity' },
        ],
      },
    ],
  },
  values,
})
const ids = (rows, q) => applyQuery(rows, q).map((x) => x.id)
test('multi-department matches either tag and combines with access, category, status and branch', () => {
  const rows = [
    tool('shared', { departments: ['Operations', 'Finance'], branch: 'Spintex' }),
    tool('one'),
    tool('other', { access: 'Free' }),
    tool('draft', { status: 'Inactive' }),
    tool('misc', { category: 'Misc' }),
  ]
  assert.deepEqual(ids(rows, { departments: ['Finance'] }), ['shared'])
  assert.deepEqual(
    ids(rows, {
      departments: ['IT', 'Operations'],
      category: 'Hosting',
      status: 'Active',
      access: 'Licensed',
    }),
    ['shared', 'one'],
  )
  assert.deepEqual(ids(rows, { departments: ['IT', 'Operations'], branch: 'Spintex' }), ['shared'])
  assert.deepEqual(departments(tool('a')), ['IT'])
  assert.equal(queryCount(emptyQuery()), 0)
  assert.equal(queryCount({ departments: ['Operations', 'Finance'], category: 'Hosting' }), 2)
})
test('active currency detail matches the contributing plans', () => {
  const plan = { kind: 'subscription', status: 'Active', currency: 'GHS' }
  assert.deepEqual(
    ids(
      [
        { ...plan, id: 1 },
        { ...plan, id: 2, status: 'Paused' },
        { ...plan, id: 3, currency: 'EUR' },
      ],
      { currency: 'GHS', status: 'Active' },
    ),
    [1],
  )
})
test('the oldest tool in a 250-tool catalog is available to a saved query', () => {
  const rows = Array.from({ length: 250 }, (_, i) => tool(i, { assignee: i === 249 ? 'Adwoa' : 'Kofi' }))
  assert.deepEqual(ids(rows, { assignee: 'Adwoa' }), [249])
})
test('custom field filters support time-relative saved views and compare dates inclusively', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2027, 0, 28, 12).getTime() })
  const rows = ['2027-01-27', '2027-01-28', '2027-02-04', '2027-02-05', ''].map((due, i) =>
    record(i, { due }),
  )
  const field = fieldsIn(rows).find((x) => x.field === 'due')
  const saved = JSON.stringify({ condition: { field, op: 'next7' } })
  assert.deepEqual(ids(rows, JSON.parse(saved)), [1, 2])
  assert.deepEqual(ids(rows, { condition: { field, op: 'overdue' } }), [0])
  assert.deepEqual(
    ids(rows, { condition: { field, op: 'between', value: '2027-01-27', end: '2027-01-28' } }),
    [0, 1],
  )
  t.mock.timers.tick(86400000)
  assert.deepEqual(ids(rows, JSON.parse(saved)), [2, 3])
})
test('repeaters match any row and numeric sorting keeps missing values last', () => {
  const rows = [
    record(1, {
      sum: '10',
      parts: [
        { n: 'Oil', qty: '10' },
        { n: 'Filter', qty: '3' },
      ],
    }),
    record(2, { sum: '3', paid: false }),
    record(3, { sum: '0' }),
    record(4, {}),
    record(5, { sum: '10' }, 'other'),
  ]
  const key = (k) => fieldsIn(rows, 'service').find((x) => x.field === k)
  assert.deepEqual(ids(rows, { condition: { field: key('n'), op: 'contains', value: 'fILt' } }), [1])
  assert.deepEqual(ids(rows, { condition: { field: key('qty'), op: 'lte', value: '4' } }), [1])
  assert.deepEqual(ids(rows, { condition: { field: key('paid'), op: 'equals', value: 'No' } }), [2])
  assert.deepEqual(ids(rows, { condition: { field: key('sum'), op: 'empty' } }), [4])
  assert.deepEqual(ids(rows, { template: 'service', sortField: key('sum') }), [3, 2, 1, 4])
  assert.deepEqual(
    ids(rows, { template: 'service', sortField: key('sum'), descending: true }),
    [1, 2, 3, 4],
  )
  assert.equal(rows[0].id, 1)
})
test('CSV mapping preserves escaped text, quoted line breaks and department tags', () => {
  const data = parseCSV(
    '\uFEFF Notes,App,Department,URL\r\n"Join ""A"",\r\nthen B",Harbor,"IT; Ops; IT",https://example.org\r\n',
  )
  const preview = previewImport(data, autoMap(data[0]), [], 'personal')
  const [tool] = importedTools(preview)
  assert.equal(tool.name, 'Harbor')
  assert.equal(tool.description, 'Join "A",\nthen B')
  assert.deepEqual(tool.departments, ['IT', 'Ops'])
  assert.equal(tool.workspace, 'personal')
  assert.equal(tool.status, 'Active')
  assert.equal(tool.access, 'Free')
  assert.equal(tool.website, 'https://example.org')
})
test('CSV preview skips duplicates, non-tools and malformed rows, and preserves existing data', () => {
  const data = parseCSV(
    'Name,Website,Status,Access,Type\nTool 1,,,,Tool\nTool 2,,,,Tool\nTOOL 2,,,,Tool\nNo,https://name:secret@example.org,,,Tool\nBad,javascript:alert(1),,,Tool\n,example.com,,,Tool\nOther,,Active,,Subscription\nMissing,\nBad status,,Hot,,\nBad access,,,Live,',
  )
  const original = [tool(1), tool(2, { workspace: 'personal' })]
  const preview = previewImport(data, autoMap(data[0]), original, 'team')
  assert.equal(preview.filter((x) => x.duplicate).length, 2)
  assert.equal(preview.filter((x) => x.issue && !x.duplicate).length, 7)
  assert.deepEqual(
    importedTools(preview).map((x) => x.name),
    ['Tool 2'],
  )
  assert.equal(original.length, 2)
})
test('CSV parser rejects truncated quotations, stray text, missing data, excessive counts and size', () => {
  for (const bad of [
    'Name\n"Who',
    'Name\n"x"y',
    'Name',
    'Name\n' + 'a\n'.repeat(5001),
    'A,'.repeat(101) + '\nX',
    'A'.repeat(2_097_153),
  ]) {
    assert.throws(() => parseCSV(bad))
  }
})
test('saved table columns display nested values and recompute amounts from source rows', () => {
  const row = record('ac-04', {
    parts: [
      { n: 'Filter', qty: '2', cost: '15' },
      { n: 'Valve', qty: '1', cost: '30' },
    ],
  })
  row.template.fields[3].children.push({ id: 'cost', kind: 'money', label: 'Cost', unit: 'GHS' })
  row.template.fields.push({
    id: 'bill',
    kind: 'calculation',
    label: 'Total',
    formula: { mode: 'sumProduct', group: 'parts', left: 'qty', right: 'cost' },
    unit: 'GHS',
  })
  const columns = fieldsIn([row])
  const cost = columns.find((x) => x.field === 'bill')
  assert.equal(columnValue(row, cost, [row]), 'GHS 60.00')
  assert.equal(
    columnValue(
      row,
      columns.find((x) => x.field === 'n'),
      [row],
    ),
    'Filter · Valve',
  )
  assert.deepEqual(ids([row], { condition: { field: cost, op: 'gte', value: '60' } }), ['ac-04'])
  assert.equal(columnValue(record('other', {}, 'inspection'), cost, [row]), '—')
})
test('linked item cells respect scope and conditionally hidden fields stay out of results', () => {
  const row = record('a', { target: 'other', paid: false, sum: '125' })
  row.template.fields.push({ id: 'target', kind: 'link', label: 'Asset' })
  row.template.fields[1].showWhen = { source: 'paid', equals: 'true' }
  const keys = fieldsIn([row])
  const amount = keys.find((x) => x.field === 'sum'),
    link = keys.find((x) => x.field === 'target')
  assert.equal(
    columnValue(row, link, [row, tool('other', { workspace: 'personal' })]),
    'Unavailable item',
  )
  assert.equal(columnValue(row, link, [row, tool('other')]), 'Tool other')
  assert.equal(columnValue(row, amount, [row]), '—')
  assert.deepEqual(ids([row], { condition: { field: amount, op: 'present' } }), [])
})
