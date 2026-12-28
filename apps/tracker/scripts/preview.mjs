// Serve only files from the built export on this machine. No backend or uploads.
import { createServer } from 'node:http'
import { createReadStream } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import { extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const contentType = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.pdf': 'application/pdf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
}

// Standalone so the same code can be included in the generated classic worker.
// Ignore unsupported units/multirange. Return false for an unsatisfiable range.
export function parseRange(header, length) {
  const found = /^bytes=(\d*)-(\d*)$/i.exec(header || '')
  if (!found || (!found[1] && !found[2])) return null
  const start = found[1] ? Number(found[1]) : Math.max(0, length - Number(found[2]))
  const end = found[1] && found[2] ? Math.min(length - 1, Number(found[2])) : length - 1
  return start > end ? false : { start, end }
}

async function serve() {
  const port = Number(process.env.PORT || 4173)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Choose a valid PORT.')
  const root = await realpath(fileURLToPath(new URL('../out/', import.meta.url)))
  await stat(join(root, 'index.html'))
  const server = createServer(async (req, res) => {
    const stop = (code) => {
      res.writeHead(code)
      res.end()
    }
    if (
      !['localhost', '127.0.0.1'].some(
        (host) => req.headers.host === host + ':' + port || (port === 80 && req.headers.host === host),
      )
    )
      return stop(403)
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.setHeader('Allow', 'GET, HEAD')
      return stop(405)
    }
    let path
    try {
      path = decodeURIComponent(req.url.split(/[?#]/)[0])
    } catch {
      return stop(400)
    }
    if (
      !path.startsWith('/') ||
      path.includes('\\') ||
      /[\x00-\x1f]/.test(path) ||
      path.split('/').some((part) => part.startsWith('.'))
    )
      return stop(400)
    if (path.endsWith('/')) path += 'index.html'
    else if (path === '/security') path += '.html'
    try {
      const file = await realpath(join(root, path))
      if (!file.startsWith(root + sep)) return stop(403)
      const info = await stat(file)
      if (!info.isFile()) return stop(404)
      const size = info.size
      const range =
        req.method === 'GET' && !req.headers['if-range'] ? parseRange(req.headers.range, size) : null
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Cache-Control', 'no-cache')
      res.setHeader('Accept-Ranges', 'bytes')
      if (range === false) {
        res.setHeader('Content-Range', 'bytes */' + size)
        return stop(416)
      }
      res.setHeader(
        'Content-Type',
        contentType[extname(file).toLowerCase()] || 'application/octet-stream',
      )
      if (range) res.setHeader('Content-Range', 'bytes ' + range.start + '-' + range.end + '/' + size)
      res.setHeader('Content-Length', range ? range.end - range.start + 1 : size)
      res.writeHead(range ? 206 : 200)
      if (req.method === 'HEAD') return res.end()
      const stream = createReadStream(file, range || {})
      res.on('close', () => stream.destroy())
      stream.on('error', () => res.destroy())
      stream.pipe(res)
    } catch {
      stop(404)
    }
  })
  server.listen(port, '127.0.0.1', () => console.log('Tool Tracker · http://127.0.0.1:' + port + '/'))
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await serve()
