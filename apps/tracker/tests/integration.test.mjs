import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import ts from 'typescript'
import { activeSubs, pastMonths } from '../lib/catalog.ts'
import {
  reviewCatalog,
  isolate,
  scoped,
  mergeScope,
  linkedHistory,
  planProtected,
  checkConflict,
  conflictCopy,
  pinEvidence,
} from '../lib/workspace.ts'
import { switchMember } from '../lib/team.ts'
import { balance, settle } from '../lib/finance.ts'
import { day } from '../lib/tracker.ts'
import { readSchedule } from '../lib/schedule.ts'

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

const templates = [...starterTemplates('team'), ...starterTemplates('personal')]
const receipt = {
  id: 'receipt-04',
  workspace: 'team',
  versions: [{ id: 'receipt-v2' }, { id: 'receipt-v1' }],
}
const base = reviewCatalog(templates, [receipt])
const team = isolate(base, 'team')
const plan = team.entries.find((x) => x.kind === 'subscription' && x.name === 'Figma')
test('initial review has six team records, 10 active out of 11 plans and a blank personal workspace', () => {
  const personal = isolate(base, 'personal')
  assert.equal(personal.entries.length, 0)
  assert.equal(personal.collections.length, 0)
  assert.equal(personal.templates.length, 7)
  assert.equal(team.entries.filter((x) => x.kind === 'subscription').length, 11)
  assert.equal(activeSubs(team.entries).length, 10)
  const records = team.entries.filter((x) => x.kind === 'record')
  assert.equal(records.length, 6)
  for (const record of records)
    assert.equal(validateRecord(record.template, record.values, true), '', record.name)
})
test('personal edits retain the team and prohibit accidental cross-workspace merges', () => {
  const p = isolate(base, 'personal')
  const copy = { ...team.entries[0], workspace: 'personal', id: 'mine' }
  const result = mergeScope(base, 'personal', { ...p, entries: [copy] })
  assert.deepEqual(isolate(result, 'team'), team)
  assert.deepEqual(isolate(result, 'personal').entries, [copy])
  assert.throws(() => mergeScope(base, 'personal', team), /another workspace/)
})
test('staff sees only listed collections and relevant branch records', () => {
  const branch = scoped(switchMember(team, 'mia'))
  assert.ok(branch.collections.length < team.collections.length)
  assert.ok(branch.collections.every((x) => x.listed))
  assert.equal(
    branch.entries.some((x) => x.branch === 'Osu'),
    false,
  )
  assert.equal(scoped(team).collections.length, team.collections.length)
})
test('linked AC visits calculate GHS 220, retain the original receipt and support deliberate replacement', () => {
  const ac = team.entries.find((x) => x.id === 'asset-04')
  const visits = linkedHistory(ac, team.entries)
  assert.equal(visits.length, 2)
  assert.equal(
    visits.reduce((n, v) => n + Number(v.values.total), 0),
    220,
  )
  const earlier = visits[1]
  assert.equal(earlier.pins[receipt.id], 'receipt-v1')
  assert.equal(pinEvidence(earlier, [receipt]).pins[receipt.id], 'receipt-v1')
  assert.equal(pinEvidence({ ...earlier, pins: {} }, [receipt]).pins[receipt.id], 'receipt-v2')
  assert.deepEqual(pinEvidence({ ...earlier, attachments: [] }, [receipt]).pins, {})
})
test('recurrence has one owner, monthly default and leap-year month end', () => {
  const t = templates.find((t) => t.id === 'team-recurring')
  assert.equal(
    t.fields.some((f) => f.id === 'interval'),
    false,
  )
  const data = new FormData()
  const values = { due: '2028-02-15' }
  assert.equal(readSchedule(data, t, values).schedule.repeat, 'Monthly')
  data.set('scRepeat', 'Month end')
  assert.equal(readSchedule(data, t, values).schedule.date, '2028-02-29')
})
test('stale record edits can become separate drafts without a copied approval or occurrence', () => {
  const old = team.entries.find((x) => x.id === 'service-01')
  const replacement = { ...old, name: 'Another edit' }
  assert.equal(checkConflict(old, structuredClone(old)), false)
  assert.equal(checkConflict(old, replacement), true)
  assert.equal(checkConflict(old, undefined), true)
  const duplicate = conflictCopy({
    ...old,
    reviews: [{ state: 'Approved' }],
    occurrences: [{ note: 'checked' }],
  })
  assert.notEqual(duplicate.id, old.id)
  assert.equal(duplicate.status, 'Draft')
  assert.deepEqual(duplicate.reviews, [])
  assert.deepEqual(duplicate.occurrences, [])
  assert.throws(() => conflictCopy(plan), /payments/)
})
test('partial settlement leaves GHS 500 open, closing advances once and trash preserves the ledger', () => {
  const part = settle(plan, { amount: 180, date: day() })
  assert.equal(balance(part), 500)
  assert.equal(part.renewal, plan.renewal)
  const paid = settle(part, { amount: 500, date: day() })
  assert.ok(paid.renewal > plan.renewal)
  const trashed = { ...paid, deleted: Date.now() }
  assert.equal(planProtected(trashed), true)
  assert.deepEqual(pastMonths([paid], 6, 'GHS'), pastMonths([trashed], 6, 'GHS'))
})
test('a payment keeps its exact receipt even after another file revision or a ledger correction', async () => {
  const { historyCSV, reverseEntry } = await import('../lib/finance.ts')
  const proof = { file: 'receipt-04', version: 'receipt-v1', name: 'Sample receipt' }
  const partial = settle(plan, { date: day(), amount: 180, receipt: proof })
  proof.version = 'receipt-v2'
  const p = partial.payments.at(-1)
  assert.equal(p.receipt.version, 'receipt-v1')
  const reversed = reverseEntry(partial, p.id, 'Recorded in error')
  assert.equal(reversed.payments.at(-1).receipt.version, 'receipt-v1')
  assert.match(historyCSV([reversed]), /"Sample receipt","receipt-04","receipt-v1"/)
})
