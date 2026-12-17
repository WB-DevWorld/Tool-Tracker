import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pastMonths } from '../lib/catalog.ts'
import {
  balance,
  charge,
  chargeLabel,
  hasPartial,
  historyCSV,
  latestEntry,
  paidSoFar,
  paymentTotal,
  reverseEntry,
  settle,
} from '../lib/finance.ts'
import {
  applyExpenseLedger,
  canLog,
  canPayExpense,
  expensePlan,
  isExpense,
  ledgerRows,
  validateExpenseEdit,
} from '../lib/obligations.ts'
import { completeOccurrence, dueItems, scheduleOf, snoozeRecord } from '../lib/schedule.ts'
import { canEdit, switchMember, teamSeed } from '../lib/team.ts'
import { day } from '../lib/tracker.ts'
import { conflictCopy, planProtected } from '../lib/workspace.ts'

const fields = [
  { id: 'currency', kind: 'choice', label: 'Currency', options: ['GHS', 'USD'] },
  {
    id: 'basis',
    kind: 'choice',
    label: 'Amount type',
    options: ['Exact', 'Estimate', 'Unknown', 'Percentage', 'Range', 'Variable'],
  },
  { id: 'amount', kind: 'number', label: 'Amount' },
  { id: 'due', kind: 'date', label: 'Due date', due: true },
]
function bill({ values = {}, schedule = {}, ...rest } = {}) {
  const timing = { source: 'due', date: '2024-01-31', repeat: 'Weekly', lead: 3, ...schedule }
  return {
    kind: 'record',
    id: 'facility-2',
    workspace: 'team',
    name: 'Generator fuel',
    status: 'Complete',
    category: 'Expense',
    department: 'Operations',
    description: '',
    branch: 'Osu',
    assignee: 'Ama Mensah',
    attachments: [],
    collections: [],
    modified: 1,
    template: { id: 'team-recurring', name: 'Recurring expense', workspace: 'team', version: 1, fields },
    values: { currency: 'GHS', basis: 'Exact', amount: '100', due: timing.date, ...values },
    schedule: timing,
    ...rest,
  }
}
const approved = [{ state: 'Approved', at: 2, by: 'Alex Morgan', note: 'Checked' }]
function pay(row, amount, options = {}) {
  const plan = expensePlan(row)
  return applyExpenseLedger(row, settle(plan, { date: day(), amount, ...options }))
}
function reverse(row) {
  const plan = expensePlan(row)
  return applyExpenseLedger(row, reverseEntry(plan, latestEntry(plan).id, 'Duplicate entry'))
}
const sum = (row) =>
  row.expenseLedger.payments.reduce((n, p) => n + paymentTotal(row.expenseLedger, p), 0)

test('weekly fuel stays on its due date until settled and becomes one ledger without duplicating reminders', () => {
  const initial = bill()
  assert.ok(isExpense(initial))
  assert.equal(ledgerRows([initial]).length, 0)
  const part = pay(initial, 30)
  assert.equal(balance(expensePlan(part)), 70)
  assert.equal(scheduleOf(part).date, '2024-01-31')
  assert.throws(() => pay(part, 71), /exceeds/)
  const paid = pay(part, 70)
  assert.equal(paid.values.due, '2024-02-07')
  assert.deepEqual(
    dueItems([paid]).map((x) => x.date),
    ['2024-02-07'],
  )
  assert.equal(ledgerRows([paid]).length, 1)
  assert.equal(ledgerRows([paid])[0].relatedId, initial.id)
  assert.equal(sum(paid), 100)
  assert.equal(initial.expenseLedger, undefined)
  assert.equal(initial.values.due, '2024-01-31')
})

test('last day of a month uses the calendar through leap February and after reversal', () => {
  const jan = bill({ schedule: { repeat: 'Month end' } })
  const feb = pay(jan, 100)
  assert.equal(scheduleOf(feb).date, '2024-02-29')
  const march = pay(feb, 100)
  assert.equal(scheduleOf(march).date, '2024-03-31')
  const reopened = reverse(march)
  assert.equal(scheduleOf(reopened).date, '2024-02-29')
  assert.equal(sum(reopened), 100)
  assert.equal(scheduleOf(pay(reopened, 100)).date, '2024-03-31')
})

