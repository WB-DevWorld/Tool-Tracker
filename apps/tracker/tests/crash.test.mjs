import assert from 'node:assert/strict'
import test from 'node:test'
import { crashOf, crashReporter, watchCrashes } from '../lib/crash.ts'

const at = { origin: 'https://t.example', hash: '#/tools/AbC123' }
const file = 'https://t.example/_next/static/chunks/app-1a.js'
const typed = 'ama@example.com paid 500'
function crash(stack, message = typed) {
  const error = new TypeError(message)
  error.stack = stack
  return error
}

test('a crash says its kind, the view and the place, never the message or the address', () => {
  const chrome = crash(
    `TypeError: ${typed}\n    at Row (${file}:1:234)\n    at ${file}:2:5\n    at x (<anonymous>)`,
  )
  assert.deepEqual(crashOf(chrome, at), {
    kind: 'TypeError',
    view: 'tools',
    places: ['Row _next/static/chunks/app-1a.js:1:234', '_next/static/chunks/app-1a.js:2:5'],
  })
  const safari = crash(`Row@${file}:1:234\n@${file}:2:5\n[native code]`)
  assert.deepEqual(crashOf(safari, at), crashOf(chrome, at))
  assert.equal(crashOf(chrome, { ...at, hash: '#/Ama Mensah' }).view, '')
  assert.equal(crashOf(chrome, { ...at, hash: '' }).view, '')
  // Extensions and anything that isn't an error are not ours.
  assert.equal(crashOf(crash('at x (chrome-extension://abc/a.js:1:2)'), at), undefined)
  assert.equal(crashOf(typed, at), undefined)
})

test('one page reports each crash once and few in all', async (t) => {
  globalThis.location = at
  t.after(() => delete globalThis.location)
  const sent = []
  const report = crashReporter(async (path, init) => {
    sent.push(init.body)
    return new Response(null, { status: 204, headers: { 'x-error-number': '482-109-375' } })
  })
  const line = (n) => crash(`Row@${file}:1:${n}`)
  assert.equal(await report(line(1)), '482-109-375')
  assert.equal(await report(line(1)), '482-109-375')
  assert.equal(sent.length, 1)
  for (let n = 2; n < 20; n++) await report(line(n))
  assert.equal(sent.length, 3)
  assert.equal(await report(line(50)), undefined)
  assert.doesNotMatch(sent.join(), /ama|AbC/)

  // Offline, or refused: no number is shown.
  const refused = crashReporter(async () => new Response(null, { status: 429 }))
  assert.equal(await refused(line(1)), undefined)
  const offline = crashReporter(async () => Promise.reject(new TypeError('offline')))
  assert.equal(await offline(line(1)), undefined)
})

test('watching ends with the page', () => {
  const heard = []
  const page = {
    addEventListener: (name) => heard.push(name),
    removeEventListener: (name) => heard.splice(heard.indexOf(name), 1),
  }
  const stop = watchCrashes(page)
  assert.deepEqual(heard, ['error', 'unhandledrejection'])
  stop()
  assert.deepEqual(heard, [])
})
