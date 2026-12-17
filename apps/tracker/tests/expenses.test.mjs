import { test } from 'node:test'
import assert from 'node:assert/strict'
import { expenseReport, expenseQuote, expenseCSV } from '../lib/expenses.ts'
import { applyExpenseLedger, expensePlan } from '../lib/obligations.ts'
import { settle, reverseEntry } from '../lib/finance.ts'
import { teamSeed } from '../lib/team.ts'

const bill = (values = {}, changes = {}) => ({
  id: 'power',
  workspace: 'team',
  kind: 'record',
  status: 'Complete',
  name: 'Power',
  department: 'Studio',
  branch: 'Osu',
  template: {
    id: 'team-recurring',
    workspace: 'team',
    name: 'Expense',
    fields: ['basis', 'amount', 'currency', 'due'].map((id) => ({ id })),
  },
  values: { currency: 'GHS', basis: 'Exact', amount: '100', due: '2024-02-01', ...values },
  schedule: { date: '2024-02-01', source: 'due', repeat: 'Weekly', lead: 7 },
  ...changes,
})
const report = (entries, month = '2024-02', currency = 'GHS') =>
  expenseReport({ entries }, 'team', month, currency, '2024-02-10')
test('weekly expense counts leap-day projections with only the next unpaid date overdue', () => {
  const record = bill()
  const r = report([record])
  assert.deepEqual(
    r.due.map((d) => d.date),
    ['2024-02-01', '2024-02-08', '2024-02-15', '2024-02-22', '2024-02-29'],
  )
  assert.equal(r.minimum, 500)
  assert.equal(r.projected, 4)
  assert.equal(r.overdue.length, 1)
  assert.equal(report([record], '2024-03').minimum, 400)
})
test('range, percentage, estimate and unknown obligations keep meaningful bounds and unknown counts', () => {
  const monthEnd = { date: '2024-02-29', source: 'due', repeat: 'Month end', lead: 7 }
  const monthly = (values) => bill(values, { schedule: monthEnd })
  const rows = [
    monthly({ basis: 'Range', amount: '400', upper: '450' }),
    monthly({ basis: 'Percentage', base: '10000', rate: '20' }),
    monthly({ basis: 'Estimate', amount: '750' }),
    monthly({ basis: 'Unknown' }),
    monthly({ basis: 'Variable', amount: '' }),
  ]
  const r = report(rows)
  assert.equal(r.minimum, 3150)
  assert.equal(r.maximum, 3200)
  assert.equal(r.unknown, 2)
  assert.equal(report(rows, '2024-03').due[0].date, '2024-03-31')
  assert.deepEqual(expenseQuote(monthly({ amount: '0' })), { low: 0, high: 0 })
  assert.deepEqual(expenseQuote(monthly({ basis: 'Percentage', base: '', rate: '20' })), {})
})
test('partials reduce only the current bill and net cash follows the posting date even after archive or reversal', () => {
  const bill0 = bill()
  const first = applyExpenseLedger(bill0, settle(expensePlan(bill0), { amount: 40, date: '2024-01-31' }))
  const feb = report([first])
  assert.equal(feb.due[0].low, 60)
  assert.equal(feb.due[1].low, 100)
  assert.equal(feb.minimum, 460)
  assert.equal(feb.paid, 0)
  assert.equal(report([first], '2024-01').paid, 40)
  const second = applyExpenseLedger(
    first,
    settle(expensePlan(first), { amount: 60, date: '2024-02-01' }),
  )
  assert.equal(report([second]).minimum, 400)
  const archived = report([{ ...second, deleted: 900 }])
  assert.equal(archived.paid, 60)
  assert.equal(archived.register.length, 0)
  assert.equal(archived.minimum, 0)
  const plan = expensePlan(second)
  const corrected = applyExpenseLedger(second, reverseEntry(plan, plan.payments.at(-1).id, 'Duplicate'))
  assert.equal(report([corrected]).paid, 0)
  assert.equal(report([corrected]).cash.length, 2)
  assert.equal(report([corrected]).minimum, 460)
})
test('exclude other workspaces, private branches, other currencies, software and duplicate ledger aliases', () => {
  const record = bill()
  const usd = bill({ currency: 'USD' })
  const other = bill({}, { workspace: 'personal' })
  const ordinary = bill({}, { template: { fields: [] } })
  const hidden = bill({}, { branch: 'Kumasi' })
  const rows = [record, usd, other, ordinary, expensePlan(record), hidden]
  const team = { ...teamSeed(), current: 'ama' }
  const r = expenseReport({ entries: rows, team }, 'team', '2024-02', 'GHS', '2024-02-10')
  assert.deepEqual(
    r.register.map((l) => l.record),
    [record],
  )
  assert.equal(r.minimum, 500)
  assert.equal(report(rows, '2024-02', 'USD').minimum, 500)
})
test('approved expense progresses independently, per-event and unpublished entries remain unscheduled', () => {
  const original = bill({}, { reviews: [{ state: 'Approved' }] })
  const charged = applyExpenseLedger(
    original,
    settle(expensePlan(original), { amount: 100, date: '2024-02-01' }),
  )
  assert.equal(charged.values.due, '2024-02-01')
  const records = [
    charged,
    bill({}, { schedule: { source: 'event', repeat: 'Once', date: '', lead: 7 } }),
    bill({}, { status: 'Draft' }),
    bill({}, { reviews: [{ state: 'Submitted' }] }),
    bill({}, { reviews: [{ state: 'Returned' }] }),
  ]
  const r = report(records)
  assert.equal(r.register.length, 5)
  assert.equal(r.due[0].date, '2024-02-08')
  assert.equal(r.minimum, 400)
  assert.equal(r.paid, 100)
})
test('waived expense cash remains zero and CSV protects text cells and includes the receipt version', () => {
  const row = bill({}, { name: '=formula, "quoted"' })
  const waiver = applyExpenseLedger(
    row,
    settle(expensePlan(row), {
      amount: 0,
      date: '2024-02-01',
      waive: true,
      note: '@review',
      receipt: { name: 'Proof', version: 'pinned-id', file: 'one' },
    }),
  )
  const r = report([waiver])
  assert.equal(r.paid, 0)
  assert.equal(r.minimum, 400)
  const csv = expenseCSV(r.cash, 'GHS')
  assert.ok(csv.includes('\'=formula, ""quoted""'))
  assert.ok(csv.includes("'@review"))
  assert.ok(csv.includes('pinned-id'))
  assert.ok(csv.includes('100.00'))
})
test('expense report shows filtered rows and hides write actions for a viewer', async () => {
  const { registerHooks } = await import('node:module')
  const { readFileSync } = await import('node:fs')
  const { default: ts } = await import('typescript')
  const { createElement } = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const hook = registerHooks({
    load(url, context, next) {
      const wrap = (source) => ({ source, shortCircuit: true, format: 'module' })
      if (url.endsWith('/expenses.css')) return wrap('')
      if (!url.endsWith('/Expenses.tsx')) return next(url, context)
      return wrap(
        ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
          fileName: 'Expenses.tsx',
          compilerOptions: {
            target: ts.ScriptTarget.ES2022,
            module: ts.ModuleKind.ESNext,
            jsx: ts.JsxEmit.ReactJSX,
          },
        }).outputText,
      )
    },
  })
  try {
    const { Expenses } = await import('../components/Expenses.tsx')
    const render = (readOnly, entries) =>
      renderToStaticMarkup(
        createElement(Expenses, {
          catalog: { entries, team: { ...teamSeed(), current: 'ben' } },
          workspace: 'team',
          readOnly,
        }),
      )
    const viewer = render(true, [bill(), bill({}, { name: 'Private expense', branch: 'Kumasi' })])
    assert.match(viewer, /Power/)
    assert.match(viewer, /Overdue now/)
    assert.doesNotMatch(viewer, /Private expense|New expense|Import expenses/)
    const editor = render(false, [])
    assert.match(editor, /New expense/)
    assert.match(editor, /Import expenses/)
    assert.match(editor, /No expenses in/)
  } finally {
    hook.deregister()
  }
})
