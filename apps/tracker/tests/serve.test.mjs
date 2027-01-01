import test from 'node:test'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { Agent, createServer, request } from 'node:http'
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { clientIp, config, household, limiter, origin, pagePolicy, start } from '../scripts/serve.mjs'

// Open connections would keep the test process alive for two minutes.
function stop(server) {
  server.close()
  server.closeAllConnections()
}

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
    stop(server)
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
  t.after(() => stop(server))
  const written = t.mock.method(console, 'error', () => {})
  const response = await fetch(
    'http://127.0.0.1:' + server.address().port + '/api/auth/reset/Ab3dE?email=ama@example.com',
  )
  assert.equal(response.status, 502)
  // The number the person can quote is in this server's log, and no address.
  const number = response.headers.get('x-error-number')
  assert.match(number, /^\d{3}-\d{3}-\d{3}$/)
  const [line] = written.mock.calls[0].arguments
  assert.partialDeepStrictEqual(JSON.parse(line), { event: 'error', number, status: 502, route: '/api/auth' })
  assert.match(JSON.parse(line).kind, /^TypeError/)
  assert.doesNotMatch(line, /Ab3dE|ama/)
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

test('compresses larger text assets for clients that accept it', async (t) => {
  const { request } = await import('node:http')
  const { brotliDecompressSync, gunzipSync } = await import('node:zlib')
  const { encoding } = await import('../scripts/serve.mjs')
  assert.equal(encoding('gzip, deflate, br'), 'br')
  assert.equal(encoding('br;q=0, gzip'), 'gzip')
  assert.equal(encoding('identity'), undefined)
  assert.equal(encoding('*'), 'br')

  const root = await mkdtemp(join(tmpdir(), 'tracker-zip-'))
  const script = 'export const items = ' + JSON.stringify(Array.from({ length: 400 }, (_, i) => 'item ' + i))
  await writeFile(join(root, 'index.html'), '<!doctype html><p>tracker</p>')
  await mkdir(join(root, '_next', 'static'), { recursive: true })
  await writeFile(join(root, '_next', 'static', 'big.js'), script)
  const server = await start(
    { port: 0, host: '127.0.0.1', api: 'http://127.0.0.1:9', public: 'https://t.example' },
    root,
  )
  t.after(() => stop(server))
  // node's fetch decompresses on its own, so read the raw bytes.
  const raw = (path, headers) =>
    new Promise((done, failed) =>
      request({ host: '127.0.0.1', port: server.address().port, path, headers }, (res) => {
        const parts = []
        res.on('data', (c) => parts.push(c))
        res.on('end', () => done({ headers: res.headers, body: Buffer.concat(parts) }))
      })
        .on('error', failed)
        .end(),
    )
  const br = await raw('/_next/static/big.js', { 'accept-encoding': 'gzip, br' })
  assert.equal(br.headers['content-encoding'], 'br')
  assert.equal(br.headers.vary, 'Accept-Encoding')
  assert.ok(br.body.length < script.length / 3)
  assert.equal(brotliDecompressSync(br.body).toString(), script)
  const gz = await raw('/_next/static/big.js', { 'accept-encoding': 'gzip' })
  assert.equal(gunzipSync(gz.body).toString(), script)
  const plain = await raw('/_next/static/big.js', {})
  assert.equal(plain.headers['content-encoding'], undefined)
  assert.equal(plain.body.toString(), script)
  // Range requests still get the plain bytes.
  const part = await raw('/_next/static/big.js', { 'accept-encoding': 'br', range: 'bytes=0-9' })
  assert.equal(part.headers['content-encoding'], undefined)
  assert.equal(part.body.toString(), script.slice(0, 10))
})

