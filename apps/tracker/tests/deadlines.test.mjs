import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hasDeadlines, moveCancelBy, readDeadlines } from '../lib/deadlines.ts'
import { reverseEntry, settle } from '../lib/finance.ts'
import { dueItems, occurrencesInRange, reminderItems } from '../lib/schedule.ts'
import { subscriptionEntry, subscriptionInput } from '../lib/serverStore.ts'

const plan = (extra = {}) => ({
  id: 's1',
  kind: 'subscription',
  workspace: 'personal',
  name: 'Figma',
  plan: 'Team',
  category: 'Design',
  department: '',
  description: '',
  seats: 1,
  status: 'Active',
  currency: 'GHS',
  cost: 100,
  cycle: 'Monthly',
  renewal: '2025-01-31',
  payments: [],
  collections: [],
  attachments: [],
  modified: 0,
  ...extra,
})
const form = (values) => {
  const data = new FormData()
  for (const [k, v] of Object.entries(values)) data.set(k, v)
  return data
}

test('the form gives dates and an answer, or clears them', () => {
  assert.deepEqual(readDeadlines(form({ cancelBy: '2025-01-01', autoRenew: 'no' }), '2025-01-31'), {
    cancelBy: '2025-01-01',
    trialEnds: undefined,
    autoRenew: false,
  })
  assert.equal(hasDeadlines(readDeadlines(form({}), '2025-01-31')), false)
  assert.equal(hasDeadlines({ autoRenew: false }), true)
  assert.throws(() => readDeadlines(form({ cancelBy: '2025-02-01' }), '2025-01-31'), /on or before/)
  assert.throws(() => readDeadlines(form({ trialEnds: '2025-02-30' }), '2025-01-31'), /trial/)
})

test('the last day to cancel keeps its notice when a period is paid or reversed', () => {
  const paid = settle(plan({ cancelBy: '2025-01-01' }), { date: '2025-01-31', amount: 100 })
  assert.deepEqual([paid.renewal, paid.cancelBy], ['2025-02-28', '2025-01-29'])
  const part = settle(plan({ cancelBy: '2025-01-01' }), { date: '2025-01-31', amount: 40 })
  assert.equal(part.cancelBy, '2025-01-01')
  const back = reverseEntry(paid, paid.payments[0].id, 'Wrong plan')
  assert.deepEqual([back.renewal, back.cancelBy], ['2025-01-31', '2025-01-01'])
  assert.equal(moveCancelBy(undefined, '2025-01-31', '2025-02-28'), undefined)
})

test('dates to decide by are listed until they pass, and are never bills', () => {
  const rows = [plan({ cancelBy: '2025-01-10', trialEnds: '2025-01-05' })]
  const list = (today) => dueItems(rows, today).map((x) => [x.date, x.event])
  assert.deepEqual(list('2025-01-05'), [
    ['2025-01-05', 'trial'],
    ['2025-01-10', 'cancel'],
    ['2025-01-31', undefined],
  ])
  assert.deepEqual(list('2025-01-11'), [['2025-01-31', undefined]])
  // Three weeks before the renewal, the reminder is already there.
  assert.deepEqual(
    reminderItems(rows, '2025-01-06').map((x) => x.detail),
    ['Last day to cancel'],
  )
  assert.deepEqual(dueItems([plan({ cancelBy: '2025-01-10', status: 'Cancelled' })], '2025-01-01'), [])
  // Only the renewal is projected into later months.
  assert.deepEqual(
    occurrencesInRange(dueItems(rows, '2025-01-01'), '2025-02-01', '2025-02-28', true).map((x) => x.event),
    [undefined],
  )
})

test('the server gets every answer, so a cleared one is cleared there too', () => {
  const sent = subscriptionInput(plan({ cancelBy: '2025-01-10', autoRenew: false }), null)
  assert.deepEqual([sent.cancelBy, sent.trialEnds, sent.autoRenew], ['2025-01-10', null, false])
  const row = { ...sent, id: 'x', anchorDay: 31, createdAt: '2025-01-01', updatedAt: '2025-01-01' }
  const read = subscriptionEntry(row, 's1', false, undefined, [])
  assert.equal(read.cancelBy, '2025-01-10')
  assert.equal(read.autoRenew, false)
  assert.equal('trialEnds' in read, false)
})
