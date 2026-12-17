import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import ts from 'typescript'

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
const { starterTemplates, validateRecord } = await import('../components/RecordFields.tsx')
hook.deregister()

import {
  expenseSheet,
  expenseRecords,
  sampleExpenses,
  mapExpenses,
  reviewExpenses,
  expenseTemplate,
} from '../lib/expenseImport.ts'
import { dueItems, nextOccurrence } from '../lib/schedule.ts'
const catalog = { entries: [], templates: starterTemplates('team'), collections: [] }
const template = expenseTemplate(catalog, 'team')
const input = (text) => mapExpenses(expenseSheet(text), '2028-02-17')
const review = (rows, c = catalog) => reviewExpenses(rows, c, template, validateRecord)
const create = (rows) => expenseRecords(rows, catalog, template, validateRecord)
test('expense mapping accepts blank lines and columns, Ghana currency, approximate values, unknowns and event ranges', () => {
  const rows = input(
    '\uFEFF,,,,,\r\n,,,,,\r\n,Item,Amount,Per,Status,expires every\r\n,Maintenance,"GHC 1,250 approx",month,ACTIVE,15th\r\n,Desk,??,month,ACTIVE,\r\n,Courier,20-35,per city delivery,,\r\n,Water,GH₵ 25,week,,',
  )
  const saved = create(rows)
  assert.equal(saved.length, 4)
  assert.equal(saved[0].values.amount, '1250')
  assert.equal(saved[0].values.currency, 'GHS')
  assert.equal(saved[0].values.basis, 'Estimate')
  assert.equal(saved[0].schedule.date, '2028-03-15')
  assert.equal(saved[1].values.basis, 'Unknown')
  assert.equal(saved[1].status, 'Draft')
  assert.equal(saved[2].schedule.source, 'event')
  assert.equal(saved[2].values.upper, '35')
  assert.equal(saved[2].status, 'Complete')
  assert.equal(saved[3].schedule.repeat, 'Weekly')
  assert.equal(saved[3].status, 'Draft')
  assert.deepEqual(
    dueItems(saved).map((x) => x.title),
    ['Maintenance'],
  )
})
test('percentage and missing dates stay drafts until clarified, month-end stays anchored, held rows remain drafts', () => {
  const rows = input(sampleExpenses)
  assert.deepEqual(
    review(rows).map((r) => r.status),
    ['Complete', 'Draft', 'Complete', 'Draft', 'Draft', 'Complete', 'Skipped'],
  )
  rows[1].base = '25000'
  rows[3].due = '2028-02-22'
  rows[3].currency = 'USD'
  const saved = create(rows)
  assert.equal(saved.length, 6)
  assert.equal(saved[1].values.calculated, '1000.00')
  assert.equal(saved[1].schedule.date, '2028-02-29')
  assert.equal(saved[1].schedule.repeat, 'Month end')
  assert.equal(saved[3].status, 'Complete')
  assert.equal(saved[3].values.currency, 'USD')
  assert.equal(saved[4].status, 'Draft')
  assert.match(saved[4].description, /PAUSED/)
  assert.equal(saved[5].values.basis, 'Variable')
  for (const r of saved) assert.equal(validateRecord(r.template, r.values, r.status === 'Complete'), '')
})
test('month day 31 survives leap February, and explicit dates remain unchanged', () => {
  const [a, b] = create(
    input('Item,Amount,Per,Due date\nLease,90,month,31st\nSupplier,15,week,2028-02-01'),
  )
  assert.equal(a.schedule.date, '2028-02-29')
  assert.equal(nextOccurrence(a.schedule.date, a.schedule.repeat, a.schedule.anchor), '2028-03-31')
  assert.equal(b.schedule.date, '2028-02-01')
})
test('remapping rejects duplicate column assignments and foreign currencies, overruns and malformed amounts never silently coerce', () => {
  const sheet = expenseSheet('Description,Unknown\nDemo,120')
  assert.throws(() => mapExpenses(sheet), /both/)
  sheet.mapping.amount = 0
  assert.throws(() => mapExpenses(sheet), /once/)
  sheet.mapping.amount = 1
  assert.equal(mapExpenses(sheet)[0].amount, '120')
  const data = input(
    'Item,Amount,Per,Currency\na,USD 20,monthly,GBP\nb,50-2,per run,GHS\nc,0.009,week,GHS\nd,1000000000,month,GHS\ne,105% sales,year,USD\nf,25,per trip,USD,Extra\ng,-25,month,GHS',
  )
  assert.equal(review(data).filter((x) => x.status === 'Error').length, data.length)
  assert.equal(create(data).length, 0)
})
test('duplicate checks respect workspace, exclusion and archived templates', () => {
  const data = input('Item,Amount,Per\nCab,30,per ride\nCAB,35,per ride')
  const [original] = create(data)
  assert.equal(review(data, { ...catalog, entries: [original] })[0].status, 'Skipped')
  assert.equal(
    review(data, { ...catalog, entries: [{ ...original, workspace: 'personal' }] })[0].status,
    'Complete',
  )
  data[0].included = false
  assert.equal(create(data)[0].values.amount, '35')
  assert.equal(
    expenseTemplate({ ...catalog, templates: [{ ...template, archived: true }] }, 'team'),
    undefined,
  )
})
test('variable and non-applicable expiries retain their source meaning without inventing reminders', () => {
  const data = input(
    'Item,Amount,Per,Expires every\nAllowance,GHC 500,month,variable\nStorage,120,month,n/a',
  )
  const [v, n] = create(data)
  assert.equal(v.values.basis, 'Variable')
  assert.equal(v.values.amount, '500')
  assert.equal(v.status, 'Draft')
  assert.match(v.description, /variable/)
  assert.match(n.description, /n\/a/)
  assert.match(n.description, /Not specified/)
  assert.deepEqual(dueItems([v, n]), [])
})