test('limits sign-in per visitor: takes the address the trusted proxy recorded', () => {
  const req = (forwarded) => ({
    socket: { remoteAddress: '10.0.0.2' },
    headers: forwarded === undefined ? {} : { 'x-forwarded-for': forwarded },
  })
  // No proxy in front: the header comes from the visitor and is ignored.
  assert.equal(clientIp(req('203.0.113.7')), '10.0.0.2')
  assert.equal(clientIp(req('203.0.113.7'), 1), '203.0.113.7')
  // An address the visitor made up stays on the left and is not used.
  assert.equal(clientIp(req('1.2.3.4, 203.0.113.7'), 1), '203.0.113.7')
  assert.equal(clientIp(req('1.2.3.4, 203.0.113.7, 172.16.0.9'), 2), '203.0.113.7')
  // Missing, short or malformed chains fall back to the connection.
  assert.equal(clientIp(req(), 1), '10.0.0.2')
  assert.equal(clientIp(req('203.0.113.7'), 2), '10.0.0.2')
  assert.equal(clientIp(req('nonsense'), 1), '10.0.0.2')
  assert.equal(config({}).proxies, 0)
  assert.equal(config({ TRUST_PROXY: '1' }).proxies, 1)
  assert.throws(() => config({ TRUST_PROXY: 'yes' }), /TRUST_PROXY/)
})

test('passes files through unchanged, both ways', async (t) => {
  const data = Buffer.alloc(3 * 1024 * 1024, 'file')
  const api = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    assert.equal(req.headers['content-type'], 'application/octet-stream')
    res.writeHead(200, {
      'content-type': 'application/octet-stream',
      'content-disposition': 'attachment; filename="a.pdf"',
      'content-security-policy': "sandbox; default-src 'none'",
    })
    res.end(Buffer.concat(chunks))
  })
  const root = await mkdtemp(join(tmpdir(), 'tracker-files-'))
  await writeFile(join(root, 'index.html'), 'x')
  const server = await start(
    {
      port: 0,
      host: '127.0.0.1',
      api: 'http://127.0.0.1:' + (await listen(api)),
      public: 'https://tracker.example',
    },
    root,
  )
  t.after(() => {
    stop(server)
    api.close()
  })
  const reply = await fetch(
    'http://127.0.0.1:' + server.address().port + '/api/v2/workspaces/w/attachments',
    {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: data,
    },
  )
  assert.equal(reply.headers.get('content-disposition'), 'attachment; filename="a.pdf"')
  assert.match(reply.headers.get('content-security-policy'), /sandbox/)
  assert.ok(Buffer.from(await reply.arrayBuffer()).equals(data))
})

test('counts each signed-in person alone behind a shared address, and guests by address', () => {
  let now = 0
  const limit = limiter({ guest: 3, member: 5 }, () => now)
  const wait = (path, ip, session, status = 200) => {
    const cookie = session && 'theme=dark; __Secure-better-auth.session_token=' + session
    const visitor = limit.check({ headers: { cookie } }, path, ip)
    if (!visitor.wait) visitor.answered(status)
    return visitor.wait
  }
  const list = '/api/v2/workspaces'
  const link = '/api/v2/shared-collections/x'
  const office = '203.0.113.7'
  // Two colleagues at one address: each has the whole allowance.
  for (const who of ['ama', 'kofi']) for (let i = 0; i < 6; i++) assert.equal(wait(list, office, who), 0, who)
  assert.equal(wait(list, office, 'ama'), 60)
  // Someone at that address uses up the guests' count.
  assert.equal(wait(link, office), 0)
  assert.equal(wait(link, office), 60)
  // Neither the guests of another address nor monitoring notice.
  assert.equal(wait(link, '203.0.113.8'), 0)
  assert.equal(wait('/api/v2/health', office), 0)
  // The count starts again after a minute, and says how long that is.
  now = 45_500
  assert.equal(wait(link, office), 15)
  now = 60_000
  assert.equal(wait(link, office), 0)
  assert.equal(wait(list, office, 'ama'), 0)
})

