import assert from 'node:assert/strict'
import test from 'node:test'
import { browserReminderEmails, describe, toggleDay } from '../lib/reminderEmails.ts'

test('keeps reminder email days within the limits, in order', () => {
  assert.deepEqual(toggleDay([7, 1], 0, 5), [7, 1, 0])
  assert.deepEqual(toggleDay([7, 1, 0], 1, 5), [7, 0])
  assert.deepEqual(toggleDay([3], 1, 3, true), [1, 3])
  assert.throws(() => toggleDay([30, 14, 7, 3, 1], 0, 5), /up to 5/)
  assert.throws(() => toggleDay([1, 2, 3], 7, 3, true), /up to 3/)
  assert.equal(describe({ before: [7, 0], after: [1] }), '7 days before, On the day, 1 day after')
  assert.equal(describe({ before: [], after: [] }), 'No days chosen')
})

test('keeps demo choices in the browser and sends nothing', async () => {
  const data = new Map()
  const api = browserReminderEmails({ getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) })
  assert.equal(api.live, false)
  assert.deepEqual(await api.defaults(), { enabled: false, before: [7, 1, 0], after: [1], sending: false })
  await api.saveDefaults({ enabled: true, before: [1], after: [] })
  assert.deepEqual(await api.defaults(), { enabled: true, before: [1], after: [], sending: false })
  const target = { id: 'r1', kind: 'record', workspace: 'personal' }
  await api.choose(target, { mode: 'off', before: [], after: [] })
  assert.equal((await api.choice(target)).mode, 'off')
  await api.choose(target, { mode: 'default', before: [], after: [] })
  assert.equal((await api.choice(target)).mode, 'default')
})
