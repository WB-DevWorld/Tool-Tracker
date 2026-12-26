// The same first visit where AccessLobby is the only way in, as on the live
// site. A stand-in plays AccessLobby: it shows a sign-in page and remembers
// the browser, but checks no password. Needs what first-visit.test.mjs needs.
import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { after, before, test } from 'node:test'
import { button, close, desk, dialog, main, open, phone, sound, view, visitor } from './app.mjs'

const origin = 'http://localhost:3420'
const lobby = 'http://localhost:3422'
const client = 'tool-tracker'
const keys = generateKeyPairSync('rsa', { modulusLength: 2048 })
const now = () => Math.floor(Date.now() / 1000)
const people = new Map() // email -> person
const browsers = new Map() // cookie -> sign-in
const codes = new Map() // code -> { asked, visit }
const receipts = new Map() // receipt -> sign-in, until it ends

function token(claims) {
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const body =
    part({ alg: 'RS256', kid: 'k1' }) + '.' + part({ iss: lobby, iat: now(), exp: now() + 900, ...claims })
  return body + '.' + sign('sha256', Buffer.from(body), keys.privateKey).toString('base64url')
}

const server = createServer(async (request, response) => {
  let raw = ''
  for await (const chunk of request) raw += chunk
  const url = new URL(request.url, lobby)
  const ask = url.searchParams
  const form = new URLSearchParams(raw)
  const json = (body, status = 200) =>
    response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  const go = (location, headers) => response.writeHead(302, { location, ...headers }).end()
  const cookie = /lobby=([\w-]+)/.exec(request.headers.cookie ?? '')?.[1]
  const [, bearer] = (request.headers.authorization ?? '').split(' ')
  const back = (visit) => {
    const code = randomUUID()
    codes.set(code, { asked: ask, visit })
    return ask.get('redirect_uri') + '?' + new URLSearchParams({ code, state: ask.get('state'), iss: lobby })
  }
  switch (url.pathname) {
    case '/.well-known/openid-configuration':
      return json({
        issuer: lobby,
        authorization_endpoint: lobby + '/auth',
        token_endpoint: lobby + '/token',
        jwks_uri: lobby + '/certs',
        end_session_endpoint: lobby + '/logout',
      })
    case '/certs':
      return json({ keys: [{ ...keys.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256' }] })
    case '/auth': {
      if (request.method === 'POST') {
        const email = form.get('email')
        if (!people.has(email)) people.set(email, { id: randomUUID(), email, name: form.get('name') })
        const visit = { id: randomUUID(), person: people.get(email) }
        browsers.set(visit.id, visit)
        return go(back(visit), { 'set-cookie': 'lobby=' + visit.id + '; Path=/; HttpOnly' })
      }
      if (browsers.has(cookie) && !ask.has('prompt')) return go(back(browsers.get(cookie)))
      return response
        .writeHead(200, { 'content-type': 'text/html' })
        .end(
          '<form method="post"><label>Name <input name="name"></label>' +
            '<label>Email <input name="email"></label><button>Continue</button></form>',
        )
    }
    case '/token': {
      const { asked, visit } = codes.get(form.get('code')) ?? {}
      codes.delete(form.get('code'))
      const challenge = createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url')
      if (asked?.get('code_challenge') !== challenge) return json({ error: 'invalid_grant' }, 400)
      const { id: sub, email, name } = visit.person
      const who = { sub, sid: visit.id, azp: client }
      return json({
        access_token: token({ ...who, aud: 'accesslobby-api' }),
        id_token: token({
          ...who,
          aud: client,
          nonce: asked.get('nonce'),
          email,
          email_verified: true,
          name,
          auth_time: now(),
        }),
        refresh_token: randomUUID(),
      })
    }
    case '/v1/consumer-capabilities':
      return json({ peerSessionVersions: ['accesslobby.peer-session.v0.1'] })
    case '/v1/application-entry':
      return json({ clientId: client, admitted: true })
    case '/v1/me': {
      const { sub, sid } = JSON.parse(Buffer.from(bearer.split('.')[1], 'base64url'))
      const receipt = randomBytes(32).toString('base64url')
      receipts.set(receipt, sid)
      return json({
        contract: 'accesslobby.identity.v0.1',
        person: { id: sub, status: 'active' },
        peerSession: { contract: 'accesslobby.peer-session.v0.1', receipt, expiresAt: now() + 900 },
      })
    }
    case '/v1/peer-sessions/status':
      return json({ active: receipts.has(bearer) })
    case '/v1/peer-sessions/end': {
      const sid = receipts.get(bearer)
      for (const [receipt, of] of receipts) if (of === sid) receipts.delete(receipt)
      return json({ active: false, ended: true })
    }
    case '/logout':
      browsers.delete(cookie)
      return go(ask.get('post_logout_redirect_uri'))
    default:
      return json({ error: 'not_found' }, 404)
  }
})

before(async () => {
  server.listen(3422, 'localhost')
  await once(server, 'listening')
  await open(3420, {
    PASSWORD_SIGN_IN: 'off',
    ACCESSLOBBY_CLIENT_ID: client,
    ACCESSLOBBY_ISSUER: lobby,
    ACCESSLOBBY_API: lobby,
    ACCESSLOBBY_WEB: lobby,
  })
})
after(async () => {
  await close()
  server.close()
})

const lobbyLink = (page) => dialog(page).getByRole('link', { name: /with AccessLobby$/ })
async function register(page, name) {
  await button(page, 'Create a free account').click()
  await lobbyLink(page).waitFor()
  assert.equal(await page.getByLabel('Password').count(), 0, 'offers a password that can’t be used')
  await lobbyLink(page).click()
  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Email').fill(randomUUID() + '@example.com')
  await button(page, 'Continue').click()
}
async function profile(page, choice) {
  await button(page, 'Profile menu').click()
  await button(page, choice).click()
}

test('a newcomer signs up through AccessLobby, saves a tool and can leave a shared device', async () => {
  const page = await visitor(phone)
  await page.goto(origin)
  await button(page, 'Privacy').click()
  await dialog(page).getByText(/choose Sign out of all connected apps/).waitFor()
  assert.equal(await dialog(page).getByText(/Tool Tracker password/).count(), 0)
  await sound(page, 'Privacy')
  await page.keyboard.press('Escape')

  await register(page, 'Ama First')
  await page.getByRole('heading', { name: 'Start your personal tracker' }).waitFor()
  await view(page, 'tools')
  await main(page).getByRole('button', { name: 'Add tool' }).click()
  await page.getByLabel('Tool name').fill('Canva')
  await dialog(page).getByRole('button', { name: 'Add tool' }).click()
  await page.getByRole('heading', { name: 'Tool details' }).waitFor()
  await page.reload()
  // The tool that was open is open again.
  await button(page, 'Close').click()
  await main(page).getByRole('button', { name: /^Canva/ }).first().waitFor()

  // Signing out here alone leaves AccessLobby signed in, and says so.
  await profile(page, 'Sign out')
  await page.getByText(/still signed in to AccessLobby/).waitFor()
  await button(page, 'Sign in').click()
  await lobbyLink(page).click()
  await page.getByRole('heading', { level: 1, name: 'Overview' }).waitFor()

  await profile(page, 'Sign out of all connected apps')
  await button(page, 'Create a free account').waitFor()
  await button(page, 'Sign in').click()
  await lobbyLink(page).click()
  // The next person is asked who they are.
  await page.getByLabel('Email').waitFor()
})

test('an invitation survives the trip to AccessLobby and back', async () => {
  const lead = await visitor(desk)
  await lead.goto(origin)
  await register(lead, 'Kofi Lead')
  await lead.getByRole('heading', { name: 'Start your personal tracker' }).waitFor()
  await lead.locator('.workspace-switch').click()
  await button(lead, 'Set up or join a team').click()
  await lead.getByLabel('Or start a team').fill('Harbor Works')
  await button(lead, 'Create team').click()
  await lead.getByRole('heading', { name: 'Start your team’s tracker' }).waitFor()
  await view(lead, 'team')
  await button(lead, 'Invite member').click()
  await lead.getByLabel('Full name').fill('Efua Staff')
  await button(lead, 'Create invitation').click()
  const link = await lead.getByLabel('Link to share').inputValue()

  const guest = await visitor(phone)
  await guest.goto(link)
  await guest.getByText('You’re invited to join a team').waitFor()
  await register(guest, 'Efua Staff')
  await button(guest, 'Join team').click()
  await guest.getByRole('heading', { name: 'Members' }).waitFor()
  await sound(guest, 'Team')
})
