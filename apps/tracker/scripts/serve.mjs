// Production server for the tracker: serves the static export from out/ and
// forwards /api/auth and /api/v2 to one operator-configured API origin, so
// the browser talks to a single origin and session cookies stay first-party.
import { createHash, randomInt } from 'node:crypto'
import { createServer } from 'node:http'
import { isIP } from 'node:net'
import { createReadStream } from 'node:fs'
import { brotliCompressSync, createBrotliCompress, createGzip, gzipSync, constants as zlib } from 'node:zlib'
import { readFile, realpath, stat } from 'node:fs/promises'
import { extname, join, resolve, sep } from 'node:path'
import { Readable, pipeline } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { contentType, parseRange } from './preview.mjs'

const API_PATH = /^\/api\/(auth|v2)(\/|$)/
// Files take longer than other requests on a slow connection.
const FILES = /^\/api\/v2\/workspaces\/[^/]+\/attachments(\/|$)/
// A whole workspace in one answer. It is the one large answer the API gives,
// and a phone on a slow connection feels its size.
const SNAPSHOT = /^\/api\/v2\/workspaces\/[^/]+\/snapshot$/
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

// What a page may load and run: our own files, and the small scripts that the
// build wrote into it, known by their hash. A script that got into a page any
// other way does not run. React sets styles on elements, so those are allowed.
export function pagePolicy(html) {
  const hashes = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(
    ([, code]) => "'sha256-" + createHash('sha256').update(code).digest('base64') + "'",
  )
  return [
    "default-src 'self'",
    ['script-src', "'self'", ...new Set(hashes)].join(' '),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "media-src 'self' blob:",
    // The browser's own PDF viewer shows PDF attachments.
    "object-src 'self' blob:",
    "frame-src 'self' blob:",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ')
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
  const proxies = Number(env.TRUST_PROXY || 0)
  if (!Number.isInteger(proxies) || proxies < 0)
    throw new Error('TRUST_PROXY is the number of proxies in front, 0 or more.')
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Choose a valid PORT.')
  return {
    port,
    host: env.HOST || '0.0.0.0',
    api: origin(env.API_ORIGIN || 'http://127.0.0.1:3001'),
    public: origin(env.WEB_ORIGIN || 'http://127.0.0.1:' + port),
    proxies,
    // Search engines are asked to stay away unless the operator says "on".
    listed: env.SEARCH_ENGINES === 'on',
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

// The visitor's address, which the API uses to limit sign-in attempts per
// visitor. Behind proxies the connection comes from the nearest proxy, so
// read the address that the outermost trusted one (TRUST_PROXY hops away)
// recorded. Entries further left come from the visitor and prove nothing.
export function clientIp(req, proxies = 0) {
  const direct = req.socket.remoteAddress
  if (!proxies) return direct
  const chain = String(req.headers['x-forwarded-for'] || '')
    .split(',')
    .map((ip) => ip.trim())
    .filter(Boolean)
  const found = chain.at(-proxies)
  return found && isIP(found) ? found : direct
}

// How many requests one visitor may send in a minute. Saving a large import or
// a restored backup sends one request for each item. Signing in and the rest of
// /api/auth have the API's own limits, except for what every page asks.
export const LIMITS = { guest: 600, member: 6000 }
const LIMITED = /^\/api\/(v2(\/|$)|auth\/(get-session|accesslobby\/options)$)/
const MINUTE = 60_000
// Beyond this many visitors in a minute, the oldest are forgotten.
const REMEMBER = 50_000
// Only signed-in people get an answer here, so one proves the session.
const PRIVATE = /^\/api\/v2\/workspaces(\/|$)/
const SESSION = /(?:^|;\s*)((?:__Secure-)?better-auth\.session_token=[^;]+)/

// One address, or one household for IPv6, where each gets a whole /64.
export function household(ip = '') {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)
  if (mapped) return mapped[1]
  if (isIP(ip) !== 6) return ip
  const [head, tail] = ip.split('%')[0].split('::')
  const left = head ? head.split(':') : []
  const right = tail ? tail.split(':') : []
  const full =
    tail === undefined
      ? left
      : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right]
  return full
    .slice(0, 4)
    .map((part) => parseInt(part, 16).toString(16))
    .join(':')
}

function remember(map, key, value) {
  map.delete(key)
  if (map.size >= REMEMBER) map.delete(map.keys().next().value)
  map.set(key, value)
}

// Counts requests in this process. A whole office can share one address, so
// each signed-in person is counted alone, once the API has accepted their
// session. Until then a cookie proves nothing, and counts with the guests of
// its address.
export function limiter(limits = LIMITS, clock = Date.now) {
  const counts = new Map()
  const accepted = new Map()
  // Seconds to wait, or 0 when the request may go on.
  function take(key, most) {
    const now = clock()
    let seen = counts.get(key)
    if (!seen || now - seen.since >= MINUTE) remember(counts, key, (seen = { since: now, count: 0 }))
    return ++seen.count > most ? Math.ceil((seen.since + MINUTE - now) / 1000) : 0
  }
  return {
    check(req, path, ip) {
      const cookie = SESSION.exec(req.headers.cookie ?? '')?.[1]
      const session = cookie && createHash('sha256').update(cookie).digest('base64')
      const member = session && clock() - (accepted.get(session) ?? -Infinity) < 10 * MINUTE
      const wait = member
        ? take('member ' + session, limits.member)
        : // Monitoring keeps its own count, so visitors can't use it up.
          take((path === '/api/v2/health' ? 'health ' : 'guest ') + household(ip), limits.guest)
      return {
        wait,
        answered(status) {
          if (!session) return
          if (status === 401) accepted.delete(session)
          else if ((status < 300 || status === 304) && PRIVATE.test(path)) remember(accepted, session, clock())
        },
      }
    },
  }
}

// The API numbers and writes down its own failures (apps/api/src/errors/errors.ts).
// When it gave no answer, this server does the same in its own log: no address
// and nothing about the person.
const errorNumber = () =>
  String(randomInt(1e9))
    .padStart(9, '0')
    .replace(/(...)(...)/, '$1-$2-')

function unanswered(res, method, path, error) {
  const number = errorNumber()
  const area = API_PATH.exec(path)[0].replace(/\/$/, '')
  const kind = [error, error?.cause]
    .filter(Boolean)
    .map((e) => [e.name, e.code].filter((x) => typeof x === 'string').join(' '))
    .join(' < ')
  console.error(
    JSON.stringify({
      event: 'error',
      number,
      at: new Date(),
      status: 502,
      code: 'API_UNAVAILABLE',
      method,
      route: area,
      kind,
    }),
  )
  res.setHeader('X-Error-Number', number)
  send(res, 502, { error: 'API unavailable' })
}

function tooMany(res, wait) {
  res.writeHead(429, {
    'Content-Type': 'application/problem+json',
    'Cache-Control': 'private, no-store',
    'Retry-After': String(wait),
    ...SECURITY,
  })
  res.end(
    JSON.stringify({
      type: 'urn:tool-tracker:rate-limited',
      title: 'Too many requests. Try again shortly.',
      status: 429,
      code: 'RATE_LIMITED',
      requestId: errorNumber(),
      retryable: true,
    }),
  )
}

async function proxy(req, res, settings, path, limit) {
  const unsafe = !['GET', 'HEAD', 'OPTIONS'].includes(req.method)
  if (unsafe && req.headers.origin && req.headers.origin !== settings.public)
    return send(res, 403, { error: 'Untrusted origin' })
  const ip = clientIp(req, settings.proxies)
  const visitor = LIMITED.test(path) ? limit.check(req, path, ip) : undefined
  if (visitor?.wait) return tooMany(res, visitor.wait)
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
      signal: AbortSignal.timeout(FILES.test(path) ? 300_000 : 30_000),
    })
  } catch (error) {
    // Nobody is waiting for an answer when the person left first.
    if (res.destroyed) return
    return unanswered(res, req.method, path, error)
  }
  visitor?.answered(response.status)
  // The person left in the meantime. Let the API stop sending, too.
  if (res.destroyed) return void response.body?.cancel().catch(() => {})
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
  const kind =
    SNAPSHOT.test(path) && response.status === 200 ? encoding(req.headers['accept-encoding']) : undefined
  if (kind) {
    out['content-encoding'] = kind
    out.vary = [out.vary, 'Accept-Encoding'].filter(Boolean).join(', ')
  }
  res.writeHead(response.status, { ...out, ...SECURITY })
  if (req.method === 'HEAD' || !response.body) return res.end()
  const body = Readable.fromWeb(response.body)
  // The quick levels: this runs for every answer, unlike the build's files.
  const steps =
    kind === 'br'
      ? [createBrotliCompress({ params: { [zlib.BROTLI_PARAM_QUALITY]: 4 } })]
      : kind
        ? [createGzip()]
        : []
  pipeline([body, ...steps, res], () => {})
}

