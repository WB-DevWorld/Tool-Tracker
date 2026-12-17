import { test } from 'node:test'
import assert from 'node:assert/strict'
import { captureSubmission, reviewTimeline, revisionLines } from '../lib/revisions.ts'
import { reviewRecord, teamSeed, switchMember } from '../lib/team.ts'

function sample() {
  const record = {
    id: 'visit',
    workspace: 'team',
    kind: 'record',
    name: 'Annual service',
    category: 'Equipment',
    department: 'Operations',
    description: 'Check the fuel line',
    status: 'Complete',
    modified: 2,
    attachments: ['proof'],
    pins: { proof: 'v1' },
    collections: [],
    template: {
      id: 'service',
      workspace: 'team',
      version: 1,
      name: 'Service form',
      fields: [
        {
          id: 'parts',
          label: 'Parts',
          kind: 'group',
          children: [
            { id: 'part', label: 'Name', kind: 'text' },
            { id: 'count', label: 'Quantity', kind: 'number' },
            { id: 'cost', label: 'Cost', kind: 'money', unit: 'GHS' },
          ],
        },
        {
          id: 'total',
          label: 'Total',
          kind: 'calculation',
          unit: 'GHS',
          formula: { mode: 'sumProduct', group: 'parts', left: 'count', right: 'cost' },
        },
        { id: 'linked', label: 'Asset', kind: 'link' },
        { id: 'report', label: 'Report', kind: 'file' },
        {
          id: 'private',
          label: 'Optional',
          kind: 'text',
          showWhen: { source: 'enabled', equals: 'true' },
        },
      ],
    },
    values: {
      parts: [{ part: 'Plug', count: '2', cost: '15' }],
      linked: 'nonexistent',
      report: 'proof',
      private: 'Hidden text',
    },
    schedule: { date: '2027-02-01', repeat: 'Monthly', source: 'manual', lead: 7 },
    occurrences: [{ date: '2026-12-17', label: 'Visit', note: 'Original', due: '2026-12-17' }],
  }
  return switchMember({ team: teamSeed(), entries: [record], collections: [], templates: [] }, 'ama')
}
const file = {
  id: 'proof',
  workspace: 'team',
  name: 'Fuel receipt.txt',
  versions: [{ id: 'v2' }, { id: 'v1' }],
}
const row = (c) => c.entries[0]
function returned() {
  let c = reviewRecord(sample(), 'visit', 'Submit', 'Service completed')
  c = reviewRecord(switchMember(c, 'alex'), 'visit', 'Return', 'Check quantities')
  return switchMember(c, 'ama')
}
test('submission captures the final assignment and independent form, grouped values, recurring dates and pins', () => {
  const c = returned()
  const r = row(c),
    s = r.reviews[0].snapshot
  assert.equal(s.assignee, 'Ama Mensah')
  assert.equal(s.branch, 'Osu')
  r.values.parts[0].count = '4'
  r.template.fields[0].children[1].label = 'New name'
  r.description = 'Changed'
  r.schedule.date = '2027-03-01'
  r.pins.proof = 'v2'
  r.occurrences[0].note = 'Later'
  assert.equal(s.values.parts[0].count, '2')
  assert.equal(s.template.fields[0].children[1].label, 'Quantity')
  assert.equal(s.pins.proof, 'v1')
  assert.equal(s.description, 'Check the fuel line')
  assert.equal(s.schedule.date, '2027-02-01')
  assert.equal(s.occurrences[0].note, 'Original')
  assert.equal('reviews' in s, false)
  const draft = reviewTimeline(r).versions
  assert.deepEqual(
    draft.map((v) => v.title),
    ['Version 1', 'Current edit'],
  )
  assert.equal(draft[0].decisions[0].note, 'Check quantities')
  const approved = reviewRecord(
    switchMember(reviewRecord(c, 'visit', 'Submit', 'Corrected'), 'alex'),
    'visit',
    'Approve',
    'Checked',
  )
  const versions = reviewTimeline(row(approved)).versions
  assert.equal(versions[1].title, 'Version 2')
  assert.equal(versions[1].decisions[0].state, 'Approved')
  assert.ok(versions.every((v) => !('reviews' in v.snapshot)))
  assert.deepEqual(
    row(approved).reviews.map((e) => !!e.snapshot),
    [true, false, true, false],
  )
})
test('revision comparison identifies grouped cells, new lines, removed fields and pinned evidence changes', () => {
  const c = returned(),
    r = row(c)
  r.values.parts[0].count = '3'
  r.values.parts.push({ part: 'Washer', count: '1', cost: '5' })
  r.template.fields = r.template.fields.filter((f) => f.id !== 'linked')
  r.pins.proof = 'v2'
  const [a, b] = reviewTimeline(r).versions
  const diff = revisionLines(a.snapshot, b.snapshot, [], [file])
  const cell = (label) => diff.find((line) => (line.right || line.left).label === label)
  assert.equal(cell('Parts · 1 · Quantity').change, 'Changed')
  assert.equal(cell('Parts · 2 · Name').change, 'Added')
  assert.equal(cell('Asset').change, 'Removed')
  assert.equal(cell('Total').left.value, 'GHS 30.00')
  assert.equal(cell('Total').right.value, 'GHS 50.00')
  assert.equal(cell('Report').left.evidence.version, 'v1')
  assert.equal(cell('Attachment 1').right.evidence.version, 'v2')
  assert.equal(cell('Optional'), undefined)
  assert.equal(cell('Notes').change, '')
})
test('historical evidence cannot fall forward to the current version or use private workspace files or links', () => {
  const snapshot = captureSubmission(row(sample()))
  for (const f of [
    { ...file, workspace: 'personal' },
    { ...file, deleted: 1 },
    { ...file, versions: [{ id: 'v2' }] },
  ]) {
    const lines = revisionLines(
      undefined,
      snapshot,
      [{ id: 'nonexistent', workspace: 'personal', name: 'Hidden' }],
      [f],
    )
    const report = lines.find((x) => x.right.label === 'Report').right
    assert.equal(report.evidence, undefined)
    assert.equal(report.value, 'Original version unavailable')
    assert.equal(lines.find((x) => x.right.label === 'Asset').right.value, 'Unavailable item')
    assert.equal(
      lines.some((x) => x.change),
      false,
    )
  }
})
test('an out-of-branch version, review notes, and a mismatched snapshot stay hidden, legacy events remain readable', () => {
  const r = row(returned())
  r.branch = 'Kumasi'
  assert.equal(reviewTimeline(r, 'Kumasi').visible.length, 0)
  assert.equal(reviewTimeline(r, 'Kumasi').versions.length, 0)
  assert.equal(reviewTimeline(r).versions.length, 2)
  r.reviews[0].snapshot.id = 'other'
  assert.equal(reviewTimeline(r).versions.length, 0)
  delete r.reviews[0].snapshot
  assert.equal(reviewTimeline(r).visible.length, 2)
  assert.equal(reviewTimeline(r).versions.length, 0)
})

