import assert from 'node:assert/strict'
import test from 'node:test'
import { signIn } from '../lib/account.ts'
import { client } from '../lib/api.ts'
import { startingValues } from '../lib/obligations.ts'
import { toolInput } from '../lib/serverStore.ts'
import { categoryOf, day, webAddress } from '../lib/tracker.ts'
import { autoMap, previewImport } from '../lib/views.ts'

test('a category left blank is sent as Other', () => {
  assert.equal(categoryOf('  '), 'Other')
  assert.equal(categoryOf(' Design '), 'Design')
  assert.equal(toolInput({ name: 'Canva', category: '', department: '' }).category, 'Other')
})

test('a website typed without https is completed, and anything else is left alone', () => {
  assert.equal(webAddress(' canva.com '), 'https://canva.com')
  assert.equal(webAddress('canva.com/teams?x=1'), 'https://canva.com/teams?x=1')
  for (const value of ['', 'canva', 'http://canva.com', 'javascript:alert(1)', 'user@canva.com'])
    assert.equal(webAddress(value), value)
  const data = [
    ['Name', 'Website'],
    ['Figma', 'figma.com'],
    ['Odd', 'not a site'],
  ]
  const rows = previewImport(data, autoMap(data[0]), [], 'personal')
  assert.equal(rows[0].tool.website, 'https://figma.com')
  assert.equal(rows[1].issue, 'Invalid website')
})

test('a new expense starts dated today with a currency, so the list shows it', () => {
  const field = (id, kind, options) => ({ id, label: id, kind, options })
  const fields = [
    field('date', 'date'),
    field('currency', 'choice', ['GHS', 'USD']),
    field('basis', 'choice', ['Exact', 'Range']),
    field('amount', 'number'),
  ]
  assert.deepEqual(startingValues({ fields }, 'USD'), { currency: 'USD', basis: 'Exact', date: day() })
  // A form that doesn't offer the currency is left for the person to fill in.
  assert.equal(startingValues({ fields }, 'EUR').currency, undefined)
  assert.deepEqual(startingValues({ fields: fields.slice(0, 1) }, 'USD'), {})
  assert.deepEqual(startingValues(undefined, 'USD'), {})
})

test('a refused entry names the field to check', async () => {
  const refuse = (body) => client(async () => new Response(JSON.stringify(body), { status: 422 }))('tools')
  await assert.rejects(refuse({ errors: [{ pointer: '/category' }] }), /Check the category and try again/)
  await assert.rejects(refuse({ errors: [{ pointer: '/values/x' }] }), /Some details need attention/)
  await assert.rejects(refuse({}), /Some details need attention/)
})

test('an unreachable sign-in service is not reported as a lost session or an unknown fault', async () => {
  const refuse = (status, code) =>
    client(async () => new Response(JSON.stringify({ code }), { status }))('workspaces')
  await assert.rejects(refuse(503, 'SIGN_IN_CHECK_UNAVAILABLE'), { message: /AccessLobby can’t be reached/ })
  await assert.rejects(refuse(503, 'constructor'), { message: /Something went wrong/ })
  await assert.rejects(refuse(401, 'UNAUTHENTICATED'), { message: /new tab/ })
})

test('an unexplained failure gives the number to quote, and only a real one', async () => {
  const refuse = (number, status = 500) =>
    client(async () => new Response('', { status, headers: { 'x-error-number': number } }))('workspaces')
  await assert.rejects(refuse('482-109-375'), {
    message: 'Something went wrong. Please try again. Error number: 482-109-375.',
  })
  await assert.rejects(refuse('<b>1</b>'), { message: 'Something went wrong. Please try again.' })
  await assert.rejects(refuse('482-109-375', 404), { message: /no longer available/ })
  await assert.rejects(
    signIn(
      'ama@example.com',
      'x',
      async () => new Response('', { status: 502, headers: { 'x-error-number': '482-109-375' } }),
    ),
    { message: /Error number: 482-109-375\.$/ },
  )
})
