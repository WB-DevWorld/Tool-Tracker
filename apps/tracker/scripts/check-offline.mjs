// Unit-level simulation against real build bytes. No browser, cookies or live fetch.
import { gzipSync } from 'node:zlib'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
const origin = 'https://tracker.example'
const files = new Map(),
  handlers = {}
const store = {
  put: async (req, res) => files.set(new URL(req.url).pathname, res),
}
const caches = {
  open: async () => store,
  match: async (path) => files.get(path)?.clone(),
  keys: async () => [],
  delete: async () => true,
}
let online = true
class MockRequest extends Request {
  constructor(path, options) {
    super(new URL(path, origin), options)
  }
}
const env = {
  self: {
    location: { origin },
    clients: { claim() {} },
    addEventListener: (type, f) => (handlers[type] = f),
  },
  URL,
  Request: MockRequest,
  Response,
  Headers,
  caches,
  crypto,
  fetch: async (path) => {
    if (!online) throw Error('Offline')
    const r = new Response(readFileSync('out' + decodeURIComponent(path)))
    Object.defineProperty(r, 'type', { value: 'basic' })
    return r
  },
}
vm.runInNewContext(readFileSync('out/sw.js', 'utf8'), env)
async function life(f) {
  let run
  f({ waitUntil: (p) => (run = p) })
  await run
}
await life(handlers.install)
await life(handlers.activate)
online = false
function ask(path, mode = 'navigate', headers = {}) {
  let run
  handlers.fetch({
    request: { url: new URL(path, origin).href, method: 'GET', headers: new Headers(headers), mode },
    respondWith: (p) => (run = p),
  })
  return run
}
assert.equal(await (await ask('/')).text(), readFileSync('out/index.html', 'utf8'))
const clip = await ask('/icon-512.png', 'no-cors', { Range: 'bytes=10-41' })
assert.equal(clip.status, 206)
assert.deepEqual(
  Buffer.from(await clip.arrayBuffer()),
  readFileSync('out/icon-512.png').subarray(10, 42),
)
assert.equal(ask('/api/v2/workspaces'), undefined)
assert.equal(ask('/?credential=example'), undefined)
assert.equal(ask('https://other.example/'), undefined)
assert.equal(ask('/', 'navigate', { Authorization: 'example' }), undefined)

// What a phone downloads before the first page works, against the budget in
// docs/quality/README.md. A part that this page doesn't need goes through
// components/later.tsx.
const page = readFileSync('out/index.html', 'utf8')
const first = [
  ...page.matchAll(/<script\b(?![^>]*noModule)[^>]*\ssrc="([^"]+)"/gi),
  ...page.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"/gi),
].map(([, path]) => path)
assert.ok(first.length > 5)
const size = [...new Set(first), '/index.html'].reduce(
  (sum, path) => sum + gzipSync(readFileSync('out' + path)).length,
  0,
)
assert.ok(size <= 290_000, 'The first page needs ' + size + ' bytes, more than 290000')
console.log('First page: ' + Math.round(size / 1000) + ' KB compressed.')
console.log(
  'Offline model passed with ' +
    files.size +
    ' static resources, exact shell, file range and request exclusions.',
)
