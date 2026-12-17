import assert from 'node:assert/strict'
import test from 'node:test'
import { NotYetAvailable, serverStore, toolEntry, toolInput } from '../lib/serverStore.ts'
import { client, ApiError } from '../lib/api.ts'

const W = '11111111-1111-4111-8111-111111111111'
const seed = () => ({
  items: [],
  events: [],
  revision: 1,
  catalog: { entries: [], collections: [], templates: [] },
})

// A tiny in-memory stand-in for the v2 tools API.
function fakeApi() {
  const tools = new Map()
  const favorites = new Set()
  const calls = []
  let n = 0
  const call = async (path, init = {}) => {
    calls.push({ path, ...init })
    const method = init.method ?? 'GET'
    if (path === 'workspaces') return { body: { entries: [{ id: W, kind: 'personal' }] } }
    const url = new URL('http://x/' + path)
    const parts = url.pathname.split('/').filter(Boolean)
    if (parts[2] === 'tools' && method === 'GET') {
      const archived = url.searchParams.get('archived') === 'true'
      const fav = url.searchParams.get('favorite') === 'true'
      return {
        body: {
          entries: [...tools.values()].filter(
            (t) => !!t.archivedAt === archived && (!fav || favorites.has(t.id)),
          ),
        },
      }
    }
    if (parts[2] === 'tools' && method === 'POST') {
      const id = '00000000-0000-4000-8000-' + String(++n).padStart(12, '0')
      const now = new Date().toISOString()
      const row = {
        id,
        revision: 1,
        createdAt: now,
        updatedAt: now,
        archivedAt: null,
        departments: [],
        ...init.body,
      }
      tools.set(id, row)
      return { body: row, revision: 1 }
    }
    if (parts[2] === 'tools' && method === 'PUT') {
      const row = tools.get(parts[3])
      if (row.revision !== init.revision) throw new ApiError('stale', 412)
      const next = { ...row, departments: [], ...init.body, revision: row.revision + 1 }
      tools.set(row.id, next)
      return { body: next, revision: next.revision }
    }
    if (parts[2] === 'archive') {
      for (const t of init.body.targets) {
        const row = tools.get(t.id)
        if (row.revision !== t.revision) throw new ApiError('stale', 412)
        row.revision += 1
        row.archivedAt = init.body.action === 'archive' ? new Date().toISOString() : null
      }
      return { body: undefined }
    }
    if (parts[2] === 'tools' && method === 'DELETE') {
      const row = tools.get(parts[3])
      if (!row.archivedAt) throw new ApiError('live', 409)
      if (row.revision !== init.revision) throw new ApiError('stale', 412)
      tools.delete(row.id)
      return { body: undefined }
    }
    if (parts[2] === 'favorites') {
      if (init.body.favorite) favorites.add(init.body.target.id)
      else favorites.delete(init.body.target.id)
      return { body: undefined }
    }
    throw new Error('unexpected ' + method + ' ' + path)
  }
  return { call, calls, tools, favorites }
}

const tool = (over = {}) => ({
  kind: 'tool',
  id: crypto.randomUUID(),
  workspace: 'personal',
  name: 'Figma',
  description: '',
  category: 'Design',
  department: 'Studio',
  website: 'https://figma.com',
  access: 'Subscription',
  status: 'Active',
  collections: [],
  attachments: [],
  modified: 1,
  ...over,
})
const withEntries = (state, entries) => ({
  ...state,
  revision: state.revision + 1,
  catalog: { ...state.catalog, entries },
})

test('maps tools to and from the API without losing departments', () => {
  const input = toolInput(tool({ departments: ['Studio', 'Marketing', 'Studio'], website: ' ' }))
  assert.deepEqual(input, {
    name: 'Figma',
    description: '',
    category: 'Design',
    department: 'Studio',
    departments: ['Studio', 'Marketing'],
    website: null,
    access: 'Subscription',
    status: 'Active',
  })
  assert.equal('department' in toolInput(tool({ department: '' })), false)
  const entry = toolEntry(
    {
      id: 'a',
      revision: 2,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-02T00:00:00Z',
      archivedAt: '2026-01-03T00:00:00Z',
      name: 'A',
      description: '',
      category: 'C',
      departments: ['X', 'Y'],
      department: 'X',
      website: null,
      access: 'Free',
      status: 'Inactive',
    },
    'local-id',
    true,
  )
  assert.equal(entry.id, 'local-id')
  assert.equal(entry.website, '')
  assert.deepEqual(entry.departments, ['X', 'Y'])
  assert.equal(entry.favorite, true)
  assert.equal(entry.deleted, Date.parse('2026-01-03T00:00:00Z'))
})

