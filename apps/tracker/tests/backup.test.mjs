import assert from 'node:assert/strict'
import { test } from 'node:test'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { countBackup, makeBackup, previewBackup } from '../lib/backup.ts'
import { reviewCatalog, isolate } from '../lib/workspace.ts'
import { switchMember } from '../lib/team.ts'
import { MAX_FILE, LIMIT } from '../lib/types.ts'

// Load the same JSX templates and sample blobs used by the browser.
const hook = registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('/recordFields.css') || url.endsWith('/backup.css'))
      return { format: 'module', source: '', shortCircuit: true }
    if (!url.endsWith('/RecordFields.tsx') && !url.endsWith('/seed.ts') && !url.endsWith('/Backup.tsx'))
      return next(url, ctx)
    const raw = readFileSync(new URL(url), 'utf8')
      .replaceAll("from './types'", "from './types.ts'")
      .replace(/from '(\.\.\/lib\/[a-z]+)'/g, "from '$1.ts'")
      .replace("from './assets.json'", "from './assets.json' with {type:'json'}")
    return {
      format: 'module',
      source: ts.transpileModule(raw, {
        fileName: new URL(url).pathname,
        compilerOptions: {
          jsx: ts.JsxEmit.ReactJSX,
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.ESNext,
        },
      }).outputText,
      shortCircuit: true,
    }
  },
})
const { starterTemplates } = await import('../components/RecordFields.tsx')
const { seed } = await import('../lib/seed.ts')
const { Backup } = await import('../components/Backup.tsx')
hook.deregister()

