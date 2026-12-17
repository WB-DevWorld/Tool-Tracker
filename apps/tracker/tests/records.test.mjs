import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'
import { sampleCatalog } from '../lib/catalog.ts'

// Node strips types in .ts but does not parse JSX. Load the production component
// in memory so the validator and rendered controls are exercised together.
const hook = registerHooks({
  load(url, context, next) {
    if (url.endsWith('/recordFields.css')) return { shortCircuit: true, format: 'module', source: '' }
    if (!url.endsWith('/RecordFields.tsx')) return next(url, context)
    const { outputText } = ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      fileName: 'RecordFields.tsx',
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.ReactJSX,
      },
    })
    return { shortCircuit: true, format: 'module', source: outputText }
  },
})
const { starterTemplates, RecordFields, RecordValues, validateRecord } =
  await import('../components/RecordFields.tsx')
hook.deregister()

const templates = [...starterTemplates('team'), ...starterTemplates('personal')]
const [service, expense, log] = templates
const basic = { asset: 'AC-04', date: '2026-12-16' }
const quote = { date: '2026-12-12', currency: 'GHS' }
const show = (template, values = {}) =>
  renderToStaticMarkup(
    createElement(RecordFields, {
      templates,
      template,
      values,
      workspace: 'team',
      onChange() {},
    }),
  )

test('all seeded records match their own workspace and satisfy their saved template', () => {
  const { entries } = sampleCatalog(templates)
  const records = entries.filter((x) => x.kind === 'record')
  assert.ok(records.length >= 3)
  for (const record of records) {
    assert.equal(record.workspace, record.template.workspace)
    assert.equal(validateRecord(record.template, record.values, true), '')
  }
  assert.equal(new Set(templates.map((t) => t.id)).size, templates.length)
  assert.notEqual(templates[0].fields, templates[3].fields)
})

test('drafts may be incomplete, but required values and invalid dates are checked', () => {
  assert.match(validateRecord(undefined, {}, false), /template/)
  assert.equal(validateRecord(service, {}, false), '')
  assert.match(validateRecord(service, {}, true), /Equipment ID/)
  assert.match(validateRecord(service, { ...basic, date: '2026-02-29' }, false), /date/)
  assert.equal(validateRecord(service, { ...basic, date: '2028-02-29' }, true), '')
  assert.match(validateRecord(log, { date: basic.date, notes: '   ' }, true), /Notes/)
})

test('optional groups allow no rows and enforce required values within each added row', () => {
  assert.equal(validateRecord(service, basic, true), '')
  const parts = [{ part: 'Filter', qty: '2', cost: '10.5' }]
  assert.equal(validateRecord(service, { ...basic, parts }, true), '')
  assert.match(
    validateRecord(service, { ...basic, parts: [...parts, { qty: '1' }] }, true),
    /Row 2.*Part/,
  )
  assert.match(
    validateRecord(service, { ...basic, parts: [{ part: 'Tube', qty: '0' }] }, true),
    /positive/,
  )
  assert.match(
    validateRecord(service, { ...basic, parts: [{ part: 'Tube', qty: '1e999' }] }, true),
    /number/,
  )
  assert.match(validateRecord(service, { ...basic, parts: 'not rows' }, false), /rows/)
})

test('expense uncertainty is distinct from a known zero and both range endpoints are checked', () => {
  assert.equal(validateRecord(expense, { ...quote, basis: 'Unknown' }, true), '')
  assert.equal(validateRecord(expense, { ...quote, basis: 'Exact', amount: '0' }, true), '')
  assert.match(validateRecord(expense, { ...quote, basis: 'Estimate' }, true), /Amount/)
  assert.match(validateRecord(expense, { ...quote, basis: 'Unspecified' }, true), /option/)
  assert.match(validateRecord(expense, { ...quote, basis: 'Range', amount: '10' }, true), /Upper amount/)
  assert.match(
    validateRecord(expense, { ...quote, basis: 'Range', amount: '10', upper: '8' }, true),
    /upper amount/,
  )
  assert.equal(
    validateRecord(expense, { ...quote, basis: 'Range', amount: '10', upper: '12' }, true),
    '',
  )
  assert.doesNotMatch(show(expense, { basis: 'Unknown' }), /Upper amount|type="number"/)
  assert.match(show(expense, { basis: 'Range' }), /Lower amount.*Upper amount/)
})

test('invalid field definitions cannot be saved, even as drafts', () => {
  const check = (fields) => validateRecord({ ...log, fields }, {}, false)
  const f = { id: 'a', label: 'Item', kind: 'text' }
  const group = { ...f, kind: 'group' }
  assert.match(check([]), /field/)
  assert.match(check([{ ...f, label: '  ' }]), /name/)
  assert.match(check([f, { ...f, id: 'b', label: ' item ' }]), /different/)
  assert.match(check([{ ...f, kind: 'choice', options: ['Blue', 'blue'] }]), /distinct/)
  assert.match(check([group]), /column/)
  assert.match(check([{ ...group, children: [group] }]), /another group/)
})

test('required groups and checkbox acknowledgements are enforced only for complete records', () => {
  const template = {
    ...log,
    fields: [
      {
        id: 'lines',
        label: 'Items',
        kind: 'group',
        required: true,
        children: [{ id: 'done', label: 'Verified', kind: 'checkbox', required: true }],
      },
    ],
  }
  assert.match(validateRecord(template, {}, true), /row/)
  assert.equal(validateRecord(template, { lines: [{}] }, false), '')
  assert.match(validateRecord(template, { lines: [{ done: false }] }, true), /Verified/)
  assert.equal(validateRecord(template, { lines: [{ done: true }] }, true), '')
})

test('the editor isolates workspace choices and emits no nested form or submit button', () => {
  const html = show(service, {
    ...basic,
    parts: [
      { part: 'Filter', qty: '1' },
      { part: 'Valve', qty: '3' },
    ],
  })
  assert.match(html, /team-service/)
  assert.doesNotMatch(html, /personal-service|<form/)
  for (const [button] of html.matchAll(/<button[^>]*>/g)) assert.match(button, /type="button"/)
  for (const term of [
    'Edit template',
    'New template',
    'Add row',
    'Remove row 1',
    'Move row 2 up',
    'Filter',
    'Valve',
  ])
    assert.ok(html.includes(term))
})

test('details are rendered from the saved snapshot and escape user input', () => {
  const record = {
    template: service,
    values: { ...basic, tested: true, parts: [{ _rowId: 'hidden-row-id', part: '<Filter>', qty: '1' }] },
  }
  const html = renderToStaticMarkup(createElement(RecordValues, { record }))
  assert.match(html, /Equipment tested.*Yes/)
  assert.match(html, /&lt;Filter&gt;/)
  assert.doesNotMatch(html, /hidden-row-id|<Filter>|<input|<button/)
})
