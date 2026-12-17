import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { unzipSync } from 'fflate'
import {
  change,
  download,
  downloadVersion,
  importFiles,
  loadState,
  total,
  unique,
  visible,
} from '../lib/model.ts'
import { LIMIT, MAX_FILE, ROOT, current, folder } from '../lib/types.ts'

function version(body, label = 'version') {
  const blob = new Blob([body], { type: 'text/plain' })
  return { id: label, at: 1, type: blob.type, size: blob.size, blob }
}
function item(id, parent = ROOT, patch = {}) {
  return {
    id,
    name: id + '.txt',
    workspace: 'team',
    parent,
    modified: 1,
    versions: [version(id, id + '-1')],
    grants: [],
    ...patch,
  }
}
function dir(id, parent = ROOT, patch = {}) {
  return item(id, parent, { name: id, tint: 'blue', versions: [], ...patch })
}
function upload(path, body = 'contents') {
  const file = new File([body], path.split('/').at(-1), { type: 'text/plain' })
  Object.defineProperty(file, 'webkitRelativePath', { value: path })
  return file
}
const ids = (items) => items.map((x) => x.id)
const sharing = {
  grants: [{ email: 'reviewer@example.test', role: 'Viewer' }],
  link: { key: 'example', version: 'file-1', expires: 9, download: false },
}
const personal = dir('private', ROOT, { workspace: 'personal' })

test('all retained versions consume quota, even when their parent is in trash', () => {
  const rows = [
    dir('plans', ROOT, { deleted: 10 }),
    item('file', 'plans', { versions: [version('abc'), version('defg')] }),
  ]
  assert.equal(total(rows), 7)
  assert.deepEqual(visible(rows, false), [])
  assert.deepEqual(ids(visible(rows, true)), ['plans'])
})

test('name reservations ignore deleted, excluded and out-of-scope siblings', () => {
  const rows = [
    item('one', ROOT, { name: 'Café.txt' }),
    item('two', ROOT, { name: 'Café (2).txt' }),
    item('other', ROOT, { name: 'Café (3).txt', deleted: 1 }),
  ]
  assert.equal(unique(rows, 'team', ROOT, 'Cafe\u0301.txt'), 'Café (3).txt')
  assert.equal(unique(rows, 'team', ROOT, 'café.txt', 'one'), 'café.txt')
  assert.equal(unique(rows, 'personal', ROOT, 'café.txt'), 'café.txt')
  assert.equal(unique(rows, 'team', 'holder', 'café.txt'), 'café.txt')
  for (const name of ['  ', '.', '..', '..\\secret', 'x/y', 'disk:file', 'a\u0000b', 'a'.repeat(256)]) {
    assert.throws(() => unique(rows, 'team', ROOT, name))
  }
})

test('overlapping selections preserve subtrees and resolve move collisions', () => {
  const rows = [
    dir('photos'),
    item('file', 'photos'),
    dir('archive'),
    dir('existing', 'archive', { name: 'photos' }),
    personal,
  ]
  const result = change(rows, ['file', 'photos', 'file'], 'move', 'archive')
  assert.equal(result[0].name, 'photos (2)')
  assert.equal(result[0].parent, 'archive')
  assert.equal(result[1].parent, 'photos')
  assert.equal(result[4], personal)
  assert.equal(rows[0].name, 'photos')
  assert.equal(rows[0].parent, ROOT)
  assert.deepEqual(change(result, ['photos'], 'move', 'archive'), result)
})

test('cross-workspace, circular, missing, invalid and trashed targets are rejected atomically', () => {
  const rows = [dir('a'), dir('b', 'a'), item('file'), dir('trash', ROOT, { deleted: 1 }), personal]
  for (const op of ['move', 'copy']) {
    for (const target of ['a', 'b', 'file', 'missing', 'trash', 'private'])
      assert.throws(() => change(rows, ['a'], op, target))
    assert.throws(() => change(rows, ['a', 'private'], op))
  }
  assert.throws(() => change(rows, [], 'trash'))
  assert.throws(() => change(rows, ['file', 'missing'], 'trash'))
  assert.throws(() => change(rows, ['file'], 'delete'))
  assert.throws(() => change(rows, ['file'], 'restore'))
  assert.throws(() => change(rows, ['trash'], 'trash'))
  assert.throws(() => visible([dir('p', 'q'), dir('q', 'p')], false))
  assert.equal(rows[0].parent, ROOT)
})