function fixture() {
  const state = seed()
  state.catalog = reviewCatalog(
    [...starterTemplates('team'), ...starterTemplates('personal')],
    state.items,
  )
  state.events.push({ workspace: 'personal', at: 123, action: 'PRIVATE_MARKER' })
  return state
}
test('portable backup round-trips the review workspace, including bytes, templates and the payment history', async () => {
  const state = fixture()
  const receipt = state.items.find((x) => x.id === 'receipt-04')
  const file = await makeBackup(state, 'team')
  assert.equal((await file.text()).includes('PRIVATE_MARKER'), false)
  const dest = fixture()
  dest.items = dest.items.filter((x) => x.workspace === 'personal')
  dest.catalog.entries = []
  dest.revision = 22
  const p = await previewBackup(file, dest, 'team')
  assert.equal(p.state.revision, 23)
  assert.equal(dest.revision, 22)
  assert.deepEqual(p.counts, countBackup(state, 'team'))
  assert.ok(p.counts.payments > 0)
  assert.deepEqual(
    JSON.parse(JSON.stringify(isolate(p.state.catalog, 'team'))),
    JSON.parse(JSON.stringify(isolate(state.catalog, 'team'))),
  )
  assert.deepEqual(
    p.state.items.filter((x) => x.workspace === 'personal'),
    dest.items,
  )
  assert.equal(p.state.events.filter((x) => x.action === 'PRIVATE_MARKER').length, 1)
  const copy = p.state.items.find((x) => x.id === 'receipt-04')
  for (const [i, v] of receipt.versions.entries())
    assert.equal(await copy.versions[i].blob.text(), await v.blob.text())
})
test('a personal backup cannot replace the team, leak team data or restore old sharing tokens', async () => {
  const state = fixture()
  state.items.find((x) => x.workspace === 'personal').link = {
    key: 'REVOKED_LINK',
    version: 'a',
    download: true,
    expires: 99,
  }
  const file = await makeBackup(state, 'personal')
  assert.doesNotMatch(await file.text(), /REVOKED_LINK|Figma|Studio North|Alex Morgan/)
  await assert.rejects(previewBackup(file, state, 'team'), /current workspace/)
  const { state: next } = await previewBackup(file, state, 'personal')
  assert.equal(
    next.items.some((x) => x.workspace === 'personal' && x.link),
    false,
  )
  assert.deepEqual(isolate(next.catalog, 'team'), isolate(state.catalog, 'team'))
})
test('staff and viewers cannot export or restore the team backup', async () => {
  const source = fixture()
  const file = await makeBackup(source, 'team')
  for (const profile of ['ama', 'ben']) {
    const state = { ...source, catalog: switchMember(source.catalog, profile) }
    await assert.rejects(makeBackup(state, 'team'), /supervisor/)
    await assert.rejects(previewBackup(file, state, 'team'), /supervisor/)
    await makeBackup(state, 'personal')
  }
})
test('tampering, truncation and unexpected payload bytes are rejected before restore', async () => {
  const state = fixture()
  const file = await makeBackup(state, 'team')
  const changed = (i) => new Blob([file.slice(0, i), 'X', file.slice(i + 1)])
  for (const broken of [
    changed(0),
    changed(110),
    changed(file.size - 2),
    file.slice(0, -1),
    new Blob([file, 'X']),
  ]) {
    await assert.rejects(previewBackup(broken, state, 'team'))
  }
  assert.equal(state.revision, 0)
})
test('cyclic parents, malicious websites, unregistered file URLs, duplicate IDs and cross-workspace references fail closed', async () => {
  for (const mutate of [
    (s) => (s.items[0].parent = s.items[0].id),
    (s) => (s.catalog.entries.find((x) => x.kind === 'tool').website = 'javascript:alert(0)'),
    (s) => (s.items.find((x) => x.id === 'identity').versions[0].url = 'https://example.org'),
    (s) => (s.items.find((x) => x.id === 'identity').versions[0].url = '/samples/../test'),
    (s) => (s.items[0].id = s.items[1].id),
    (s) => (s.catalog.entries[0].attachments = ['list']),
    (s) => s.catalog.entries.push(s.catalog.entries[0]),
    (s) => (s.catalog.entries[0].pins = JSON.parse('{"__proto__":"test"}')),
    (s) => (s.items.find((x) => x.id === 'identity').versions[0].size = MAX_FILE + 1),
  ]) {
    const state = fixture()
    mutate(state)
    await assert.rejects(makeBackup(state, 'team'))
  }
  await assert.rejects(previewBackup({ size: 2 * LIMIT }, fixture(), 'team'), /too large/)
})
test('a record snapshot and expense ledger retain their own payment and receipt data', async () => {
  const state = fixture()
  const rec = state.catalog.entries.find((x) => x.kind === 'record')
  const plan = state.catalog.entries.find((x) => x.kind === 'subscription' && x.payments.length)
  rec.expenseLedger = { ...structuredClone(plan), id: 'ledger-test' }
  const { reviews, ...snap } = structuredClone(rec)
  rec.reviews = [{ state: 'Submitted', at: Date.now(), by: 'Ama', note: 'Review', snapshot: snap }]
  const file = await makeBackup(state, 'team')
  const p = await previewBackup(file, state, 'team')
  const result = p.state.catalog.entries.find((x) => x.id === rec.id)
  assert.equal(result.reviews[0].snapshot.expenseLedger.payments.length, plan.payments.length)
  assert.equal(result.expenseLedger.payments.length, plan.payments.length)
  assert.equal(countBackup(state, 'team').payments, p.counts.payments)
})
test('even a correctly checksummed manifest cannot bypass structural validation', async () => {
  const base = fixture()
  const file = await makeBackup(base, 'team')
  const prefix = 'TTBACKUP1\n'
  const header = prefix.length + 64 + 4
  const size = new DataView(await file.slice(header - 4, header).arrayBuffer()).getUint32(0)
  const raw = await file.slice(header, header + size).text()
  for (const mutation of [
    (m) => (m.catalog.entries[0].website = 'data:text/html,bad'),
    (m) => (m.catalog.templates[0].workspace = 'personal'),
    (m) => (m.catalog.team.current = 'ama'),
    (m) =>
      (m.catalog.entries.find((x) => x.kind === 'subscription' && x.payments.length).payments[0].amount =
        {}),
    (m) =>
      (m.catalog.entries.find((x) => x.kind === 'record').reviews = [
        { state: 'Submitted', by: 'a', at: 200, note: '', snapshot: {} },
      ]),
    (m) => (m.items.find((x) => x.id === 'identity').versions[0].url = '/samples/../../bad'),
  ]) {
    const content = JSON.parse(raw)
    mutation(content)
    const manifest = new TextEncoder().encode(JSON.stringify(content))
    const digest = Buffer.from(await crypto.subtle.digest('SHA-256', manifest)).toString('hex')
    const len = new DataView(new ArrayBuffer(4))
    len.setUint32(0, manifest.length)
    const altered = new Blob([prefix, digest, len, manifest, file.slice(header + size)])
    await assert.rejects(previewBackup(altered, base, 'team'))
  }
})
test('restore is gated by workspace access and no destructive action is shown before preview', () => {
  const state = fixture()
  const render = (data, workspace) => renderToStaticMarkup(createElement(Backup, { data, workspace }))
  const supervisor = render(state, 'team')
  assert.match(supervisor, /Download backup/)
  assert.match(supervisor, /Choose backup/)
  assert.match(supervisor, /unencrypted/)
  assert.doesNotMatch(supervisor, /Replace workspace/)
  state.catalog = switchMember(state.catalog, 'ben')
  assert.doesNotMatch(render(state, 'team'), /Download backup|Choose backup/)
  assert.match(render(state, 'personal'), /Download backup/)
})
test('an empty workspace can be restored without its previous local links or affecting the other workspace', async () => {
  const source = fixture()
  source.items = source.items.filter((x) => x.workspace === 'team')
  const file = await makeBackup(source, 'personal')
  const dest = fixture()
  dest.items.find((x) => x.workspace === 'team').link = {
    key: 'PRESERVE',
    version: 'old',
    download: false,
    expires: 99,
  }
  const result = await previewBackup(file, dest, 'personal')
  assert.equal(
    result.state.items.some((x) => x.workspace === 'personal'),
    false,
  )
  assert.ok(result.state.items.some((x) => x.link?.key === 'PRESERVE'))
  assert.deepEqual(result.state.catalog.team, dest.catalog.team)
})

