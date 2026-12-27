import assert from 'node:assert/strict'
import test from 'node:test'
import {
  AccountError,
  accessLobbyPath,
  accountMember,
  accountsEnabled,
  arrival,
  currentAccount,
  keepSignedIn,
  refusalMessage,
  signIn,
  signOut,
  signOutEverywhere,
  signUp,
} from '../lib/account.ts'

function fake(status, body, calls = []) {
  const fetcher = async (url, init) => {
    calls.push({ url, init })
    return new Response(body === undefined ? '' : JSON.stringify(body), { status })
  }
  return { fetcher, calls }
}
const user = { id: 'u1', name: 'Ama', email: 'ama@example.com', image: null, emailVerified: false }

test('accounts turn on only for the server store', () => {
  assert.equal(accountsEnabled('server'), true)
  assert.equal(accountsEnabled(' Server '), true)
  for (const name of [undefined, '', 'browser', 'servers']) assert.equal(accountsEnabled(name), false)
})

test('signs in on the same origin and keeps only the public fields', async () => {
  const { fetcher, calls } = fake(200, { user, token: 'secret' })
  assert.deepEqual(await signIn(' ama@example.com ', 'pw-12345', fetcher), {
    id: 'u1',
    name: 'Ama',
    email: 'ama@example.com',
  })
  assert.equal(calls[0].url, '/api/auth/sign-in/email')
  assert.equal(calls[0].init.method, 'POST')
  assert.equal(calls[0].init.credentials, 'same-origin')
  assert.deepEqual(JSON.parse(calls[0].init.body), { email: 'ama@example.com', password: 'pw-12345' })
})

test('explains failures in plain words', async () => {
  await assert.rejects(signIn('a@b.c', 'x', fake(401, { code: 'INVALID_EMAIL_OR_PASSWORD' }).fetcher), {
    message: 'That email and password do not match an account.',
  })
  await assert.rejects(
    signIn('a@b.c', 'x', fake(429).fetcher),
    (e) => e instanceof AccountError && e.status === 429,
  )
  await assert.rejects(
    signIn('a@b.c', 'x', async () => {
      throw new TypeError('offline')
    }),
    { status: 0 },
  )
  await assert.rejects(signUp('Ama', 'a@b.c', 'short', fake(200, { user }).fetcher), { status: 400 })
  await assert.rejects(signUp(' ', 'a@b.c', 'long-enough', fake(200, { user }).fetcher), { status: 400 })
  await assert.rejects(
    signUp('Ama', 'a@b.c', 'long-enough', fake(422, { code: 'USER_ALREADY_EXISTS' }).fetcher),
    { message: /already exists/ },
  )
})

test('reads the session and signs out', async () => {
  assert.equal(await currentAccount(fake(200, null).fetcher), undefined)
  assert.equal((await currentAccount(fake(200, { user, session: {} }).fetcher)).email, 'ama@example.com')
  const { fetcher, calls } = fake(200, { success: true })
  await signOut(fetcher)
  assert.equal(calls[0].url, '/api/auth/sign-out')
})

test('a signed-out real-user build goes to the welcome page instead of failing', async () => {
  const { loadFailure, mayKeepPage } = await import('../lib/account.ts')
  const signedOut = Object.assign(new Error('Sign in again.'), { status: 401 })
  assert.equal(loadFailure(signedOut, true), 'welcome')
  assert.equal(loadFailure(signedOut, false), 'Sign in again.')
  assert.equal(loadFailure(Object.assign(new Error('Server down'), { status: 503 }), true), 'Server down')
  assert.match(loadFailure('odd', true), /could not load/)
  // A refresh that must wait leaves an open workspace, and any typing, on the page.
  const busy = Object.assign(new Error('Wait'), { status: 429 })
  assert.deepEqual([mayKeepPage(busy, true), mayKeepPage(busy, false)], [true, false])
  assert.equal(mayKeepPage(signedOut, true), false)
})

test('a personal profile is the signed-in person, never the sample one', () => {
  const me = accountMember({ id: 'u1', name: ' Efua Boateng ', email: 'efua@example.com' })
  assert.deepEqual([me.id, me.name, me.email], ['u1', 'Efua Boateng', 'efua@example.com'])
  assert.equal(accountMember().name, 'Your account')
})

test('reads how someone came back from AccessLobby and explains refusals', async () => {
  assert.deepEqual(arrival('?sign-in=done'), { step: 'sign-in', result: 'done' })
  assert.deepEqual(arrival('?connect=expired'), { step: 'connect', result: 'expired' })
  assert.equal(arrival('?other=1'), undefined)
  assert.match(refusalMessage('account-exists'), /connect AccessLobby/)
  assert.doesNotMatch(refusalMessage('account-exists', false), /password/)
  // Never a permission decision for a reason this build doesn't know.
  for (const kind of ['new-reason', 'constructor']) assert.match(refusalMessage(kind), /not set up/)
  assert.equal(accessLobbyPath('create'), '/api/auth/accesslobby/sign-in?create=1')
  const { fetcher, calls } = fake(200, { url: 'https://lobby.example/logout', everywhere: true })
  assert.equal((await signOutEverywhere(fetcher)).url, 'https://lobby.example/logout')
  assert.equal(calls[0].init.method, 'POST')
})

test('keeps a sign-in in use while the person works, and only then', () => {
  let time = 0
  let checks = 0
  const page = new EventTarget()
  const stop = keepSignedIn(
    () => {
      checks += 1
      return Promise.reject(new Error('offline'))
    },
    page,
    () => time,
  )
  const work = (minute, name = 'keydown') => {
    time = minute * 60_000
    page.dispatchEvent(new Event(name))
  }
  work(1)
  assert.equal(checks, 0)
  work(6)
  work(7, 'pointerdown')
  assert.equal(checks, 1)
  // Time alone asks nothing; the next touch does.
  time = 40 * 60_000
  assert.equal(checks, 1)
  work(41, 'wheel')
  assert.equal(checks, 2)
  stop()
  work(60)
  assert.equal(checks, 2)
})
