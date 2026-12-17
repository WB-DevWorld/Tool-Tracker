import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'
import { contactHref, featuredFields } from '../lib/fields.ts'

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
const render = (component, props) => renderToStaticMarkup(createElement(component, props))
const formats = [
  ['textarea', 'Notes', 'First visit\nBring a <spare>'],
  ['email', 'Email', 'team+osu@example.org'],
  ['tel', 'Phone', '+233 (20) 000-0000 ext. 42'],
  ['url', 'Site', 'https://example.org/invoice?v=2&customer=1'],
  ['time', 'Arrival', '09:45'],
]
const controls = formats.map(([kind, label]) => ({ kind, label, id: kind, required: true }))
const fields = [...controls, { kind: 'group', id: 'visits', label: 'Rechecks', children: controls }]
const template = {
  name: 'Contact log',
  workspace: 'team',
  version: 1,
  id: 'follow',
  fields,
  featured: ['email', 'time'],
}
const contact = Object.fromEntries(formats.map(([kind, , value]) => [kind, value]))
const values = { ...contact, visits: [contact] }
const record = { workspace: 'team', values, template }
const entry = { ...record, templates: [template], onChange() {} }
test('all five new kinds can be chosen in the designer and captured both directly and in repeated rows', () => {
  const designer = render(TemplateDesigner, { template, update() {} })
  const editor = render(RecordFields, entry)
  for (const [kind] of formats) {
    assert.equal(designer.split('value="' + kind + '" selected=""').length, 3, kind)
    assert.equal(editor.split(kind === 'textarea' ? '<textarea' : 'type="' + kind + '"').length, 3, kind)
  }
  assert.equal(validateRecord(template, values, true), '')
  assert.equal(validateRecord(template, {}, false), '')
  assert.match(validateRecord(template, {}, true), /Notes is required/)
  assert.match(
    validateRecord(template, { ...values, visits: [{ ...contact, time: '' }] }, true),
    /Row 1.*Arrival/,
  )
  assert.deepEqual(featuredFields(record), [
    { label: 'Email', value: contact.email },
    { label: 'Arrival', value: '09:45' },
  ])
})
test('invalid contact formats and times point to the exact row and field', () => {
  for (const [kind, value] of [
    ['tel', '12'],
    ['tel', '01+23'],
    ['email', 'not-an-address'],
    ['email', 'ops@x..org'],
    ['url', 'data:text/html,missing'],
    ['time', '24:00'],
    ['time', '12:60'],
  ]) {
    const edited = { ...contact, [kind]: value }
    const label = controls.find((field) => field.kind === kind).label
    assert.match(validateRecord(template, edited, true), new RegExp(label))
    assert.match(
      validateRecord(template, { ...contact, visits: [contact, edited] }, false),
      new RegExp('Rechecks.*Row 2.*' + label),
    )
  }
  assert.equal(validateRecord(template, { ...contact, time: '00:00' }, true), '')
  assert.equal(validateRecord(template, { ...contact, time: '23:59' }, true), '')
  assert.equal(contactHref('tel', '024 123 4567'), 'tel:0241234567')
})
test('details encode contacts, restrict web links and preserve multiline text as plain text', () => {
  const html = render(RecordValues, { record })
  assert.match(html, /href="mailto:team%2Bosu@example.org"/)
  assert.match(html, /href="tel:\+233200000000;ext=42"/)
  assert.match(
    html,
    /href="https:\/\/example.org\/invoice\?v=2&amp;customer=1" target="_blank" rel="noopener noreferrer"/,
  )
  assert.match(html, /First visit\nBring a &lt;spare&gt;/)
  assert.match(html, /09:45<\/time>/)
  for (const url of [
    'javascript:alert(1)',
    'https://name:secret@example.com',
    'file:///tmp/test',
    'http:example.org',
    '//example.org',
    'https://example.org/a b',
  ]) {
    const invalid = { url, email: 'person@site.com?bcc=other', tel: '1,2,3' }
    const old = render(RecordValues, {
      record: { ...record, values: { ...invalid, visits: [invalid] } },
    })
    assert.doesNotMatch(old, /href=/)
  }
})
test('both expense starters distinguish variable outlay from exact, estimated, unknown and ranged amounts', () => {
  for (const t of starterTemplates('team').filter((t) =>
    ['team-expense', 'team-recurring'].includes(t.id),
  )) {
    const base = { date: '2026-12-17', currency: 'GHS' }
    const check = (basis, other = {}) => validateRecord(t, { ...base, basis, ...other }, true)
    assert.equal(check('Variable'), '')
    assert.equal(check('Variable', { amount: '500.25' }), '')
    assert.match(check('Variable', { amount: '-2' }), /nonnegative/)
    assert.match(check('Variable', { amount: '2.001' }), /decimal/)
    assert.match(check('Exact'), /required/)
    assert.match(check('Estimate'), /required/)
    assert.equal(check('Unknown'), '')
    assert.equal(check('Percentage', { rate: '20', base: '10000' }), '')
    assert.match(check('Percentage', { rate: '0', base: '10000' }), /percentage/)
    assert.equal(check('Range', { amount: '10', upper: '20' }), '')
    assert.match(check('Range', { amount: '20', upper: '10' }), /upper/)
    assert.deepEqual(
      featuredFields({ template: t, values: { ...base, basis: 'Variable', amount: '0' } }).find(
        (f) => f.label === 'Typical amount',
      ),
      { label: 'Typical amount', value: 'GHS 0' },
    )
  }
})
