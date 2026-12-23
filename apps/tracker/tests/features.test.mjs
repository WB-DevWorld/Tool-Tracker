import assert from 'node:assert/strict'
import test from 'node:test'
import { features } from '../lib/features.ts'

test('demo builds keep every part of v0.3', () => {
  for (const name of [undefined, '', 'browser']) {
    const f = features(name)
    assert.equal(f.demo, true)
    assert.equal(f.files && f.connections && f.collections && f.teamWorkspace && f.backup, true)
    for (const view of ['subscriptions', 'records', 'team', 'files']) assert.equal(f.view(view), true)
    assert.equal(f.kind('record'), true)
  }
})

test('real-user builds show only parts that save to the server', () => {
  const f = features('server')
  assert.equal(f.demo, false)
  assert.equal(f.files || f.connections, false)
  assert.equal(f.teamWorkspace && f.backup && f.collections && f.sharing, true)
  for (const view of [
    'overview',
    'tools',
    'subscriptions',
    'records',
    'templates',
    'expenses',
    'renewals',
    'calendar',
    'insights',
    'favorites',
    'bin',
    'team',
    'explore',
    'collection',
  ])
    assert.equal(f.view(view), true)
  for (const view of ['files']) assert.equal(f.view(view), false, view)
  assert.equal(f.kind('tool'), true)
  assert.equal(f.kind('subscription'), true)
  assert.equal(f.kind('record'), true)
})