test('made-up sessions count with the guests of their address', () => {
  const limit = limiter({ guest: 3, member: 100 }, () => 0)
  const ask = (path, session, status) => {
    const visitor = limit.check(
      { headers: { cookie: 'better-auth.session_token=' + session } },
      path,
      '203.0.113.7',
    )
    if (!visitor.wait) visitor.answered(status)
    return visitor.wait > 0
  }
  assert.equal(ask('/api/v2/workspaces', 'real', 200), false)
  // An open page answers anybody, so it proves nothing.
  assert.equal(ask('/api/v2/shared-collections/x', 'fake', 200), false)
  assert.equal(ask('/api/v2/workspaces', 'fake', 401), false)
  assert.equal(ask('/api/v2/workspaces', 'another', 401), true)
  assert.equal(ask('/api/v2/workspaces', 'real', 200), false)
  // A session that ended counts as a guest again.
  assert.equal(ask('/api/v2/workspaces', 'real', 401), false)
  assert.equal(ask('/api/v2/workspaces', 'real', 200), true)
})

test('takes one IPv6 household as one visitor', () => {
  assert.equal(household('2001:db8:1:2:aaaa::1'), household('2001:0db8:1:2::9'))
  assert.notEqual(household('2001:db8:1:2::1'), household('2001:db8:1:3::1'))
  assert.equal(household('::ffff:203.0.113.7'), '203.0.113.7')
  assert.equal(household('203.0.113.7'), '203.0.113.7')
})

test('tells two visitors behind one proxy apart, and leaves pages and sign-in alone', async (t) => {
  const api = createServer((req, res) => res.end('{}'))
  const root = await mkdtemp(join(tmpdir(), 'tracker-limit-'))
  await writeFile(join(root, 'index.html'), 'x')
  const server = await start(
    {
      port: 0,
      host: '127.0.0.1',
      api: 'http://127.0.0.1:' + (await listen(api)),
      public: 'https://tracker.example',
      proxies: 1,
      limits: { guest: 2, member: 2 },
    },
    root,
  )
  t.after(() => {
    stop(server)
    api.close()
  })
  const ask = (path, forwarded) =>
    fetch('http://127.0.0.1:' + server.address().port + path, {
      headers: { 'x-forwarded-for': forwarded },
    })
  const link = '/api/v2/shared-collections/x'
  // A made-up address on the left changes nothing.
  assert.equal((await ask(link, '203.0.113.7')).status, 200)
  assert.equal((await ask(link, '1.1.1.1, 203.0.113.7')).status, 200)
  const refused = await ask(link, '2.2.2.2, 203.0.113.7')
  assert.equal(refused.status, 429)
  assert.match(refused.headers.get('content-type'), /problem\+json/)
  assert.ok(Number(refused.headers.get('retry-after')) > 0)
  assert.equal((await refused.json()).code, 'RATE_LIMITED')
  assert.equal((await ask(link, '203.0.113.8')).status, 200)
  for (const path of ['/', '/healthz', '/api/v2/health', '/api/auth/callback', '/api/auth/get-session/x'])
    assert.equal((await ask(path, '203.0.113.7')).status, 200, path)
  // What every page asks as it opens is counted here, not by the API.
  for (const path of ['/api/auth/get-session', '/api/auth/accesslobby/options'])
    assert.equal((await ask(path, '203.0.113.7')).status, 429, path)
})