test('review comparisons retain the submitted schedule without copying a later operational balance or ledger', () => {
  const r = row(sample())
  r.progress = { ...r.schedule, date: '2028-01-01' }
  r.expenseLedger = { payments: [{ note: 'Private receipt note' }] }
  const submitted = captureSubmission(r)
  assert.equal('progress' in submitted, false)
  assert.equal('expenseLedger' in submitted, false)
  assert.equal(submitted.schedule.date, '2027-02-01')
  assert.ok(!JSON.stringify(submitted).includes('Private receipt note'))
})
test('inline comparison shows both submissions, review notes and the older receipt number', async () => {
  const { registerHooks } = await import('node:module')
  const { readFileSync } = await import('node:fs')
  const { default: ts } = await import('typescript')
  const { createElement } = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const hooks = registerHooks({
    resolve(specifier, ctx, next) {
      if (specifier === '../lib/revisions') return next(specifier + '.ts', ctx)
      return next(specifier, ctx)
    },
    load(url, ctx, next) {
      if (!url.endsWith('/Revisions.tsx')) return next(url, ctx)
      const source = ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
        fileName: 'Revisions.tsx',
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.ESNext,
          jsx: ts.JsxEmit.ReactJSX,
        },
      }).outputText
      return { source, format: 'module', shortCircuit: true }
    },
  })
  try {
    const { Revisions } = await import('../components/Revisions.tsx')
    const c = returned()
    row(c).pins.proof = 'v2'
    row(c).values.parts[0].count = '3'
    const newer = reviewRecord(c, 'visit', 'Submit', 'Quantity corrected')
    const html = renderToStaticMarkup(
      createElement(Revisions, {
        versions: reviewTimeline(row(newer)).versions,
        entries: [],
        files: [file],
        showFile() {},
      }),
    )
    for (const label of [
      'Compare versions',
      'Version 1',
      'Version 2',
      'Check quantities',
      'Quantity corrected',
      'Fuel receipt.txt · v1',
      'Fuel receipt.txt · v2',
      'Changes only',
      'Parts · 1 · Quantity',
    ])
      assert.ok(html.includes(label), label)
    assert.doesNotMatch(html, /Hidden text|nonexistent/)
  } finally {
    hooks.deregister()
  }
})