const COMPRESSIBLE = new Set([
  '.js',
  '.mjs',
  '.css',
  '.html',
  '.json',
  '.svg',
  '.txt',
  '.webmanifest',
  '.map',
])
const compressed = new Map()

// Picks brotli or gzip from Accept-Encoding, honoring q=0.
export function encoding(header = '') {
  const offered = new Map(
    String(header)
      .split(',')
      .map((part) => {
        const [name, ...params] = part.trim().toLowerCase().split(';')
        const q = params.map((x) => x.trim()).find((x) => x.startsWith('q='))
        return [name, q ? Number(q.slice(2)) : 1]
      }),
  )
  for (const name of ['br', 'gzip']) if ((offered.get(name) ?? offered.get('*') ?? 0) > 0) return name
  return undefined
}

// Build output never changes while the server runs, so each file is
// compressed once and kept in memory.
async function packed(found, info, kind) {
  const key = kind + ':' + found + ':' + info.mtimeMs
  if (!compressed.has(key)) {
    const raw = await readFile(found)
    compressed.set(
      key,
      kind === 'br'
        ? brotliCompressSync(raw, {
            params: { [zlib.BROTLI_PARAM_QUALITY]: 11, [zlib.BROTLI_PARAM_SIZE_HINT]: raw.length },
          })
        : gzipSync(raw, { level: 9 }),
    )
  }
  return compressed.get(key)
}

