import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config, origin, start } from '../scripts/serve.mjs'

async function listen(server) {
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  return server.address().port
}

test('serves the export and forwards only auth and v2 to the API', async (t) => {
  const seen = []
  const api = createServer((req, res) => {
    let body = ''
    req.on('data', (chunk) => (body += chunk))
    req.on('end', () => {
      seen.push({
        method: req.method,
        url: req.url,
        headers: req.headers,
        body,
      })
      res.writeHead(201, {
        'content-type': 'application/json',
        'set-cookie': ['a=1; Path=/', 'b=2; Path=/'],
      })
      res.end('{"ok":true}')
    })
  })
  const apiPort = await listen(api)
  const root = await mkdtemp(join(tmpdir(), 'tracker-serve-'))
  await writeFile(join(root, 'index.html'), '<!doctype html><p>tracker</p>')
  await mkdir(join(root, '_next', 'static'), { recursive: true })
  await writeFile(join(root, '_next', 'static', 'app.js'), 'console.log(1)')
  const server = await start(
    {
      port: 0,
      host: '127.0.0.1',
      api: 'http://127.0.0.1:' + apiPort,
      public: 'https://tracker.example',
    },
    root,
  )
  t.after(() => {
    server.close()
    api.close()
  })
  const base = 'http://127.0.0.1:' + server.address().port

  const page = await fetch(base + '/')
  assert.equal(page.status, 200)
  assert.match(await page.text(), /tracker/)
  assert.equal(page.headers.get('x-frame-options'), 'DENY')
  assert.match((await fetch(base + '/_next/static/app.js')).headers.get('cache-control'), /immutable/)
  assert.equal((await fetch(base + '/missing.js')).status, 404)
  assert.equal((await fetch(base + '/.env')).status, 400)
  assert.equal((await fetch(base + '/', { method: 'POST' })).status, 405)

  const forwarded = await fetch(base + '/api/v2/workspaces?limit=5', {
    method: 'POST',
    headers: {
      origin: 'https://tracker.example',
      'content-type': 'application/json',
      'x-forwarded-host': 'evil',
    },
    body: '{"name":"A"}',
  })
  assert.equal(forwarded.status, 201)
  assert.deepEqual(forwarded.headers.getSetCookie(), ['a=1; Path=/', 'b=2; Path=/'])
  assert.equal(forwarded.headers.get('cache-control'), 'private, no-store')
  const call = seen.at(-1)
  assert.equal(call.url, '/api/v2/workspaces?limit=5')
  assert.equal(call.body, '{"name":"A"}')
  assert.equal(call.headers['x-forwarded-host'], 'tracker.example')
  assert.equal(call.headers['x-forwarded-proto'], 'https')
  assert.equal(call.headers.origin, 'https://tracker.example')

  const before = seen.length
  assert.equal(
    (
      await fetch(base + '/api/v2/workspaces', {
        method: 'POST',
        headers: { origin: 'https://evil.example' },
      })
    ).status,
    403,
  )
  assert.equal((await fetch(base + '/api/v1/tools')).status, 404)
  assert.equal(seen.length, before)
  assert.equal((await fetch(base + '/healthz')).status, 200)
})

test('reports a missing API as unavailable', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'tracker-serve-'))
  await writeFile(join(root, 'index.html'), 'x')
  const server = await start(
    {
      port: 0,
      host: '127.0.0.1',
      api: 'http://127.0.0.1:9',
      public: 'http://x.test',
    },
    root,
  )
  t.after(() => server.close())
  const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/auth/get-session')
  assert.equal(response.status, 502)
})

test('accepts only plain origins', () => {
  assert.equal(origin('https://tracker.example/'), 'https://tracker.example')
  assert.throws(() => origin('https://user:pw@tracker.example'))
  assert.throws(() => origin('https://tracker.example/path'))
  assert.throws(() => config({ PORT: '70000' }))
  assert.equal(
    config({ API_ORIGIN: 'http://api:3001', WEB_ORIGIN: 'https://t.example' }).api,
    'http://api:3001',
  )
})
