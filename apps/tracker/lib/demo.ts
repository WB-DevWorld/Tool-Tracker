import type { RecordItem, Template, Catalog } from './tracker.ts'
import { day, shift } from './tracker.ts'
import { type Item, type State } from './types.ts'
import { computedValues } from './fields.ts'
import { reviewCatalog, isolate, mergeScope } from './workspace.ts'
import { captureSubmission } from './revisions.ts'
import { applyExpenseLedger, expensePlan } from './obligations.ts'
import { settle } from './finance.ts'
import { roleOf } from './team.ts'
import { monthShift } from './schedule.ts'

export function demoCatalog(templates: Template[], items: Item[]): Catalog {
  const c = reviewCatalog(templates, items)
  const now = Date.now(),
    hour = 3600000
  c.entries = c.entries.map((r) => ({ ...r, created: r.modified }))
  const template = (key: string) => templates.find((t) => t.id === 'team-' + key)!
  const service = template('service')
  const record: RecordItem = {
    workspace: 'team',
    kind: 'record',
    status: 'Complete',
    id: 'studio-standby',
    name: 'Generator inspection',
    description: 'Standby unit · Service bay 2',
    category: 'Equipment service',
    department: 'Operations',
    branch: 'Osu',
    assignee: 'Ama Mensah',
    collections: [],
    attachments: ['notes'],
    pins: { notes: items.find((f) => f.id === 'notes')?.versions[0]?.id || '' },
    template: service,
    created: now - 46 * hour,
    modified: now - 2 * hour,
    values: computedValues(service, {
      asset: 'GEN-02',
      date: shift(-2),
      technician: 'Kojo Mensah',
      parts: [
        { part: 'Oil filter', qty: '1', cost: '85' },
        { part: 'Engine oil', qty: '2', cost: '70' },
      ],
      next: shift(27),
      tested: true,
    }),
  }
  const first = {
    ...record,
    modified: now - 40 * hour,
    attachments: [],
    pins: {},
    values: computedValues(service, {
      ...record.values,
      parts: [{ part: 'Oil filter', qty: '1', cost: '85' }],
      tested: false,
      next: shift(14),
    }),
  }
  record.reviews = [
    {
      state: 'Submitted',
      by: 'Ama Mensah',
      branch: 'Osu',
      note: 'Filter replaced.',
      at: first.modified,
      snapshot: captureSubmission(first),
    },
    {
      state: 'Returned',
      by: 'Alex Morgan',
      branch: 'Osu',
      note: 'Please add the oil, confirm the load test and attach the service note.',
      at: now - 24 * hour,
    },
    {
      state: 'Submitted',
      by: 'Ama Mensah',
      branch: 'Osu',
      note: 'Added oil and the test note. Next service is in four weeks.',
      at: record.modified,
      snapshot: captureSubmission(record),
    },
  ]
  const exp = template('recurring')
  const bill = (
    id: string,
    name: string,
    values: RecordItem['values'],
    due: string,
    repeat: 'Weekly' | 'Month end' | 'Monthly' | 'Once' = 'Monthly',
  ): RecordItem => ({
    id,
    workspace: 'team',
    kind: 'record',
    status: 'Complete',
    name,
    description: '',
    department: 'Operations',
    category: 'Expense',
    collections: [],
    attachments: [],
    branch: 'Osu',
    template: exp,
    created: now - 8 * 24 * hour,
    modified: now - 20 * hour,
    schedule: {
      source: due ? 'due' : 'event',
      date: due,
      repeat,
      lead: 3,
      anchor: Number(due.slice(-2)) || undefined,
    },
    values: computedValues(exp, { date: shift(-8), currency: 'GHS', ...values, due }),
  })
  const event = bill(
    'job-transport',
    'Delivery run',
    { basis: 'Range', amount: '120', upper: '180', vendor: 'Courier · per trip' },
    '',
    'Once',
  )
  const royalty = bill(
    'fee-studio',
    'Studio revenue share',
    { basis: 'Percentage', base: '10000', rate: '20', vendor: 'Studio partner' },
    monthShift(day(), 0, 31),
    'Month end',
  )
  const fuel = bill(
    'backup-fuel',
    'Generator fuel',
    { basis: 'Estimate', amount: '300', vendor: 'Depot' },
    shift(2),
    'Weekly',
  )
  const payment = settle(expensePlan(fuel), {
    amount: 100,
    actual: 310,
    date: day(),
    note: 'First instalment',
  })
  const partial = applyExpenseLedger(fuel, payment)
  const water = bill('utilities-water', 'Water delivery', { basis: 'Unknown' }, shift(-1))
  c.entries.push(record, event, royalty, partial, water)
  return c
}
export function resetStudio(data: State, fresh: State): State {
  if (!data.catalog || roleOf(data.catalog) !== 'Supervisor' || !data.catalog.team || !fresh.catalog)
    throw Error('A supervisor is required.')
  return {
    revision: data.revision + 1,
    catalog: mergeScope(data.catalog, 'team', isolate(fresh.catalog, 'team')),
    items: [
      ...data.items.filter((f) => f.workspace === 'personal'),
      ...fresh.items.filter((f) => f.workspace === 'team'),
    ],
    events: [
      { action: 'Restored Studio North samples', workspace: 'team' as const, at: Date.now() },
      ...data.events.filter((x) => x.workspace === 'personal'),
    ],
  }
}
