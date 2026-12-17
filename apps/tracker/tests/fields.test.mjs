import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'
import { calculate, computedValues, featuredFields, referenceIds, formulaError } from '../lib/fields.ts'

const hook = registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('/recordFields.css')) return { source: '', format: 'module', shortCircuit: true }
    if (!url.endsWith('/RecordFields.tsx')) return next(url, ctx)
    const { outputText } = ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      fileName: 'RecordFields.tsx',
      compilerOptions: {
        jsx: ts.JsxEmit.ReactJSX,
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
      },
    })
    return { source: outputText, format: 'module', shortCircuit: true }
  },
})
const { starterTemplates, validateRecord, RecordFields, RecordValues, TemplateDesigner } =
  await import('../components/RecordFields.tsx')
hook.deregister()
const templates = starterTemplates('team')
const [service, expense, log, domain, licence, asset, recurring] = templates
const base = { date: '2026-12-17', currency: 'GHS', basis: 'Percentage', rate: '20', base: '1200' }
const render = (c, p) => renderToStaticMarkup(createElement(c, p))
const scope = { workspace: 'team', templates, values: {}, onChange() {} }

test('each starter template is valid and reminder fields are unique', () => {
  for (const t of templates) {
    assert.equal(validateRecord(t, {}, false), '')
    assert.equal(t.fields.filter((f) => f.due).length, 1)
    assert.equal(
      t.featured.every((id) => t.fields.some((f) => f.id === id)),
      true,
    )
  }
  assert.equal(validateRecord(domain, { domain: 'example.org', expiry: '2027-01-01' }, true), '')
  assert.equal(validateRecord(asset, { asset: 'AC-04', purchase: '1720.50' }, true), '')
  assert.match(validateRecord(asset, { asset: 'AC-04', purchase: '500.001' }, true), /decimal/)
})
test('a percentage expense recalculates and switching basis discards hidden inputs', () => {
  assert.equal(validateRecord(expense, base, true), '')
  assert.equal(validateRecord(recurring, base, true), '')
  assert.equal(computedValues(expense, { ...base, calculated: '888' }).calculated, '240.00')
  assert.deepEqual(computedValues(expense, { ...base, calculated: '888', basis: 'Unknown' }), {
    date: base.date,
    currency: 'GHS',
    basis: 'Unknown',
  })
  assert.match(validateRecord(expense, { ...base, rate: '101' }, true), /percentage/)
  assert.match(validateRecord(expense, { ...base, base: '' }, true), /required/)
  const html = render(RecordFields, { ...scope, template: expense, values: base })
  assert.match(html, /240.00/)
  assert.doesNotMatch(html, /Lower amount|Upper amount/)
})
test('quantity and unit price use every row and signal missing prices separately from zero', () => {
  const parts = [
    { qty: '3', cost: '20.25' },
    { qty: '2', cost: '40' },
  ]
  const values = computedValues(service, { parts })
  assert.equal(values.total, '140.75')
  assert.equal(computedValues(service, { parts: [{ qty: '3', cost: '0' }] }).total, '0.00')
  assert.equal(computedValues(service, { parts: [...parts, { qty: '3' }] }).total, undefined)
  assert.equal(calculate({ mode: 'sum', group: 'parts', left: 'qty' }, { parts }), '5.00')
  assert.equal(calculate({ mode: 'multiply', left: 'qty', right: 'cost' }, parts[0]), '60.75')
  assert.equal(
    calculate({ mode: 'multiply', left: 'qty', right: 'cost' }, { qty: '9e200', cost: '9e200' }),
    '',
  )
  assert.match(
    formulaError(service.fields, {
      label: 'Parts',
      formula: { mode: 'sumProduct', group: 'parts', left: 'qty', right: 'part' },
    }),
    /source fields/,
  )
})
test('only user-selected visible values appear on summaries and protected IDs never render', () => {
  const row = {
    workspace: 'team',
    template: { ...service, featured: ['equipment', 'total'] },
    values: { asset: 'hidden', equipment: 'secret-id', parts: [{ qty: '2', cost: '45' }] },
  }
  const entries = [{ id: 'secret-id', workspace: 'personal', name: 'Out of scope' }]
  assert.deepEqual(featuredFields(row, entries), [
    { label: 'Linked equipment', value: 'Unavailable item' },
    { label: 'Parts total', value: 'GHS 90.00' },
  ])
  assert.doesNotMatch(render(RecordValues, { record: row, entries }), /Out of scope|secret-id/)
  const linked = { ...row, template: licence, values: { document: 'file-id', item: 'tool-id' } }
  assert.deepEqual(referenceIds(linked, 'file'), ['file-id'])
  assert.deepEqual(referenceIds(linked, 'link'), ['tool-id'])
  assert.deepEqual(
    referenceIds(
      {
        ...row,
        template: {
          fields: [{ id: 'parts', kind: 'group', children: [{ kind: 'file', id: 'proof' }] }],
        },
        values: { parts: [{ proof: 'first' }, { proof: 'second' }, { proof: 'first' }] },
      },
      'file',
    ),
    ['first', 'second'],
  )
})
test('conditional controls, archived templates and workspace choices respect record visibility', () => {
  assert.equal(computedValues(log, { followUp: false, due: '2026-12-18' }).due, undefined)
  assert.match(
    render(RecordFields, { ...scope, template: log, values: { followUp: true } }),
    /Follow-up due/,
  )
  assert.doesNotMatch(render(RecordFields, { ...scope, template: log }), /Follow-up due/)
  const entries = [
    { id: 'out', name: 'Other team', workspace: 'personal' },
    { id: 'in', name: 'Our team', workspace: 'team' },
  ]
  const files = [
    { id: 'x', name: 'old.pdf', workspace: 'team', deleted: 1 },
    { id: 'y', name: 'new.pdf', workspace: 'team' },
  ]
  const html = render(RecordFields, {
    ...scope,
    template: licence,
    entries,
    files,
    templates: templates.map((t) => (t === asset ? { ...t, archived: true } : t)),
  })
  assert.match(html, /Our team/)
  assert.match(html, /new.pdf/)
  assert.doesNotMatch(html, /Other team|old.pdf|Generator or asset/)
  const d = render(TemplateDesigner, { template: service, update() {} })
  assert.match(d, /Fields on cards and tables/)
  assert.match(d, /Total quantity × price/)
})
