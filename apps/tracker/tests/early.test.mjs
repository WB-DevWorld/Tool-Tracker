import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { earlyScript, fetchEarly } from '../lib/early.ts'

const kept = { fetch: globalThis.fetch }
let asked
beforeEach(() => {
  asked = []
  globalThis.window = globalThis
  globalThis.location = { pathname: '/' }
  globalThis.localStorage = { getItem: () => 'two' }
  globalThis.fetch = async (url) => {
    asked.push(url)
    return Response.json(
      url.includes('?limit=100')
        ? {
            entries: [
              { id: 'me', kind: 'personal' },
              { id: 'one', kind: 'organization' },
              { id: 'two', kind: 'organization' },
            ],
          }
        : { url, turn: asked.length },
    )
  }
})
afterEach(() => {
  globalThis.fetch = kept.fetch
  for (const name of ['window', 'location', 'localStorage', 'ttEarly']) delete globalThis[name]
})
const lists = '/api/v2/workspaces?limit=100'
const page = (id) => '/api/v2/workspaces/' + id + '/snapshot'
const run = () => (0, eval)(earlyScript)

test('the script asks for the account, the personal workspace and the team opened last', async () => {
  run()
  await globalThis.ttEarly.ready
  assert.deepEqual(asked, ['/api/auth/get-session', lists, page('me'), page('two')])
})

test('the app takes each early answer over once, then asks again', async () => {
  run()
  assert.equal((await (await fetchEarly(lists)).json()).entries.length, 3)
  // Asked right after the list, before the script has read it.
  assert.equal((await (await fetchEarly(page('two'))).json()).url, page('two'))
  assert.equal(asked.length, 4)
  await fetchEarly(page('two'))
  assert.equal(asked.length, 5)
  // The app has a copy and asks whether it changed.
  await fetchEarly(page('me'), { headers: { 'if-none-match': 'W/"a"' } })
  assert.equal(asked.length, 6)
})

test('an early answer is not used after a change or once it is old', async (t) => {
  run()
  await globalThis.ttEarly.ready
  await fetchEarly('/api/v2/workspaces/me/tools', { method: 'POST' })
  await fetchEarly(page('me'))
  assert.equal(asked.filter((x) => x === page('me')).length, 2)
  run()
  await globalThis.ttEarly.ready
  const now = Date.now()
  t.mock.method(Date, 'now', () => now + 11_000)
  await fetchEarly(page('me'))
  assert.equal(asked.filter((x) => x === page('me')).length, 4)
})

test('a failed early answer fails like any other, and the public pages ask for nothing', async () => {
  globalThis.fetch = async (url) => {
    asked.push(url)
    throw new TypeError('offline')
  }
  run()
  await globalThis.ttEarly.ready
  await assert.rejects(fetchEarly(lists), /offline/)
  asked = []
  globalThis.location = { pathname: '/security' }
  run()
  assert.deepEqual(asked, [])
})
