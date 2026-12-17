import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  readSchedule,
  dueItems,
  reminderItems,
  snoozeRecord,
  completeOccurrence,
  occurrencesInRange,
  scheduleOf,
  nextOccurrence,
} from '../lib/schedule.ts'
const today = '2025-01-01'
const template = {
  id: 't1',
  workspace: 'team',
  name: 'Equipment',
  fields: [
    { id: 'date', label: 'Service date', kind: 'date' },
    { id: 'next', label: 'Next service', kind: 'date', due: true },
  ],
}
function repair(extra = {}) {
  return {
    id: 'r1',
    name: 'Generator',
    workspace: 'team',
    kind: 'record',
    template,
    status: 'Complete',
    values: { date: '2024-11-17', next: '2025-01-08' },
    ...extra,
  }
}
function form(fields) {
  const f = new FormData()
  for (const [k, v] of Object.entries(fields)) f.set(k, v)
  return f
}
const sub = {
  id: 's1',
  name: 'Studio',
  kind: 'subscription',
  plan: 'Team',
  status: 'Active',
  cycle: 'Monthly',
  renewal: '2025-01-31',
  currency: 'GHS',
  cost: 100,
  payments: [],
}
test('next service, pending bills and expiry fields surface alongside active renewals', () => {
  const rows = [
    repair(),
    sub,
    { ...sub, status: 'Cancelled' },
    { ...sub, status: 'Paused' },
    repair({ status: 'Draft' }),
    repair({ deleted: 1 }),
    repair({ reviews: [{ state: 'Submitted' }] }),
    repair({ reviews: [{ state: 'Returned' }] }),
    repair({
      id: 'r2',
      template: { ...template, fields: [{ id: 'a', label: 'Expiry date', kind: 'date' }] },
      values: { a: '2024-12-02' },
    }),
    repair({
      id: 'r3',
      template: { ...template, fields: [{ id: 'due', label: 'Due date', kind: 'date' }] },
      values: { due: '2025-01-09' },
    }),
  ]
  assert.deepEqual(
    dueItems(rows).map((x) => x.entry.id),
    ['r2', 'r1', 'r3', 's1'],
  )
  assert.deepEqual(
    reminderItems(rows, today).map((x) => x.entry.id),
    ['r2', 'r1'],
  )
  const snoozed = snoozeRecord(repair(), '2025-01-11', today)
  assert.equal(reminderItems([snoozed], today).length, 0)
  assert.equal(dueItems([snoozed])[0].date, '2025-01-08')
  assert.equal(reminderItems([snoozed], '2025-01-11').length, 1)
  assert.throws(() => snoozeRecord(snoozed, today, today), /future/)
})
test('monthly schedule advances from the due date, preserving anchors and historical completion notes', () => {
  const row = repair({ values: { next: '2024-01-31' } })
  Object.assign(
    row,
    readSchedule(form({ scSource: 'next', scRepeat: 'Monthly', scLead: '14' }), template, row.values),
  )
  const next = completeOccurrence(row, ' Filter replaced ', '2024-02-01')
  assert.equal(next.values.next, '2024-02-29')
  assert.equal(row.values.next, '2024-01-31')
  assert.equal(next.occurrences[0].note, 'Filter replaced')
  assert.equal(next.occurrences[0].due, '2024-01-31')
  assert.equal(completeOccurrence(next, '', '2024-03-01').schedule.date, '2024-03-31')
  assert.equal(nextOccurrence('2025-01-15', 'Monthly', 15), '2025-02-15')
  assert.equal(nextOccurrence('2024-02-29', 'Yearly', 29), '2025-02-28')
  assert.equal(nextOccurrence('2025-12-27', 'Weekly'), '2026-01-03')
})
test('one-off completion closes follow-up, retaining history through a record edit', () => {
  const done = completeOccurrence(repair(), 'Done', '2025-01-09')
  assert.equal(dueItems([done]).length, 0)
  const saved = readSchedule(form({ scSource: 'next', scRepeat: 'Once' }), template, done.values, done)
  assert.equal(saved.schedule.closed, true)
  assert.equal(saved.occurrences.length, 1)
  assert.throws(() => completeOccurrence(done, 'Again'), /No scheduled/)
  const reopened = readSchedule(
    form({ scSource: 'next', scRepeat: 'Once', scReopen: 'on' }),
    template,
    done.values,
    done,
  )
  assert.equal(reopened.schedule.closed, false)
})
test('month-end, manual and event tracking preserve different scheduling intent', () => {
  const data = readSchedule(
    form({ scSource: 'manual', scRepeat: 'Month end', scDate: '2025-02-11' }),
    template,
    {},
  )
  assert.equal(data.schedule.date, '2025-02-28')
  const r = completeOccurrence(repair(data), '', '2025-02-28')
  assert.equal(r.schedule.date, '2025-03-31')
  const event = repair(readSchedule(form({ scSource: 'event' }), template, {}))
  const log = completeOccurrence(completeOccurrence(event, 'one', '2025-01-01'), 'two', '2025-01-02')
  assert.equal(log.occurrences.length, 2)
  assert.equal(dueItems([log]).length, 0)
  assert.throws(
    () => readSchedule(form({ scSource: 'manual', scDate: '2025-02-31' }), template, {}),
    /valid date/,
  )
  assert.throws(() => readSchedule(form({ scSource: 'phantom' }), template, {}), /date field/)
  assert.equal(
    scheduleOf(repair({ values: { next: '2025-01-15', interval: 'Monthly' } })).repeat,
    'Monthly',
  )
})
test('projection never changes the obligation or duplicates the current occurrence', () => {
  const rows = dueItems([sub])
  assert.deepEqual(
    occurrencesInRange(rows, '2025-01-01', '2025-04-30', true).map((x) => x.date),
    ['2025-01-31', '2025-02-28', '2025-03-31', '2025-04-30'],
  )
  assert.equal(occurrencesInRange(rows, '2025-02-01', '2025-04-30', false).length, 0)
  const window = occurrencesInRange(rows, '2025-03-01', '2025-03-31', true)
  assert.ok(window[0].projected)
  assert.equal(window[0].date, '2025-03-31')
  assert.equal(rows[0].entry.renewal, '2025-01-31')
  const old = dueItems([{ ...sub, cycle: 'Weekly', renewal: '2000-01-03' }])
  assert.deepEqual(
    occurrencesInRange(old, '2025-01-01', '2025-01-31', true).map((x) => x.date),
    ['2025-01-06', '2025-01-13', '2025-01-20', '2025-01-27'],
  )
})
test('automatic follow-ups respect hidden dates, custom date choices and expense intervals', () => {
  const abc = {
    ...template,
    fields: [
      { id: 'date', kind: 'date', label: 'Date' },
      {
        id: 'expiry',
        kind: 'date',
        label: 'Valid through',
        due: true,
        showWhen: { source: 'valid', equals: 'true' },
      },
    ],
  }
  const fields = { date: '2024-05-02', expiry: '2025-05-02', valid: false }
  assert.equal(dueItems([repair({ template: abc, values: fields })]).length, 0)
  const active = { ...fields, valid: true, interval: 'Yearly' }
  const options = readSchedule(form({}), abc, active)
  assert.equal(options.schedule.date, '2025-05-02')
  assert.equal(options.schedule.repeat, 'Yearly')
  assert.equal(readSchedule(form({ scSource: 'date' }), abc, active).schedule.date, '2024-05-02')
  assert.equal(readSchedule(form({ scSource: 'off' }), abc, active).schedule.source, 'off')
  assert.equal(
    readSchedule(form({}), abc, { ...active, interval: 'Per visit' }).schedule.source,
    'event',
  )
})