test('tells the browser to run only the scripts that the build wrote', async (t) => {
  const inline = 'self.__next_f.push([1,"a > b"])'
  const html =
    '<!doctype html><script src="/a.js" async></script><script id="x">' +
    inline +
    '</script><script></script>'
  const hash = (code) => "'sha256-" + createHash('sha256').update(code).digest('base64') + "'"
  const scripts = pagePolicy(html)
    .split('; ')
    .find((part) => part.startsWith('script-src'))
  assert.equal(scripts, ['script-src', "'self'", hash(inline), hash('')].join(' '))

  const api = createServer((req, res) => {
    res.writeHead(200, {
      'content-security-policy': "default-src 'none'; sandbox",
    })
    res.end('file')
  })
  const apiPort = await listen(api)
  const root = await mkdtemp(join(tmpdir(), 'tracker-serve-'))
  await writeFile(join(root, 'index.html'), html)
  await writeFile(join(root, 'app.js'), '1')
  const run = async (address) => {
    const server = await start(
      {
        port: 0,
        host: '127.0.0.1',
        api: 'http://127.0.0.1:' + apiPort,
        public: address,
      },
      root,
    )
    t.after(() => stop(server))
    return 'http://127.0.0.1:' + server.address().port
  }
  t.after(() => api.close())
  const base = await run('https://tracker.example')
  const page = await fetch(base + '/')
  assert.equal(page.headers.get('content-security-policy'), pagePolicy(html))
  assert.equal((await fetch(base + '/app.js')).headers.get('content-security-policy'), null)
  // The API sets its own, stricter, rule on the files that people attach.
  const file = await fetch(base + '/api/v2/workspaces/w/attachments/a/content')
  assert.equal(file.headers.get('content-security-policy'), "default-src 'none'; sandbox")

  // HTTPS only where the site itself is on HTTPS, on every kind of answer.
  for (const path of ['/', '/missing.js', '/healthz', '/api/v2/health'])
    assert.equal((await fetch(base + path)).headers.get('strict-transport-security'), 'max-age=2592000')
  const local = await run('http://127.0.0.1')
  assert.equal((await fetch(local + '/')).headers.get('strict-transport-security'), null)
})

test('compresses a whole workspace, and passes "nothing changed" on without a body', async (t) => {
  const { request } = await import('node:http')
  const { brotliDecompressSync, gunzipSync } = await import('node:zlib')
  const full = JSON.stringify({ tools: Array.from({ length: 500 }, (_, i) => ({ name: 'Tool ' + i })) })
  const api = createServer((req, res) => {
    if (req.headers['if-none-match'] === 'W/"a"') return res.writeHead(304, { etag: 'W/"a"' }).end()
    res.writeHead(200, { 'content-type': 'application/json', etag: 'W/"a"' }).end(full)
  })
  const root = await mkdtemp(join(tmpdir(), 'tracker-snapshot-'))
  await writeFile(join(root, 'index.html'), 'x')
  const server = await start(
    { port: 0, host: '127.0.0.1', api: 'http://127.0.0.1:' + (await listen(api)), public: 'https://t.example' },
    root,
  )
  t.after(() => {
    stop(server)
    api.close()
  })
  const get = (path, headers) =>
    new Promise((done, fail) =>
      request({ port: server.address().port, host: '127.0.0.1', path, headers }, (res) => {
        const parts = []
        res.on('data', (part) => parts.push(part)).on('end', () => done({ res, body: Buffer.concat(parts) }))
      })
        .on('error', fail)
        .end(),
    )
  const path = '/api/v2/workspaces/w/snapshot'
  for (const [kind, unpack] of [
    ['br', brotliDecompressSync],
    ['gzip', gunzipSync],
  ]) {
    const { res, body } = await get(path, { 'accept-encoding': kind })
    assert.equal(res.headers['content-encoding'], kind)
    assert.match(res.headers.vary, /Accept-Encoding/)
    assert.equal(res.headers.etag, 'W/"a"')
    assert.ok(body.length < full.length / 4)
    assert.equal(unpack(body).toString(), full)
  }
  const plain = await get(path, {})
  assert.equal(plain.res.headers['content-encoding'], undefined)
  assert.equal(plain.body.toString(), full)
  const other = await get('/api/v2/workspaces/w/tools', { 'accept-encoding': 'br' })
  assert.equal(other.res.headers['content-encoding'], undefined)
  const same = await get(path, { 'accept-encoding': 'br', 'if-none-match': 'W/"a"' })
  assert.equal(same.res.statusCode, 304)
  assert.equal(same.res.headers['content-encoding'], undefined)
  assert.equal(same.body.length, 0)
})

