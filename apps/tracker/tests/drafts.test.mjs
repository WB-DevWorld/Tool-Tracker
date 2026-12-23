import assert from 'node:assert/strict'
import test from 'node:test'
import { ApiError } from '../lib/api.ts'
import { draftError, fill } from '../lib/drafts.ts'
import { serverStore } from '../lib/serverStore.ts'
import { drafts } from '../lib/store.ts'

const blank = { seats: '1', currency: 'GHS', cycle: 'Monthly' }
const draft = {
  fields: { name: 'Figma', amount: '45.00', currency: 'USD', cycle: 'Yearly', seats: '3' },
  quotes: { name: 'Figma' },
}

test('a draft fills an untouched form and says what it could not find', () => {
  const result = fill('subscription', draft, { ...blank }, blank)
  assert.deepEqual(result.fields, draft.fields)
  assert.deepEqual(result.missing, ['plan', 'renewal', 'category'])
})

test('a draft never replaces what the person typed', () => {
  const now = { ...blank, name: 'Figma for the studio', seats: '5' }
  const result = fill('subscription', draft, now, blank)
  assert.equal(result.fields.name, undefined)
  assert.equal(result.fields.seats, undefined)
  assert.equal(result.fields.cycle, 'Yearly')
})

test('an amount and its currency are filled together or not at all', () => {
  const result = fill('subscription', draft, { ...blank, amount: '40' }, blank)
  assert.equal(result.fields.amount, undefined)
  assert.equal(result.fields.currency, undefined)
})

test('a second draft can replace the first, but not a later edit', () => {
  const drafted = { ...blank, ...draft.fields }
  const next = { fields: { name: 'Canva', seats: '9' }, quotes: {} }
  const result = fill('subscription', next, { ...drafted, seats: '4' }, drafted)
  assert.deepEqual(result.fields, { name: 'Canva' })
})

test('only fields of the open form are filled', () => {
  assert.deepEqual(fill('tool', draft, {}, {}).fields, { name: 'Figma' })
})

test('failures say what to do next', () => {
  assert.match(draftError(new ApiError('x', 429, 'AI_LIMIT')), /tomorrow/)
  assert.match(draftError(new ApiError('x', 503, 'AI_BUSY')), /Try again/)
  assert.equal(draftError(new ApiError('Your session ended.', 401, 'UNAUTHENTICATED')), 'Your session ended.')
})

test('demo builds have no Fill from text; real-user builds ask the server', async () => {
  assert.equal(drafts(''), undefined)
  const store = serverStore(async (path) => {
    assert.equal(path, 'me/drafts')
    return { body: { enabled: false } }
  })
  assert.equal(await store.drafts.available(), false)
})