test('deep copies have new IDs and independent metadata, skip trash, and inherit no shares or comments', () => {
  const rows = [
    dir('books', ROOT, sharing),
    dir('drafts', 'books'),
    item('file', 'drafts', {
      ...sharing,
      favorite: true,
      comments: [{ message: 'A note', at: 1 }],
      tags: ['plan'],
      versions: [version('today', 'v2'), version('yesterday', 'v1')],
    }),
    item('bin', 'books', { deleted: 1 }),
    personal,
  ]
  const result = change(rows, ['books', 'file'], 'copy')
  const copies = result.slice(rows.length)
  assert.equal(copies.length, 3)
  assert.equal(copies[0].name, 'books (2)')
  assert.equal(copies[1].parent, copies[0].id)
  assert.equal(copies[2].parent, copies[1].id)
  assert.equal(new Set(ids(result)).size, result.length)
  for (const x of copies) {
    assert.deepEqual(x.grants, [])
    assert.equal(x.link, undefined)
    assert.equal(x.comments, undefined)
    assert.equal(x.favorite, undefined)
  }
  assert.equal(copies[2].versions.length, 2)
  assert.notEqual(copies[2].versions[0].id, 'v2')
  assert.notEqual(copies[2].tags, rows[2].tags)
  assert.equal(current(copies[2]).blob, current(rows[2]).blob)
  assert.equal(rows[2].link.key, 'example')
})

test('trash revokes subtree access and restore keeps previously deleted children hidden', () => {
  const rows = [
    dir('box', ROOT, sharing),
    dir('inside', 'box'),
    item('file', 'inside', sharing),
    item('old', 'box', { deleted: 1 }),
    personal,
  ]
  const trashed = change(rows, ['box', 'file'], 'trash')
  assert.deepEqual(ids(visible(trashed, true)), ['box'])
  assert.deepEqual(ids(visible(trashed, false)), ['private'])
  assert.equal(trashed[2].link, undefined)
  assert.deepEqual(trashed[2].grants, [])
  assert.equal(rows[2].link.key, 'example')
  const restored = change([...trashed, dir('new', ROOT, { name: 'box' })], ['box'], 'restore')
  assert.equal(restored[0].name, 'box (2)')
  assert.equal(restored[2].link, undefined)
  assert.deepEqual(ids(visible(restored, true)), ['old'])
  assert.deepEqual(change(trashed, ['box'], 'delete'), [personal])
})

test('orphaned items in trash recover at root', () => {
  const rows = [item('archive', 'gone', { deleted: 1 }), item('existing', ROOT, { name: 'archive.txt' })]
  const [restored] = change(rows, ['archive'], 'restore')
  assert.equal(restored.parent, ROOT)
  assert.equal(restored.name, 'archive (2).txt')
})

test('an orphaned folder in trash masks previously deleted children until restored', () => {
  const rows = [dir('box', 'missing', { deleted: 2 }), item('earlier', 'box', { deleted: 1 })]
  assert.deepEqual(ids(visible(rows, true)), ['box'])
  assert.deepEqual(ids(visible(change(rows, ['box'], 'restore'), true)), ['earlier'])
})

test('read-only folders protect their nested contents', () => {
  const rows = [
    dir('shared', ROOT, { owner: 'A colleague' }),
    dir('nested', 'shared'),
    item('inner', 'nested'),
    item('mine'),
  ]
  assert.throws(() => change(rows, ['inner'], 'trash'), /read-only/)
  assert.throws(() => change(rows, ['mine'], 'move', 'nested'), /writable/)
  assert.throws(() => importFiles(rows, 'team', 'nested', [upload('file')]), /writable/)
  assert.equal(change(rows, ['inner'], 'copy').at(-1).parent, ROOT)
})