// Pages for visitors, by address, with the file each one is built into. A page
// whose wording isn't approved has no file. See docs/PUBLIC-PAGES.md.
const PAGES = { '/': '/index.html', '/security': '/security.html' }

const built = (root, path) =>
  stat(join(root, path)).then(
    (info) => info.isFile(),
    () => false,
  )

async function publicPages(root) {
  // The app's own page alone gives a search engine nothing to show.
  if (!(await built(root, PAGES['/security']))) return []
  return Object.keys(PAGES)
}

function plain(req, res, status, type, body, extra = {}) {
  res.writeHead(status, {
    'Content-Type': type + '; charset=utf-8',
    'Cache-Control': 'no-cache',
    ...extra,
    ...SECURITY,
  })
  res.end(req.method === 'HEAD' ? undefined : body)
}

async function forRobots(req, res, root, path, settings) {
  const pages = settings.listed ? await publicPages(root) : []
  if (path === '/sitemap.xml') {
    if (!pages.length) return plain(req, res, 404, 'text/plain', 'Not found')
    const urls = pages.map((page) => '  <url><loc>' + settings.public + page + '</loc></url>\n')
    return plain(
      req,
      res,
      200,
      'application/xml',
      '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        urls.join('') +
        '</urlset>\n',
    )
  }
  // Pages stay open to robots even when unlisted: one that may not read a
  // page never sees that the page asks not to be listed.
  return plain(
    req,
    res,
    200,
    'text/plain',
    'User-agent: *\nDisallow: /api/\n' +
      (pages.length ? '\nSitemap: ' + settings.public + '/sitemap.xml\n' : ''),
  )
}

