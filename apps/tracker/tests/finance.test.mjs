import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  balance,
  charge,
  chargeLabel,
  historyCSV,
  latestEntry,
  paidSoFar,
  paymentTotal,
  percentageCost,
  readTerms,
  reverseEntry,
  settle,
} from '../lib/finance.ts'

const plan = (extra = {}) => ({
  id: 's101',
  name: 'Example',
  plan: 'Business',
  currency: 'GHS',
  cost: 100,
  renewal: '2024-01-31',
  cycle: 'Monthly',
  kind: 'subscription',
  status: 'Active',
  payments: [],
  ...extra,
})
const pay = (amount, extra = {}) => ({ date: '2024-01-31', amount, ...extra })
const total = (row) => row.payments.reduce((sum, p) => sum + paymentTotal(row, p), 0)
const terms = (values) => {
  const f = new FormData()
  for (const [k, v] of Object.entries(values)) f.set(k, String(v))
  return f
}

test('partial settlements keep the active period, preserve the forecast and recover month-end anchors', () => {
  const source = plan()
  const part = settle(source, pay(35))
  assert.equal(source.payments.length, 0)
  assert.equal(part.renewal, '2024-01-31')
  assert.equal(balance(part), 65)
  assert.match(chargeLabel(part), /65.00 left/)
  const closed = settle(part, pay(65))
  assert.equal(closed.renewal, '2024-02-29')
  assert.equal(balance(closed), 100)
  assert.equal(total(closed), 100)
  assert.equal(settle(closed, pay(100)).renewal, '2024-03-31')
})
test('zero, duplicate excess, invalid dates and ambiguous waivers fail without modifying a plan', () => {
  const s = settle(plan(), pay(50))
  for (const input of [
    pay(0),
    pay(-1),
    pay(51),
    pay(0.001),
    pay(1, { waive: true, note: 'test' }),
    pay(0, { waive: true }),
    pay(1, { date: '2024-02-30' }),
    pay(1, { date: '9999-01-01' }),
  ]) {
    assert.throws(() => settle(s, input))
  }
  assert.equal(s.payments.length, 1)
  assert.throws(() => settle({ ...s, status: 'Paused' }, pay(10)), /active/)
  assert.throws(() => settle({ ...s, deleted: 100 }, pay(10)), /active/)
  assert.throws(() => readTerms(terms({ cycle: s.cycle, renewal: '2024-02-15' }), 100, s), /partial/)
})
test('waiving a remainder retains actual spending and reversing it reopens only that remainder', () => {
  const s = settle(plan(), pay(40))
  const waived = settle(s, pay(0, { waive: true, note: 'Vendor credit' }))
  assert.equal(waived.payments[1].waived, 60)
  assert.equal(waived.renewal, '2024-02-29')
  assert.equal(total(waived), 40)
  const reopened = reverseEntry(waived, waived.payments[1].id, 'Correction')
  assert.equal(reopened.renewal, '2024-01-31')
  assert.equal(balance(reopened), 60)
  assert.equal(total(reopened), 40)
})
test('reversals are append-only, belong to the original reporting month and cannot be replayed', () => {
  const partial = settle(plan(), pay(35.5))
  const full = settle(partial, pay(64.5))
  const posted = full.payments[1].id
  assert.throws(() => reverseEntry(full, full.payments[0].id, 'order'), /recent/)
  assert.throws(() => reverseEntry(full, posted, ''), /Explain/)
  const reopened = reverseEntry(full, posted, 'Incorrect amount')
  assert.equal(reopened.payments.length, 3)
  assert.equal(reopened.payments[1].amount, 64.5)
  assert.equal(reopened.payments[2].date, full.payments[1].date)
  assert.equal(total(reopened), 35.5)
  assert.equal(balance(reopened), 64.5)
  assert.throws(() => reverseEntry(reopened, posted, 'again'), /recent/)
  assert.equal(restore(reopened).renewal, '2024-01-31')
  assert.equal(total(restore(reopened)), 0)
  function restore(s) {
    return reverseEntry(s, latestEntry(s).id, 'Undo first part')
  }
})
test('planning estimates and uncertain costs use confirmed actuals without changing the following forecast', () => {
  for (const basis of ['Variable', 'Estimate', 'Range', 'Unknown', 'Percentage']) {
    const s = plan({ ...readTerms(terms({ basis, upper: 450, rate: 20 }), 400) })
    const expected = basis === 'Unknown' ? 0 : basis === 'Percentage' ? 80 : 400
    assert.equal(balance(s), expected)
    assert.throws(() => settle(s, pay(420)), /actual/)
    const part = settle(s, pay(100, { actual: 420 }))
    assert.equal(paidSoFar(part), 100)
    assert.equal(charge(part), 420)
    assert.equal(balance(part), 320)
    const finished = settle(part, pay(320, { actual: 600 }))
    assert.equal(finished.renewal, '2024-02-29')
    assert.equal(balance(finished), expected)
  }
  assert.throws(() => readTerms(terms({ basis: 'Range', upper: 200 }), 400), /maximum/)
  assert.equal(percentageCost(1200, 20), 240)
  assert.equal(percentageCost(0.05, 10), 0.01)
  assert.throws(() => percentageCost(100, 101))
})
test('cent arithmetic closes exact obligations and archive export preserves reversal lines and escapes formulas', () => {
  const partial = settle(plan({ cost: 0.3, name: '=2+2' }), pay(0.1, { note: '@TEST, "x"' }))
  const full = settle(partial, pay(0.2))
  assert.equal(full.renewal, '2024-02-29')
  const row = reverseEntry(full, latestEntry(full).id, 'undo')
  const csv = historyCSV([{ ...row, deleted: 100 }])
  assert.match(csv, /"Archived"/)
  assert.match(csv, /"Reversal"/)
  assert.match(csv, /-0.20/)
  assert.match(csv, /"'=2\+2"/)
  assert.ok(csv.includes('\'@TEST, ""x""'))
  assert.equal(csv.split('\r\n').length, 4)
})

test('percentage bills use cent rounding and reject inconsistent period evidence', () => {
  const share = plan({ basis: 'Percentage', rate: 12.5, baseAmount: 800 })
  const request = pay(0.13, { billBase: 1, actual: 0.13 })
  assert.equal(settle(share, request).payments[0].billRate, 12.5)
  assert.throws(() => settle(share, { ...request, billBase: 2 }), /match/)
  assert.throws(() => settle(share, { ...request, billBase: -1 }), /valid/)
  assert.equal(settle(share, pay(53, { actual: 53 })).payments[0].billBase, undefined)
})