test('a variable bill locks the actual during partial payments then resets to its forecast', () => {
  const row = bill({ values: { basis: 'Variable', amount: '115.50' } })
  const partial = pay(row, 25, { actual: 132.37 })
  assert.equal(charge(expensePlan(partial)), 132.37)
  assert.equal(balance(expensePlan(partial)), 107.37)
  assert.throws(() => pay(partial, 110, { actual: 400 }), /exceeds/)
  const settled = pay(partial, 107.37, { actual: 400 })
  assert.equal(latestEntry(settled.expenseLedger).actual, 132.37)
  assert.equal(balance(expensePlan(settled)), 115.5)
  assert.equal(hasPartial(expensePlan(settled)), false)
  const next = pay(settled, 42, { actual: 42 })
  assert.equal(latestEntry(next.expenseLedger).actual, 42)
  assert.equal(scheduleOf(next).date, '2024-02-14')
})

test('unknown bills stay pending and a percentage captures the actual period base independently of its forecast', () => {
  const pending = bill({ values: { basis: 'Unknown', amount: '' } })
  assert.match(chargeLabel(expensePlan(pending)), /pending/i)
  assert.throws(() => pay(pending, 50), /actual bill/)
  assert.equal(sum(pay(pending, 50, { actual: 50 })), 50)
  const share = bill({ values: { basis: 'Percentage', amount: '', base: '10000', rate: '20' } })
  assert.equal(charge(expensePlan(share)), 2000)
  const paid = pay(share, 1500, { billBase: 7500, actual: 1500 })
  const line = latestEntry(paid.expenseLedger)
  assert.equal(line.billBase, 7500)
  assert.equal(line.billRate, 20)
  assert.equal(charge(expensePlan(paid)), 2000)
  assert.match(historyCSV(ledgerRows([paid])), /7500\.00,20\.00/)
})

test('two per-event purchases on one date have independent partial balances and corrections', () => {
  const row = bill({
    values: { basis: 'Range', amount: '400', upper: '450' },
    schedule: { source: 'event', date: '', repeat: 'Once' },
  })
  assert.equal(expensePlan(row).expenseCadence, 'Per event')
  assert.equal(expensePlan(row).upper, 450)
  const first = pay(pay(row, 100, { actual: 425 }), 325)
  assert.equal(canPayExpense(first), true)
  assert.equal(hasPartial(expensePlan(first)), false)
  const second = pay(first, 75, { actual: 430 })
  assert.equal(paidSoFar(expensePlan(second)), 75)
  assert.equal(balance(expensePlan(second)), 355)
  const closed = pay(second, 355)
  assert.equal(sum(closed), 855)
  assert.equal(new Set(closed.expenseLedger.payments.map((p) => p.date)).size, 1)
  assert.deepEqual(dueItems([closed]), [])
  const correction = reverse(closed)
  assert.equal(sum(correction), 500)
  assert.equal(balance(expensePlan(correction)), 355)
  assert.equal(sum(pay(correction, 355)), 855)
})

test('one-time payment closes the reminder, blocks duplicate charges and reopens only on correction', () => {
  const source = bill({ schedule: { repeat: 'Once' } })
  const closed = pay(source, 100)
  assert.equal(scheduleOf(closed).closed, true)
  assert.equal(canPayExpense(closed), false)
  assert.deepEqual(dueItems([closed]), [])
  assert.throws(() => pay(closed, 100), /closed|unavailable/)
  const reopened = reverse(closed)
  assert.equal(canPayExpense(reopened), true)
  assert.equal(sum(reopened), 0)
  assert.equal(dueItems([reopened])[0].date, '2024-01-31')
  const waiver = pay(reopened, 0, { waive: true, note: 'Covered by warranty' })
  assert.equal(canPayExpense(waiver), false)
  assert.equal(sum(waiver), 0)
})

test('approved follow-ups retain original form values and schedule while progress, reminders and history move forward', () => {
  const visit = bill({
    reviews: approved,
    template: {
      id: 'service',
      workspace: 'team',
      version: 1,
      name: 'Service visit',
      fields: [fields[3]],
    },
  })
  visit.values = { due: '2024-01-31' }
  const original = structuredClone(visit)
  const snoozed = snoozeRecord(visit, '2024-02-02', '2024-01-30')
  assert.equal(snoozed.progress.snooze, '2024-02-02')
  const first = completeOccurrence(snoozed, '  Checked equipment  ', '2024-02-01')
  const second = completeOccurrence(first, 'Replaced cable', '2024-02-07')
  assert.deepEqual(visit, original)
  assert.deepEqual(second.values, original.values)
  assert.deepEqual(second.schedule, original.schedule)
  assert.deepEqual(second.reviews, original.reviews)
  assert.equal(scheduleOf(second).date, '2024-02-14')
  assert.equal(second.progress.snooze, undefined)
  assert.equal(dueItems([second])[0].date, '2024-02-14')
  assert.deepEqual(
    second.occurrences.map((o) => [o.due, o.note]),
    [
      ['2024-02-07', 'Replaced cable'],
      ['2024-01-31', 'Checked equipment'],
    ],
  )
  assert.equal(canPayExpense(second), false)
})