test('shared objects allow personal copies without changing the source', () => {
  const rows = [
    item('shared', ROOT, { owner: 'A colleague' }),
    dir('other', ROOT, { owner: 'A colleague' }),
  ]
  assert.throws(() => change(rows, ['shared'], 'trash'), /read-only/)
  assert.throws(() => change(rows, ['shared'], 'copy', 'other'), /writable/)
  assert.throws(() => importFiles(rows, 'team', 'other', [upload('file')]), /writable/)
  const result = change(rows, ['shared'], 'copy')
  assert.equal(result.at(-1).owner, undefined)
  assert.equal(rows[0].owner, 'A colleague')
})

test('folder upload preserves nested paths and empty files without merging an existing folder', async () => {
  const rows = [dir('Reports'), personal]
  const out = importFiles(rows, 'team', ROOT, [
    upload('Reports/Plan/one.txt', 'one'),
    upload('Reports/Plan/one.txt', 'two'),
    upload('Reports/empty.txt', ''),
  ])
  assert.equal(rows.length, 2)
  assert.deepEqual(
    out.slice(2).map((x) => x.name),
    ['Reports (2)', 'Plan', 'one.txt', 'one (2).txt', 'empty.txt'],
  )
  assert.ok(folder(out[2]))
  assert.equal(out[3].parent, out[2].id)
  assert.equal(out[4].parent, out[3].id)
  assert.equal(out[5].parent, out[3].id)
  assert.equal(out[6].parent, out[2].id)
  assert.equal(await current(out[5]).blob.text(), 'two')
  assert.equal(current(out[6]).size, 0)
  assert.equal(total(out), 6)
})

test('unsafe paths, oversized files and quota overflow leave the original batch unchanged', () => {
  const rows = [item('full', ROOT, { versions: [{ size: LIMIT }] }), personal]
  const small = upload('okay.txt')
  const large = upload('large.txt')
  Object.defineProperty(large, 'size', { value: MAX_FILE + 1 })
  for (const path of ['../bad', 'x/../../bad', 'x//bad', '/bad', 'x\\bad', 'C:/bad']) {
    assert.throws(() => importFiles(rows, 'personal', ROOT, [small, upload(path)]))
  }
  assert.throws(() => importFiles(rows, 'team', ROOT, [small]), /128 MB/)
  assert.throws(() => change(rows, ['full'], 'copy'), /128 MB/)
  assert.throws(() => importFiles(rows, 'personal', ROOT, [small, large]), /32 MB/)
  assert.throws(() => importFiles(rows, 'team', 'private', [small]), /writable/)
  assert.equal(importFiles(rows, 'personal', ROOT, [small]).length, 3)
  assert.equal(rows.length, 2)
})

// Use real Blob, File and fflate bytes. Only replace the browser's download handoff.
function captureDownloads(t) {
  const files = []
  let data
  t.mock.method(URL, 'createObjectURL', (blob) => {
    data = blob
    return 'blob:example'
  })
  t.mock.method(globalThis, 'setTimeout', () => 0)
  globalThis.document = {
    createElement: () => ({
      click() {
        files.push({ name: this.download, data })
      },
      remove() {},
    }),
    body: { append() {} },
  }
  t.after(() => {
    delete globalThis.document
  })
  return files
}

test('a single file uses its current bytes and a historical download uses the chosen version', async (t) => {
  const files = captureDownloads(t)
  const rows = [item('log', ROOT, { versions: [version('new', 'v2'), version('old', 'v1')] })]
  await download(rows, ['log'])
  await downloadVersion(rows[0].versions[1], 'older.txt')
  assert.equal(files[0].name, 'log.txt')
  assert.equal(await files[0].data.text(), 'new')
  assert.equal(files[1].name, 'older.txt')
  assert.equal(await files[1].data.text(), 'old')
  await assert.rejects(download([item('bad', ROOT, { versions: [] })], ['bad']), /unavailable/)
  assert.equal(files.length, 2)
})

