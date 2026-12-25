import assert from 'node:assert/strict'
import test from 'node:test'
import { ApiError, client } from '../lib/api.ts'
import { fileError, fileProblem } from '../lib/attachments.ts'
import { serverStore } from '../lib/serverStore.ts'
import { attachments } from '../lib/store.ts'

const target = { id: 'local-tool', kind: 'tool', workspace: 'personal' }

test('demo builds have no server attachments', () => {
  assert.equal(attachments(''), undefined)
})

test('an item that never reached the server has no files yet', async () => {
  const store = serverStore(async () => assert.fail('nothing should be sent'))
  await assert.rejects(store.attachments.list(target), /Save this item first/)
  await assert.rejects(store.attachments.add(target, new File(['a'], 'a.txt'), 'key'), /Save this item first/)
})

test('a file is sent as it is, and read back as bytes', async () => {
  const sent = []
  const call = client(async (path, init) => {
    sent.push({ path, ...init })
    return new Response(init.method === 'POST' ? '{"id":"1"}' : 'bytes')
  })
  const file = new File(['hello'], 'a.txt', { type: 'text/html' })
  await call('x', { method: 'POST', key: 'k', file })
  assert.equal(sent[0].body, file)
  assert.equal(sent[0].headers['content-type'], 'application/octet-stream')
  assert.equal(sent[0].headers['idempotency-key'], 'k')
  assert.equal(await (await call('x', { blob: true })).body.text(), 'bytes')
})

test('a refused download gives the reason, not a file', async () => {
  const call = client(async () => new Response('{"code":"ATTACHMENTS_OFF"}', { status: 503 }))
  await assert.rejects(call('x', { blob: true }), (e) => {
    assert.equal(fileError(e), 'File storage is switched off right now.')
    return true
  })
})

test('empty and oversized files are refused before sending', () => {
  assert.match(fileProblem({ name: 'a.txt', size: 0 }, 10485760), /empty/)
  assert.match(fileProblem({ name: 'a.txt', size: 10485761 }, 10485760), /up to 10 MB/)
  assert.equal(fileProblem({ name: 'a.txt', size: 10485760 }, 10485760), '')
  assert.match(fileError(new ApiError('x', 404)), /no longer available/)
})

test('each virus check answer has its own words', () => {
  const says = (code) => fileError(new ApiError('x', 409, code))
  assert.match(says('FILE_CHECKING'), /still being checked/)
  assert.match(says('FILE_BLOCKED'), /did not pass/)
  assert.match(says('FILE_REFUSED'), /unsafe/)
})
