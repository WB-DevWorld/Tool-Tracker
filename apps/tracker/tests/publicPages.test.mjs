import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { viewTitle } from '../lib/publicPages.ts'
import { config, start } from '../scripts/serve.mjs'
import { faults, readWording } from '../scripts/wording.mjs'

const sample = fileURLToPath(new URL('./public-pages.sample.json', import.meta.url))
const site = 'https://tracker.example'

// The tracker's server over a folder with the given files.
async function serve(t, files, listed) {
  const root = await mkdtemp(join(tmpdir(), 'tracker-pages-'))
  for (const name of files) await writeFile(join(root, name), '<!doctype html><p>' + name + '</p>')
  const server = await start({ port: 0, host: '127.0.0.1', api: 'http://127.0.0.1:1', public: site, listed }, root)
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port
  return (path, options) => fetch(base + path, { redirect: 'manual', ...options })
}

test('search engines are invited only by the exact setting', () => {
  assert.equal(config({}).listed, false)
  assert.equal(config({ SEARCH_ENGINES: 'true' }).listed, false)
  assert.equal(config({ SEARCH_ENGINES: 'on' }).listed, true)
})

test('nothing is listed until the pages exist and the operator says so', async (t) => {
  for (const [files, listed] of [
    [['index.html'], false],
    [['index.html'], true],
    [['index.html', 'security.html'], false],
  ]) {
    const get = await serve(t, files, listed)
    const home = await get('/')
    assert.equal(home.status, 200)
    assert.equal(home.headers.get('x-robots-tag'), 'noindex')
    assert.equal(home.headers.get('link'), null)
    assert.equal((await get('/sitemap.xml')).status, 404)
    const robots = await (await get('/robots.txt')).text()
    assert.doesNotMatch(robots, /Sitemap/)
    // A robot must be able to read a page to see that it asks not to be listed.
    assert.doesNotMatch(robots, /Disallow: \/$/m)
    assert.equal((await get('/security')).status, files.length === 2 ? 200 : 404)
  }
})

test('listed pages have one address each, in the sitemap', async (t) => {
  const get = await serve(t, ['index.html', 'security.html', '404.html'], true)
  assert.match(await (await get('/robots.txt')).text(), /^Sitemap: https:\/\/tracker\.example\/sitemap\.xml$/m)
  const map = await get('/sitemap.xml')
  assert.match(map.headers.get('content-type'), /xml/)
  assert.deepEqual(
    [...(await map.text()).matchAll(/<loc>([^<]+)</g)].map((m) => m[1]),
    [site + '/', site + '/security'],
  )
  for (const path of ['/', '/security']) {
    const page = await get(path)
    assert.equal(page.status, 200)
    assert.equal(page.headers.get('link'), '<' + site + path + '>; rel="canonical"')
    assert.equal(page.headers.get('x-robots-tag'), null)
    assert.equal(page.headers.get('x-frame-options'), 'DENY')
  }
  assert.match(await (await get('/security')).text(), /security\.html/)
  for (const path of ['/security/', '/security.html']) {
    const moved = await get(path)
    assert.equal(moved.status, 308)
    assert.equal(moved.headers.get('location'), '/security')
  }
  assert.equal((await get('/404.html')).headers.get('x-robots-tag'), 'noindex')
  assert.equal((await get('/sitemap.xml', { method: 'POST' })).status, 405)
  assert.equal(await (await get('/robots.txt', { method: 'HEAD' })).text(), '')
})

test('no wording means no public pages, and a faulty file stops the build', async () => {
  const good = JSON.parse(await readFile(sample, 'utf8'))
  assert.deepEqual(faults(good), [])
  assert.equal(await readWording(sample), JSON.stringify(good))
  assert.deepEqual(faults({ ...good, prices: {} }), ['prices'])
  assert.deepEqual(faults({ ...good, home: { ...good.home, title: 'x'.repeat(61), jobs: [] } }), [
    'home.title',
    'home.jobs',
  ])
  // The wording the owner approved must always fit.
  assert.ok(await readWording())
  const folder = await mkdtemp(join(tmpdir(), 'tracker-wording-'))
  await writeFile(join(folder, 'bad.json'), '{}')
  await assert.rejects(readWording(join(folder, 'bad.json')), /home\.title/)
  await assert.rejects(readWording(join(folder, 'none.json')), /ENOENT/)
})

test('each view names itself in the tab, never what people typed', () => {
  assert.equal(viewTitle('subscriptions'), 'Subscriptions · Tool Tracker')
  assert.equal(viewTitle('favorites'), 'Starred · Tool Tracker')
  assert.equal(viewTitle('welcome', undefined), 'Tool Tracker')
  assert.equal(viewTitle('welcome', 'A home title'), 'A home title')
  assert.equal(viewTitle('Rent for Ama'), 'Tool Tracker')
  assert.equal(viewTitle('constructor'), 'Tool Tracker')
})