import { demoCatalog, resetStudio } from '../lib/demo.ts'
import { reviewTimeline } from '../lib/revisions.ts'
import { ledgerRows } from '../lib/obligations.ts'
import { balance } from '../lib/finance.ts'

test('v0.3 initial state restores both submissions, payment terms and the outstanding bill', async()=>{
 const state=fixture()
 state.catalog=demoCatalog(state.catalog.templates,state.items)
 const blob=await makeBackup(state,'team')
 const after=await previewBackup(blob,fixture(),'team')
 const entries=after.state.catalog.entries
 const generator=entries.find(e=>e.id==='studio-standby')
 const versions=reviewTimeline(generator).versions
 assert.equal(versions.length,2)
 assert.equal(Number(versions[0].snapshot.values.total),85)
 assert.equal(Number(versions[1].snapshot.values.total),225)
 assert.equal(balance(ledgerRows(entries).find(x=>x.relatedId==='backup-fuel')),210)
 assert.equal(entries.filter(e=>e.kind==='subscription'&&!e.deleted&&e.status==='Active').length,10)
})
test('reset returns to studio examples while keeping personal data and older state intact',()=>{
 const old=fixture()
 const local=old.items.find(f=>f.workspace==='personal')
 old.catalog.entries.push({...old.catalog.entries[0],workspace:'personal',id:'my-tool'})
 old.catalog.entries.push({...old.catalog.entries[0],id:'new-tool'})
 const fresh=fixture()
 fresh.catalog=demoCatalog(fresh.catalog.templates,fresh.items)
 const restored=resetStudio(old,fresh)
 assert.equal(restored.revision,old.revision+1)
 assert.ok(restored.items.some(f=>f===local))
 assert.ok(restored.catalog.entries.some(e=>e.id==='my-tool'))
 assert.ok(!restored.catalog.entries.some(e=>e.id==='new-tool'))
 assert.ok(old.catalog.entries.some(e=>e.id==='new-tool'))
 assert.throws(()=>resetStudio({...old,catalog:switchMember(old.catalog,'ama')},fresh))
})