const policies = new Map()

async function policy(found, info) {
  const key = found + ':' + info.mtimeMs
  if (!policies.has(key)) policies.set(key, pagePolicy(await readFile(found, 'utf8')))
  return policies.get(key)
}

async function file(req, res, root, path, settings) {
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(405, { Allow: 'GET, HEAD', ...SECURITY })
    return res.end()
  }
  if (path === '/robots.txt' || path === '/sitemap.xml') return forRobots(req, res, root, path, settings)
  // One address for each page.
  const page = Object.keys(PAGES).find((key) => key !== '/' && [key + '/', PAGES[key]].includes(path))
  if (page && (await built(root, PAGES[page])))
    return plain(req, res, 308, 'text/plain', '', { Location: page })
  const address = path === '/index.html' ? '/' : path
  if (Object.hasOwn(PAGES, address)) path = PAGES[address]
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
    if (extname(found).toLowerCase() === '.html') {
      headers['Content-Security-Policy'] = await policy(found, info)
      const listed = settings.listed && Object.hasOwn(PAGES, address) && (await publicPages(root)).length
      if (listed) headers.Link = '<' + settings.public + address + '>; rel="canonical"'
      else headers['X-Robots-Tag'] = 'noindex'
    }
    if (range === false) {
      res.writeHead(416, {
        ...headers,
        'Content-Range': 'bytes */' + info.size,
      })
      return res.end()
    }
    const compressible = COMPRESSIBLE.has(extname(found).toLowerCase()) && info.size > 1024
    if (compressible) headers.Vary = 'Accept-Encoding'
    const kind = compressible && !range ? encoding(req.headers['accept-encoding']) : undefined
    if (kind) {
      const body = await packed(found, info, kind)
      delete headers['Accept-Ranges']
      headers['Content-Encoding'] = kind
      headers['Content-Length'] = body.length
      res.writeHead(200, headers)
      return res.end(req.method === 'HEAD' ? undefined : body)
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
  const limit = limiter(settings.limits)
  const encrypted = settings.public.startsWith('https:')
  const answer = async (req, res) => {
    // Browsers then keep to HTTPS here for 30 days, whatever link is followed.
    if (encrypted) res.setHeader('Strict-Transport-Security', 'max-age=2592000')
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
    if (API_PATH.test(path)) return proxy(req, res, settings, path, limit)
    if (path.startsWith('/api/')) return send(res, 404, { error: 'Not found' })
    return file(req, res, root, path, settings)
  }
  // Whatever goes wrong with one request ends that request, not the server.
  const server = createServer((req, res) =>
    answer(req, res).catch((error) => {
      const kind = [error?.name, error?.code].filter((x) => typeof x === 'string').join(' ')
      console.error(JSON.stringify({ event: 'error', at: new Date(), code: 'REQUEST_FAILED', kind }))
      res.destroy()
    }),
  )
  // Longer than the proxy in front keeps an idle connection (90 seconds), so the proxy
  // never sends a request into one that we are just closing.
  server.keepAliveTimeout = 120_000
  await new Promise((done) => server.listen(settings.port, settings.host, done))
  return server
}

// As the first program in its container this gets no default for the stop signal:
// without this it would take new requests until Docker kills it, answers and all.
export function endOnStop(server) {
  process.once('SIGTERM', () => {
    // A connection that has just had its answer must not hold up the end.
    server.keepAliveTimeout = 1
    server.close(() => process.exit(0))
  })
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const settings = config()
  const server = await start(settings)
  endOnStop(server)
  console.log('Tool Tracker · listening on ' + settings.host + ':' + settings.port)
}