test('fixture downloads stay on this origin and reject redirects', async (t) => {
  const files = captureDownloads(t)
  globalThis.location = new URL('https://example.test/')
  t.after(() => {
    delete globalThis.location
  })
  const network = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.href, 'https://example.test/samples/demo.txt')
    assert.equal(options.redirect, 'error')
    assert.equal(options.credentials, 'same-origin')
    return new Response('Fixture data')
  })
  await assert.rejects(downloadVersion({ url: 'https://other.test/asset' }, 'blocked.txt'))
  await assert.rejects(downloadVersion({ url: 'blob:https://example.test/fake' }, 'blocked.txt'))
  await downloadVersion({ url: '/samples/demo.txt' }, 'demo.txt')
  assert.equal(network.mock.callCount(), 1)
  assert.equal(await files[0].data.text(), 'Fixture data')
})

test('ZIP export preserves empty folders, nested paths and bytes and excludes deleted items', async (t) => {
  const files = captureDownloads(t)
  const rows = [
    dir('docs'),
    dir('empty', 'docs'),
    dir('plans', 'docs'),
    item('abc', 'plans'),
    item('old', 'plans', { deleted: 1 }),
    personal,
  ]
  await download(rows, ['docs', 'abc'])
  assert.equal(files[0].name, 'docs.zip')
  const content = unzipSync(new Uint8Array(await files[0].data.arrayBuffer()))
  assert.deepEqual(Object.keys(content), ['docs/', 'docs/empty/', 'docs/plans/', 'docs/plans/abc.txt'])
  assert.equal(new TextDecoder().decode(content['docs/plans/abc.txt']), 'abc')
  await assert.rejects(download(rows, ['docs', 'private']), /workspace/)
  await assert.rejects(download(rows, ['old']), /unavailable/)
  await assert.rejects(download([dir('docs'), item('x', 'docs', { name: '../bad' })], ['docs']))
  assert.equal(files.length, 1)
})

test('multi-select ZIP disambiguates same-name sources and never exposes a partial archive', async (t) => {
  const files = captureDownloads(t)
  const rows = [dir('a'), dir('b'), item('x', 'a'), item('y', 'b', { name: 'x.txt' })]
  await download(rows, ['x', 'y'])
  const content = unzipSync(new Uint8Array(await files[0].data.arrayBuffer()))
  assert.deepEqual(Object.keys(content), ['x.txt', 'x (2).txt'])
  assert.equal(new TextDecoder().decode(content['x (2).txt']), 'y')
  await assert.rejects(download([...rows, item('missing', ROOT, { versions: [] })], ['x', 'missing']))
  assert.equal(files.length, 1)
})

test('unavailable site storage is reported rather than silently resetting the workspace', async () => {
  await assert.rejects(
    loadState(() => assert.fail('did not expect a seed')),
    /unavailable/,
  )
})

test('persistence seeds once, checks revisions, and leaves successful writes intact on stale save', async (t) => {
  // Node lacks IndexedDB. Swap only the idb transport, retaining application logic.
  const hook = registerHooks({
    resolve(specifier, context, next) {
      if (specifier !== 'idb') return next(specifier, context)
      return {
        shortCircuit: true,
        url: 'data:text/javascript,export const openDB = async () => globalThis.indexedDB',
      }
    },
  })
  t.after(() => {
    hook.deregister()
    delete globalThis.indexedDB
  })
  let persisted
  globalThis.indexedDB = {
    close() {},
    transaction(store, mode) {
      assert.equal(store, 'state')
      assert.equal(mode, 'readwrite')
      return {
        store: {
          get: async () => structuredClone(persisted),
          put: async (value) => {
            persisted = structuredClone(value)
          },
        },
        done: Promise.resolve(),
      }
    },
  }
  const db = await import('../lib/model.ts?test=transport')
  const seed = { revision: 0, items: [], events: [] }
  await db.loadState(() => seed)
  const saved = { revision: 1, items: [dir('new')], events: [] }
  await db.saveState(saved)
  await assert.rejects(db.saveState({ ...seed, revision: 1 }), /another tab/)
  await assert.rejects(db.saveState({ ...seed, revision: 3 }), /another tab/)
  assert.deepEqual(await db.loadState(() => assert.fail('A second seed is invalid')), saved)
})
