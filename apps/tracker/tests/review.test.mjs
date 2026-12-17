import test from 'node:test'
import assert from 'node:assert/strict'
import { recordText, sampleCatalog } from '../lib/catalog.ts'
import { readFileSync } from 'node:fs'
import { parseRange } from '../scripts/preview.mjs'

test('a workspace search includes the earliest item beyond the catalog snapshot limit', () => {
  const rows = Array.from({ length: 250 }, (_, i) => ({
    id: i,
    name: 'Test ' + i,
    kind: 'tool',
    description: i === 0 ? 'Early purchase' : '',
    access: 'Licensed',
    status: 'Active',
    modified: i,
  })).reverse()
  assert.deepEqual(
    rows.filter((x) => recordText(x).includes('early purchase')).map((x) => x.id),
    [0],
  )
  assert.equal(
    new Set(rows.filter((x) => recordText(x).includes('licensed')).map((x) => x.id)).size,
    250,
  )
})
test('bounded and suffix ranges cover offline video seeking, without accepting bad requests', () => {
  assert.deepEqual(parseRange('bytes=3-10', 8), { start: 3, end: 7 })
  assert.deepEqual(parseRange('bytes=-3', 8), { start: 5, end: 7 })
  assert.equal(parseRange('bytes=8-', 8), false)
  assert.equal(parseRange('bytes=1-2,5-6', 8), null)
})
test('tool and plan fixtures do not share mutable membership lists or tool-only fields', () => {
  const templates = ['team', 'personal'].flatMap((workspace) =>
    Array.from({ length: 3 }, (_, i) => ({ name: workspace + i, workspace })),
  )
  const { entries } = sampleCatalog(templates)
  for (const s of entries.filter((x) => x.kind === 'subscription')) {
    const t = entries.find((x) => x.id === s.toolId)
    assert.notStrictEqual(s.collections, t.collections)
    assert.equal('website' in s, false)
    assert.equal('access' in s, false)
  }
})
test('sample attachment sizes match distributable files', () => {
  const manifest = JSON.parse(readFileSync('lib/assets.json', 'utf8'))
  for (const [file, n] of Object.entries(manifest))
    assert.equal(readFileSync('public/samples/' + file).length, n)
})