test('goes on serving when a visitor leaves before the API has answered', async (t) => {
  const visitor = new AbortController()
  const answered = Promise.withResolvers()
  const api = createServer(async (req, res) => {
    if (req.url === '/api/v2/slow') {
      visitor.abort()
      // Time for the page server to notice that the visitor is gone.
      await new Promise((done) => setTimeout(done, 100))
      return res.end('{"late":true}', () => setTimeout(answered.resolve, 100))
    }
    res.end('{"ok":true}')
  })
  const root = await mkdtemp(join(tmpdir(), 'tracker-serve-'))
  await writeFile(join(root, 'index.html'), '<!doctype html><p>tracker</p>')
  const server = await start(
    {
      port: 0,
      host: '127.0.0.1',
      api: 'http://127.0.0.1:' + (await listen(api)),
      public: 'https://tracker.example',
    },
    root,
  )
  t.after(() => {
    stop(server)
    api.closeAllConnections()
    api.close()
  })
  const base = 'http://127.0.0.1:' + server.address().port
  await assert.rejects(fetch(base + '/api/v2/slow', { signal: visitor.signal }), { name: 'AbortError' })
  await answered.promise
  assert.deepEqual(await (await fetch(base + '/api/v2/next')).json(), { ok: true })
})

test('keeps an idle connection open longer than the proxy in front does', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'tracker-serve-'))
  await writeFile(join(root, 'index.html'), '<!doctype html><p>tracker</p>')
  const server = await start(
    { port: 0, host: '127.0.0.1', api: 'http://127.0.0.1:9', public: 'https://tracker.example' },
    root,
  )
  t.after(() => stop(server))
  const agent = new Agent({ keepAlive: true })
  t.after(() => agent.destroy())
  const headers = await new Promise((done, fail) =>
    request({ port: server.address().port, host: '127.0.0.1', agent }, (res) => {
      res.resume()
      done(res.headers)
    })
      .on('error', fail)
      .end(),
  )
  assert.equal(headers['keep-alive'], 'timeout=120')
})

test('a stop signal lets a running answer finish, takes no new ones and ends', async (t) => {
  const asked = Promise.withResolvers()
  const api = createServer((req, res) => {
    asked.resolve()
    setTimeout(() => res.end('{"saved":true}'), 500)
  })
  const apiPort = await listen(api)
  t.after(() => stop(api))
  const root = await mkdtemp(join(tmpdir(), 'tracker-serve-'))
  await writeFile(join(root, 'index.html'), '<!doctype html><p>tracker</p>')
  const code = `
    const { endOnStop, start } = await import(${JSON.stringify(new URL('../scripts/serve.mjs', import.meta.url).href)})
    const server = await start(${JSON.stringify({
      port: 0,
      host: '127.0.0.1',
      api: 'http://127.0.0.1:' + apiPort,
      public: 'http://tracker.example',
    })}, ${JSON.stringify(root)})
    endOnStop(server)
    console.log(server.address().port)`
  const child = spawn(process.execPath, ['--input-type=module', '-e', code], {
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  t.after(() => child.kill('SIGKILL'))
  const ended = once(child, 'exit')
  const [port] = await once(child.stdout, 'data')
  const base = 'http://127.0.0.1:' + String(port).trim()
  const answer = fetch(base + '/api/v2/save')
  await asked.promise
  child.kill('SIGTERM')
  await new Promise((done) => setTimeout(done, 100))
  await assert.rejects(fetch(base + '/healthz', { headers: { connection: 'close' } }))
  assert.deepEqual(await (await answer).json(), { saved: true })
  assert.deepEqual(await ended, [0, null])
})
