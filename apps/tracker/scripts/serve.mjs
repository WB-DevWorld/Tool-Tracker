// Production server for the tracker: serves the static export from out/ and
// forwards /api/auth and /api/v2 to one operator-configured API origin, so
// the browser talks to a single origin and session cookies stay first-party.
import { createServer } from 'node:http'
import { createReadStream } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import { extname, join, resolve, sep } from 'node:path'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { contentType, parseRange } from './preview.mjs'

const API_PATH = /^\/api\/(auth|v2)(\/|$)/
const HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
  'forwarded',
  'content-length',
  'accept-encoding',
])
const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
}

export function origin(value) {
  const url = new URL(value)
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw new Error('Expected an HTTP(S) origin without credentials or a path')
  return url.origin
}

export function config(env = process.env) {
  const port = Number(env.PORT || 3000)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Choose a valid PORT.')
  return {
    port,
    host: env.HOST || '0.0.0.0',
    api: origin(env.API_ORIGIN || 'http://127.0.0.1:3001'),
    public: origin(env.WEB_ORIGIN || 'http://127.0.0.1:' + port),
  }
}

function send(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    ...SECURITY,
  })
  res.end(JSON.stringify(body))
}

async function proxy(req, res, settings, path) {
  const unsafe = !['GET', 'HEAD', 'OPTIONS'].includes(req.method)
  if (unsafe && req.headers.origin && req.headers.origin !== settings.public)
    return send(res, 403, { error: 'Untrusted origin' })
  const connection = String(req.headers.connection || '')
    .split(',')
    .map((name) => name.trim().toLowerCase())
  const headers = new Headers()
  for (const [name, value] of Object.entries(req.headers)) {
    if (HOP.has(name) || connection.includes(name) || name.startsWith('x-forwarded-')) continue
    headers.set(name, Array.isArray(value) ? value.join(', ') : String(value))
  }
  const external = new URL(settings.public)
  headers.set('x-forwarded-host', external.host)
  headers.set('x-forwarded-proto', external.protocol.slice(0, -1))
  const ip = req.socket.remoteAddress
  if (ip) headers.set('x-forwarded-for', ip)
  headers.set('accept-encoding', 'identity')
  const target = new URL(settings.api)
  const query = req.url.indexOf('?')
  target.pathname = path
  target.search = query < 0 ? '' : req.url.slice(query)
  let response
  try {
    response = await fetch(target, {
      method: req.method,
      headers,
      body: ['GET', 'HEAD'].includes(req.method) ? undefined : Readable.toWeb(req),
      duplex: 'half',
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(30_000),
    })
  } catch {
    return send(res, 502, { error: 'API unavailable' })
  }
  const out = {}
  response.headers.forEach((value, name) => {
    if (!HOP.has(name) && name !== 'set-cookie' && name !== 'content-encoding') out[name] = value
  })
  const cookies = response.headers.getSetCookie()
  if (cookies.length) out['set-cookie'] = cookies
  if (out.location) {
    const moved = new URL(out.location, target)
    if (moved.origin === settings.api)
      out.location = settings.public + moved.pathname + moved.search + moved.hash
  }
  out['cache-control'] = 'private, no-store'
  res.writeHead(response.status, { ...out, ...SECURITY })
  if (req.method === 'HEAD' || !response.body) return res.end()
  Readable.fromWeb(response.body)
    .on('error', () => res.destroy())
    .pipe(res)
}

async function file(req, res, root, path) {
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(405, { Allow: 'GET, HEAD', ...SECURITY })
    return res.end()
  }
  if (path.endsWith('/')) path += 'index.html'
  try {
    const found = await realpath(join(root, path))
    if (!found.startsWith(root + sep)) throw new Error('outside')
    const info = await stat(found)
    if (!info.isFile()) throw new Error('not a file')
    const range =
      req.method === 'GET' && !req.headers['if-range'] ? parseRange(req.headers.range, info.size) : null
    const headers = {
      ...SECURITY,
      'Accept-Ranges': 'bytes',
      // Hashed build assets never change; everything else is revalidated.
      'Cache-Control': path.startsWith('/_next/static/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      'Content-Type': contentType[extname(found).toLowerCase()] || 'application/octet-stream',
    }
    if (range === false) {
      res.writeHead(416, {
        ...headers,
        'Content-Range': 'bytes */' + info.size,
      })
      return res.end()
    }
    if (range) headers['Content-Range'] = 'bytes ' + range.start + '-' + range.end + '/' + info.size
    headers['Content-Length'] = range ? range.end - range.start + 1 : info.size
    res.writeHead(range ? 206 : 200, headers)
    if (req.method === 'HEAD') return res.end()
    const stream = createReadStream(found, range || {})
    res.on('close', () => stream.destroy())
    stream.on('error', () => res.destroy())
    stream.pipe(res)
  } catch {
    res.writeHead(404, SECURITY)
    res.end()
  }
}

export async function start(settings = config(), root) {
  root = await realpath(root ?? fileURLToPath(new URL('../out/', import.meta.url)))
  await stat(join(root, 'index.html'))
  const server = createServer(async (req, res) => {
    let path
    try {
      path = decodeURIComponent(req.url.split(/[?#]/)[0])
    } catch {
      return send(res, 400, { error: 'Bad request' })
    }
    if (
      !path.startsWith('/') ||
      path.includes('\\') ||
      /[\x00-\x1f]/.test(path) ||
      path.split('/').some((part) => part.startsWith('.'))
    )
      return send(res, 400, { error: 'Bad request' })
    if (path === '/healthz') return send(res, 200, { status: 'ok' })
    if (API_PATH.test(path)) return proxy(req, res, settings, path)
    if (path.startsWith('/api/')) return send(res, 404, { error: 'Not found' })
    return file(req, res, root, path)
  })
  await new Promise((done) => server.listen(settings.port, settings.host, done))
  return server
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const settings = config()
  await start(settings)
  console.log('Tool Tracker · listening on ' + settings.host + ':' + settings.port)
}
