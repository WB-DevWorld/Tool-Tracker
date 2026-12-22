import assert from 'node:assert/strict'
import test from 'node:test'
import { serverRestore } from '../lib/serverRestore.ts'

const base = { workspace: 'personal', description: '', category: 'C', department: '', collections: [], attachments: [], modified: 1 }
const tool = (id, over = {}) => ({ ...base, kind: 'tool', id, name: id, website: '', access: 'Free', status: 'Active', ...over })
const plan = (id, over = {}) => ({
  ...base,
  kind: 'subscription',
  id,
  name: id,
  status: 'Active',
  cost: 10,
  currency: 'GHS',
  cycle: 'Monthly',
  renewal: '2027-01-01',
  anchorDay: 1,
  plan: '',
  seats: 1,
  payments: [],
  ...over,
})
const state = (entries, templates = [], revision = 1) => ({
  revision,
  items: [],
  events: [],
  catalog: { entries, collections: [], templates, team: { current: 'me', members: [], branches: [], activity: [] } },
})

test('a server restore trashes what the backup lacks and keeps history that cannot be undone', () => {
  const paid = [{ id: 'p1', date: '2026-12-01', amount: 10, currency: 'GHS' }]
  const other = tool('team-tool', { workspace: 'team' })
  const current = state(
    [tool('gone'), plan('netflix', { payments: paid, renewal: '2027-02-01', name: 'Netflix now' }), other],
    [{ id: 'mine', workspace: 'personal', name: 'Mine', version: 2, fields: [] }],
  )
  const backup = state(
    [plan('netflix', { name: 'Netflix then' }), plan('back', { payments: paid })],
    [],
    2,
  )
  const { state: next, note } = serverRestore(current, backup, 'personal')
  assert.deepEqual(note, { trashed: 1, kept: 1, added: 1 })
  const byId = new Map(next.catalog.entries.map((x) => [x.id, x]))
  assert.ok(byId.get('gone').deleted)
  assert.equal(byId.get('netflix').name, 'Netflix then')
  assert.deepEqual([byId.get('netflix').payments, byId.get('netflix').renewal], [paid, '2027-02-01'])
  assert.deepEqual(byId.get('back').payments, [])
  assert.equal(byId.get('team-tool'), other)
  assert.equal(next.catalog.templates.find((t) => t.id === 'mine').archived, true)
  assert.equal(next.catalog.team, current.catalog.team)
  assert.equal(next.revision, 2)
})