test('approved payments and corrections update operational progress without changing approved due fields', () => {
  const row = bill({ reviews: approved })
  const paid = pay(row, 100)
  assert.equal(paid.values.due, '2024-01-31')
  assert.equal(paid.schedule.date, '2024-01-31')
  assert.equal(scheduleOf(paid).date, '2024-02-07')
  assert.equal(expensePlan(paid).renewal, '2024-02-07')
  const reopened = reverse(paid)
  assert.equal(scheduleOf(reopened).date, '2024-01-31')
  assert.deepEqual(reopened.values, row.values)
  assert.deepEqual(reopened.schedule, row.schedule)
})

test('only the assigned visible staff member or supervisor can log progress on an approved record', () => {
  const row = bill({ reviews: approved })
  const supervisor = { team: teamSeed(), entries: [row], templates: [row.template], collections: [] }
  const staff = switchMember(supervisor, 'ama')
  assert.equal(canEdit(staff, row), false)
  assert.equal(canLog(staff, row), true)
  assert.equal(canLog(supervisor, row), true)
  assert.equal(canLog(switchMember(supervisor, 'ben'), row), false)
  assert.equal(canLog(switchMember(supervisor, 'mia'), { ...row, assignee: 'Mia Owusu' }), false)
  assert.equal(canLog(staff, { ...row, assignee: 'Alex Morgan' }), false)
  assert.equal(canLog(staff, { ...row, reviews: [{ state: 'Submitted' }] }), false)
  assert.equal(canLog(staff, { ...row, deleted: 1 }), false)
  assert.equal(canLog(staff, bill({ deleted: 1 })), false)
})

test('partial payments protect currency and schedule, and appending the same action twice fails', () => {
  const source = bill()
  const part = pay(source, 60)
  assert.throws(
    () => validateExpenseEdit(part, { ...part, values: { ...part.values, currency: 'USD' } }),
    /currency/,
  )
  assert.throws(
    () => validateExpenseEdit(part, { ...part, schedule: { ...part.schedule, repeat: 'Monthly' } }),
    /partial/,
  )
  assert.throws(() => validateExpenseEdit(part, { ...part, status: 'Draft' }), /partial/)
  assert.throws(() => applyExpenseLedger(part, part.expenseLedger), /changed/)
  assert.throws(() => applyExpenseLedger({ ...source, id: 'another' }, part.expenseLedger), /changed/)
  assert.throws(
    () => applyExpenseLedger({ ...source, workspace: 'personal' }, part.expenseLedger),
    /changed/,
  )
})

test('a payment prepared before a schedule or amount change cannot replace newer expense terms', () => {
  const stale = settle(expensePlan(bill()), { date: day(), amount: 100 })
  for (const changed of [
    bill({ schedule: { date: '2025-05-04' } }),
    bill({ schedule: { repeat: 'Monthly' } }),
    bill({ values: { amount: '300' } }),
  ]) {
    assert.throws(() => applyExpenseLedger(changed, stale), /changed|reopen/i)
  }
})

test('trashing a paid expense retains past spending, prevents purging and excludes copied drafts from the ledger', () => {
  const paid = pay(bill(), 100)
  const archived = { ...paid, deleted: Date.now() }
  const draft = conflictCopy(paid)
  assert.equal(planProtected(archived), true)
  assert.equal(planProtected(draft), false)
  assert.equal(canPayExpense(archived), false)
  assert.equal(ledgerRows([archived, draft]).length, 1)
  assert.deepEqual(dueItems([archived, draft]), [])
  const history = ledgerRows([archived, draft])
  assert.match(historyCSV(history), /"Archived"/)
  assert.equal(pastMonths(history, 1, 'GHS')[0].amount, 100)
  assert.equal(pastMonths(history, 1, 'USD')[0].amount, 0)
  assert.deepEqual(pastMonths(history, 1, 'GHS'), pastMonths(ledgerRows([paid]), 1, 'GHS'))
})
