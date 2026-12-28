import assert from 'node:assert/strict'
import test from 'node:test'
import {
  askDeletion,
  deletionStatus,
  handOverText,
  pendingText,
  warningText,
  withdrawDeletion,
} from '../lib/accountDeletion.ts'

const status = { days: 30, removing: true, request: null, handOver: [] }
const request = { requestedAt: '2027-01-15T12:00:00Z', removeAfter: '2027-02-14T12:00:00Z' }
const at = Date.parse(request.requestedAt)

test('names the day only when accounts are really removed', () => {
  assert.match(warningText(status, at), /will be deleted on 14 February 2027\. .*can’t be undone/)
  assert.match(pendingText({ ...status, request }), /will be deleted on 14 February 2027/)
  const off = { ...status, removing: false }
  assert.doesNotMatch(warningText(off, at), /will be deleted/)
  assert.match(warningText(off, at), /at least 30 days, and until deleting is switched on/)
  assert.doesNotMatch(pendingText({ ...off, request }), /will be deleted/)
  assert.equal(pendingText(status), '')
})

test('says which teams need another supervisor', () => {
  const need = (...names) => handOverText({ ...status, handOver: names.map((name) => ({ id: name, name })) })
  assert.equal(need(), '')
  assert.match(need('Quay'), /only supervisor of Quay\./)
  assert.match(need('Quay', 'Harbor', 'Pier'), /of Quay, Harbor and Pier\./)
  const held = { ...status, request, handOver: [{ id: 'q', name: 'Quay' }] }
  assert.doesNotMatch(pendingText(held), /will be deleted/)
})

test('asks, reads and withdraws at one address', async () => {
  const calls = []
  const fetcher = async (url, init) => {
    calls.push(init.method + ' ' + url)
    return Response.json(status)
  }
  assert.deepEqual(await deletionStatus(fetcher), status)
  await askDeletion(fetcher)
  await withdrawDeletion(fetcher)
  assert.deepEqual(calls, ['GET /api/v2/me/deletion', 'PUT /api/v2/me/deletion', 'DELETE /api/v2/me/deletion'])
})