test('creates, edits, stars, archives and restores tools on the server', async () => {
  const api = fakeApi()
  const store = serverStore(api.call)
  let state = await store.load(seed)
  assert.deepEqual(state.catalog.entries, [])

  const figma = tool()
  state = withEntries(state, [figma])
  await store.save(state)
  assert.equal(api.tools.size, 1)
  const created = api.calls.find((c) => c.method === 'POST')
  assert.equal(created.key, figma.id)

  const edited = { ...figma, name: 'Figma Pro', favorite: true }
  state = withEntries(state, [edited])
  await store.save(state)
  const row = [...api.tools.values()][0]
  assert.equal(row.name, 'Figma Pro')
  assert.equal(row.revision, 2)
  assert.ok(api.favorites.has(row.id))

  state = withEntries(state, [{ ...edited, deleted: 5 }])
  await store.save(state)
  assert.ok(row.archivedAt || api.tools.get(row.id).archivedAt)
  state = withEntries(state, [{ ...edited }])
  await store.save(state)
  assert.equal(api.tools.get(row.id).archivedAt, null)

  // Saving the same state again makes no calls.
  const before = api.calls.length
  state = withEntries(state, [{ ...edited }])
  await store.save(state)
  assert.equal(api.calls.length, before)

  // A fresh load (another device) sees the same tool, starred.
  const other = await serverStore(api.call).load(seed)
  assert.equal(other.catalog.entries.length, 1)
  assert.equal(other.catalog.entries[0].name, 'Figma Pro')
  assert.equal(other.catalog.entries[0].favorite, true)
})

test('refuses parts that are not on the server yet and stale tabs', async () => {
  const api = fakeApi()
  const store = serverStore(api.call)
  const state = await store.load(seed)
  await assert.rejects(store.save({ ...state, revision: state.revision + 2 }), /another tab/)
  await assert.rejects(
    store.save(withEntries(state, [{ ...tool(), kind: 'subscription' }])),
    (e) => e instanceof NotYetAvailable,
  )
  const kept = withEntries(state, [tool()])
  await store.save(kept)
  await assert.rejects(store.save(withEntries(kept, [])), /Move the tool to Trash/)
})

test('deletes a trashed tool for good at its current revision', async () => {
  const api = fakeApi()
  const store = serverStore(api.call)
  let state = await store.load(seed)
  const figma = tool()
  state = withEntries(state, [figma])
  await store.save(state)
  state = withEntries(state, [{ ...figma, deleted: 9 }])
  await store.save(state)
  state = withEntries(state, [])
  await store.save(state)
  const removed = api.calls.find((c) => c.method === 'DELETE')
  assert.equal(removed.revision, 2)
  assert.equal(api.tools.size, 0)
})

test('a load after saving keeps the ids the page already uses', async () => {
  const api = fakeApi()
  const store = serverStore(api.call)
  let state = await store.load(seed)
  const figma = tool()
  state = withEntries(state, [figma])
  await store.save(state)
  const again = await store.load(seed)
  assert.equal(again, state)
  assert.equal(again.catalog.entries[0].id, figma.id)
})

test('the API client sends revisions and keys and explains failures', async () => {
  const seen = []
  const call = client(async (url, init) => {
    seen.push({ url, init })
    return url.endsWith('/bad')
      ? new Response('{"code":"X"}', { status: 412 })
      : new Response('{"ok":1}', { status: 200, headers: { etag: '"4"' } })
  })
  const result = await call('workspaces/x/tools/1', { method: 'PUT', revision: 3, key: 'k', body: { a: 1 } })
  assert.deepEqual(result, { body: { ok: 1 }, revision: 4 })
  assert.equal(seen[0].url, '/api/v2/workspaces/x/tools/1')
  assert.equal(seen[0].init.headers['if-match'], '"3"')
  assert.equal(seen[0].init.headers['idempotency-key'], 'k')
  await assert.rejects(
    call('bad'),
    (e) => e instanceof ApiError && e.status === 412 && /changed this item/.test(e.message),
  )
})
