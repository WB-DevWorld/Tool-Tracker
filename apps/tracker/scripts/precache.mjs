// Runs after next build. The generated worker contains only a static allowlist,
// MIME types and content digests. No dynamic requests enter Cache Storage.
import { createHash } from 'node:crypto'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { contentType, parseRange } from './preview.mjs'

const root = fileURLToPath(new URL('../out/', import.meta.url))
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
// The sample pictures and film (2.4 MB) belong to the demonstration. People
// with real accounts never see them, so their phones don't download them.
const samples = (process.env.NEXT_PUBLIC_TRACKER_STORE ?? '').trim().toLowerCase() !== 'server'
const files = {}
async function scan(directory = '') {
  const entries = await readdir(join(root, directory), { withFileTypes: true })
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
    const path = directory + '/' + entry.name
    if (
      entry.isDirectory() &&
      ((samples && path === '/samples') ||
        path === '/brands' ||
        path === '/_next' ||
        path === '/_next/static' ||
        path.startsWith('/_next/static/') ||
        path.startsWith('/samples/'))
    ) {
      await scan(path)
      continue
    }
    if (!entry.isFile()) continue
    const shell = [
      '/index.html',
      '/mark.svg',
      '/manifest.webmanifest',
      '/icon-192.png',
      '/icon-512.png',
      '/favicon.ico',
    ].includes(path)
    const type = contentType[extname(path).toLowerCase()]
    if (
      !(
        shell ||
        (path.startsWith('/brands/') && path.endsWith('.svg')) ||
        path.startsWith('/samples/') ||
        path.startsWith('/_next/static/')
      ) ||
      !type
    )
      continue
    const route = path === '/index.html' ? '/' : path.split('/').map(encodeURIComponent).join('/')
    files[route] = [sha256(await readFile(join(root, path))), type]
  }
}
await scan()

// Fail the build if essential URLs or framework-generated references are missing.
const base = 'https://review.invalid'
function checkPath(ref, from = '/') {
  const url = new URL(ref, base + from)
  if (url.protocol === 'data:') return
  assert.equal(url.origin, base, 'External dependency in shell: ' + ref)
  assert.ok(Object.hasOwn(files, url.pathname), 'Missing precache asset: ' + ref + ' from ' + from)
}
checkPath('/')
checkPath('/manifest.webmanifest')
const manifest = JSON.parse(await readFile(join(root, 'manifest.webmanifest'), 'utf8'))
assert.equal(manifest.start_url, '/')
for (const icon of manifest.icons) checkPath(icon.src)
const html = await readFile(join(root, 'index.html'), 'utf8')
for (const [, ref] of html.matchAll(
  /<(?:script|link|img|source|video|audio)\b[^>]*?\s(?:src|href|poster)=["']([^"']+)["']/gi,
))
  checkPath(ref)
for (const path of Object.keys(files).filter((p) => p.endsWith('.css'))) {
  const css = await readFile(join(root, decodeURIComponent(path)), 'utf8')
  for (const [, ref] of css.matchAll(/url\(\s*["']?([^"')\s]+)["']?\s*\)/g)) checkPath(ref, path)
}
for (const ext of ['js', 'css'])
  assert.ok(
    Object.keys(files).some((p) => p.startsWith('/_next/static/') && p.endsWith('.' + ext)),
    'Missing ' + ext + ' bundles',
  )
assert.equal(
  Object.keys(files).some((p) => p.startsWith('/samples/')),
  samples,
  'Sample assets belong to the demonstration, and only there',
)

// Do not force existing tabs onto a different set of chunks mid-session.
// The waiting worker activates after the last client of the old build closes.
function installWorker(files, version, shell) {
  const prefix = 'tool-tracker-shell-v1-'
  const name = prefix + version
  async function store(cache, path) {
    // A private gateway may require the browser's same-origin session. Reject
    // redirects, login pages, altered HTML and all other unexpected bytes.
    const response =
      path === '/'
        ? new Response(shell)
        : await fetch(path, {
            cache: 'no-store',
            mode: 'same-origin',
            credentials: 'same-origin',
            redirect: 'error',
          })
    if (response.status !== 200 || response.redirected || (path !== '/' && response.type !== 'basic'))
      throw Error('Unavailable static asset: ' + path)
    const bytes = await response.arrayBuffer()
    const hash = await crypto.subtle.digest('SHA-256', bytes)
    const hex = Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('')
    const [expected, type] = files[path]
    if (hex !== expected) throw Error('Asset integrity check failed: ' + path)
    // Strip response headers and use a new credential-free GET request key.
    await cache.put(
      new Request(path, { credentials: 'omit' }),
      new Response(bytes, {
        headers: {
          'Content-Type': type,
          'Content-Length': String(bytes.byteLength),
          'Accept-Ranges': 'bytes',
          'X-Content-Type-Options': 'nosniff',
        },
      }),
    )
  }
  async function populate() {
    const cache = await caches.open(name)
    const paths = Object.keys(files)
    async function next() {
      while (paths.length) await store(cache, paths.shift())
    }
    const results = await Promise.allSettled(Array.from({ length: 5 }, next))
    const failure = results.find((row) => row.status === 'rejected')
    if (failure) {
      await caches.delete(name)
      throw failure.reason
    }
  }
  self.addEventListener('install', (event) => event.waitUntil(populate()))
  self.addEventListener('activate', (event) =>
    event.waitUntil(
      (async () => {
        const old = (await caches.keys()).filter((key) => key.startsWith(prefix) && key !== name)
        await Promise.all(old.map((key) => caches.delete(key)))
        await self.clients.claim()
      })(),
    ),
  )

  async function serve(request, path) {
    if (path === '/') {
      // Never mask a real sign-in, permission error or redirect when online.
      try {
        return await fetch(request)
      } catch {
        /* network unavailable */
      }
    }
    const hit = await caches.match(path, { cacheName: name })
    if (!hit) return fetch(request)
    if (!request.headers.has('Range') || request.headers.has('If-Range')) return hit
    const bytes = await hit.arrayBuffer()
    const range = parseRange(request.headers.get('Range'), bytes.byteLength)
    const headers = new Headers(hit.headers)
    if (range === false)
      return new Response(null, {
        status: 416,
        headers: { 'Content-Range': 'bytes */' + bytes.byteLength },
      })
    if (!range) return new Response(bytes, { headers })
    const { start, end } = range
    headers.set('Content-Range', 'bytes ' + start + '-' + end + '/' + bytes.byteLength)
    headers.set('Content-Length', String(end - start + 1))
    return new Response(bytes.slice(start, end + 1), { status: 206, headers })
  }
  self.addEventListener('fetch', (event) => {
    const request = event.request
    if (request.method !== 'GET' || request.headers.has('Authorization')) return
    const url = new URL(request.url)
    if (url.origin !== self.location.origin || url.search || url.username || url.password) return
    const path = url.pathname === '/index.html' ? '/' : url.pathname
    if (!Object.hasOwn(files, path) || (path === '/' && request.mode !== 'navigate')) return
    event.respondWith(serve(request, path))
  })
}
const runtime = parseRange.toString() + '\n;(' + installWorker.toString() + ')'
const manifestText = JSON.stringify(files)
const version = sha256(runtime + manifestText).slice(0, 24)
const source =
  '// Tool Tracker public demo assets. Generated by scripts/precache.mjs\n' +
  runtime +
  '(' +
  manifestText +
  ',"' +
  version +
  '",' +
  JSON.stringify(html) +
  ');\n'
await writeFile(join(root, 'sw.js'), source)
console.log('Verified ' + Object.keys(files).length + ' offline assets · ' + version)
