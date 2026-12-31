import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  addBranch,
  changeAccess,
  answeredReviews,
  assignees,
  branches,
  canEdit,
  canAddTo,
  changeCollection,
  identity,
  inviteMember,
  memberAction,
  openWork,
  eligibleSuccessors,
  publishedTools,
  reviewRecord,
  reviewSignature,
  reviewState,
  canWithdraw,
  roleOf,
  switchMember,
  teamSeed,
  visibleToMember,
} from '../lib/team.ts'
import { stepName } from '../lib/revisions.ts'
import { collectionPublic } from '../lib/catalog.ts'

const sample = () => {
  const common = {
    workspace: 'team',
    name: 'Shared tool',
    category: 'Design',
    description: 'private note',
    department: 'Operations',
    collections: [],
    attachments: ['receipt'],
    modified: 1,
  }
  const tool = {
    ...common,
    id: 't',
    kind: 'tool',
    access: 'Licensed',
    status: 'Active',
    website: 'https://example.com',
  }
  const record = {
    ...common,
    id: 'r',
    kind: 'record',
    name: 'Studio AC maintenance',
    branch: 'Osu',
    assignee: 'Ama Mensah',
    status: 'Complete',
    collections: ['c'],
    template: { id: 'service', version: 1, fields: [], workspace: 'team', name: 'Service' },
    values: { cost: '100' },
  }
  return {
    team: teamSeed(),
    entries: [tool, record],
    collections: [{ id: 'c', workspace: 'team', name: 'Design stack', color: '#8867ff', listed: true }],
    templates: [],
  }
}
const record = (c) => c.entries.find((e) => e.id === 'r')
const collection = (c) => c.collections[0]

test('staff submit, supervisor returns, staff resubmit, supervisor approves and viewer can only read', () => {
  const start = sample()
  let c = switchMember(start, 'ama')
  assert.equal(roleOf(c), 'Staff')
  assert.equal(canEdit(c, record(c)), true)
  c = reviewRecord(c, 'r', 'Submit', 'Completed service')
  assert.equal(canEdit(c, record(c)), false)
  assert.throws(() => reviewRecord(c, 'r', 'Approve'), /supervisor/)
  c = switchMember(c, 'alex')
  assert.equal(reviewState(record(c)), 'Submitted')
  assert.throws(() => reviewRecord(c, 'r', 'Return', '  '), /changes/)
  c = reviewRecord(c, 'r', 'Return', 'Include the receipt')
  c = switchMember(c, 'ama')
  assert.equal(canEdit(c, record(c)), true)
  c = reviewRecord(c, 'r', 'Submit', 'Attached')
  c = switchMember(c, 'alex')
  c = reviewRecord(c, 'r', 'Approve')
  assert.equal(reviewState(record(c)), 'Approved')
  assert.equal(canEdit(c, record(c)), false)
  assert.throws(() => reviewRecord(c, 'r', 'Approve'), /changed/)
  c = switchMember(c, 'ben')
  assert.equal(visibleToMember(c, record(c)), true)
  assert.equal(canEdit(c), false)
  assert.equal(canEdit(c, record(c)), false)
  assert.throws(() => reviewRecord(c, 'r', 'Reopen', 'again'), /supervisor/)
  c = reviewRecord(switchMember(c, 'alex'), 'r', 'Reopen', 'Missing supplier reference')
  assert.deepEqual(
    record(c).reviews.map((x) => x.state),
    ['Submitted', 'Returned', 'Submitted', 'Approved', 'Returned'],
  )
  assert.equal(record(c).reviews[2].by, 'Ama Mensah')
  assert.equal(record(c).reviews[3].by, 'Alex Morgan')
  assert.equal(reviewState(record(start)), 'Open')
})
test('whoever submitted a record can take it back until it is answered', () => {
  let c = reviewRecord(switchMember(sample(), 'ama'), 'r', 'Submit')
  assert.equal(canWithdraw(c, record(c)), true)
  assert.throws(() => reviewRecord(switchMember(c, 'alex'), 'r', 'Withdraw'), /Only the person/)
  assert.throws(() => reviewRecord(switchMember(c, 'ben'), 'r', 'Withdraw'), /Only the person/)
  c = reviewRecord(c, 'r', 'Withdraw')
  assert.equal(reviewState(record(c)), 'Open')
  assert.equal(stepName(record(c).reviews.at(-1).state), 'Taken back')
  assert.equal(canEdit(c, record(c)), true)
  assert.throws(() => reviewRecord(c, 'r', 'Withdraw'), /changed/)
  c = reviewRecord(c, 'r', 'Submit')
  c = reviewRecord(switchMember(c, 'alex'), 'r', 'Approve')
  assert.throws(() => reviewRecord(switchMember(c, 'ama'), 'r', 'Withdraw'), /changed/)
})
test('branch context and record assignment restrict editing. Incomplete and deleted records stay out of review', () => {
  const c = sample()
  const other = switchMember(c, 'mia')
  assert.equal(visibleToMember(other, record(c)), false)
  assert.equal(canEdit(other, record(c)), false)
  assert.throws(() => reviewRecord(other, 'r', 'Submit'), /unavailable/)
  const local = switchMember(c, 'ama')
  assert.equal(canEdit(local, { ...record(c), assignee: 'Alex Morgan' }), false)
  assert.equal(canEdit(local, { ...record(c), assignee: '' }), true)
  record(local).status = 'Draft'
  assert.throws(() => reviewRecord(local, 'r', 'Submit'), /Complete/)
  record(local).deleted = 1
  assert.throws(() => reviewRecord(local, 'r', 'Submit'), /unavailable/)
  const personal = { entries: [], collections: [], templates: [] }
  assert.equal(canEdit(personal), true)
  assert.throws(() => reviewRecord(personal, 'r', 'Submit'), /unavailable/)
})
test('invitation and branch actions are simulated, require a supervisor and revoke profile access', () => {
  const input = {
    name: 'Sample colleague',
    email: 'person@example.com',
    branch: 'Tema',
    department: 'Inventory',
    role: 'Staff',
  }
  let c = sample()
  assert.throws(() => inviteMember(c, input), /branch/)
  c = addBranch(c, ' Tema ')
  assert.ok(branches(c).includes('Tema'))
  assert.throws(() => addBranch(c, 'tema'), /unique/)
  assert.throws(() => inviteMember(switchMember(c, 'ama'), input), /supervisor/)
  c = inviteMember(c, input)
  const key = c.team.members.at(-1).id
  assert.throws(() => inviteMember(c, { ...input, name: 'Another person' }), /unique/)
  assert.throws(() => switchMember(c, key), /unavailable/)
  assert.ok(!assignees(c).includes(input.name))
  c = memberAction(c, key, 'Activate')
  assert.ok(assignees(c).includes(input.name))
  assert.equal(identity(switchMember(c, key)).branch, 'Tema')
  assert.throws(() => memberAction(c, 'alex', 'Revoke'), /different/)
  c = memberAction(c, key, 'Revoke')
  assert.throws(() => switchMember(c, key), /unavailable/)
  assert.ok(!assignees(c).includes(input.name))
  assert.equal(c.team.activity.length, 4)
  assert.equal(teamSeed().activity.length, 0)
})
test('others add tools only once the owner allows it, and only the owner removes them', () => {
  let c = sample()
  c.entries.push({ ...c.entries[0], workspace: 'personal', id: 'private', collections: ['c'] })
  c = changeCollection(c, 'c', 'Share')
  const token = collection(c).shareId
  c = switchMember(c, 'ama')
  assert.throws(() => changeCollection(c, 'c', 'Revoke'), /owner/)
  assert.throws(() => changeCollection(c, 'c', 'Allow adding'), /owner/)
  // Listing alone does not let anyone add.
  assert.throws(() => changeCollection(c, 'c', 'Add', 't'), /available/)
  c = switchMember(changeCollection(switchMember(c, 'alex'), 'c', 'Allow adding'), 'ama')
  assert.throws(() => changeCollection(c, 'c', 'Add', 'r'), /available/)
  assert.throws(() => changeCollection(c, 'c', 'Add', 'private'), /available/)
  c = changeCollection(c, 'c', 'Add', 't')
  assert.deepEqual(publishedTools(c, collection(c)), [
    { id: 't', name: 'Shared tool', category: 'Design' },
  ])
  assert.deepEqual(collectionPublic(c, token), {
    name: 'Design stack',
    tools: [{ name: 'Shared tool', category: 'Design' }],
  })
  assert.throws(() => changeCollection(switchMember(c, 'ben'), 'c', 'Add', 't'), /cannot/)
  assert.throws(() => changeCollection(switchMember(c, 'mia'), 'c', 'Remove', 't'), /owner/)
  assert.throws(() => changeCollection(c, 'c', 'Remove', 't'), /owner/)
  c = changeCollection(switchMember(c, 'alex'), 'c', 'Remove', 't')
  assert.equal(collectionPublic(c, token).tools.length, 0)
  assert.equal(c.entries.find((e) => e.id === 't').description, 'private note')
  c = changeCollection(switchMember(c, 'alex'), 'c', 'Revoke')
  assert.equal(collectionPublic(c, token), undefined)
  c = changeCollection(c, 'c', 'Unlist')
  assert.throws(() => changeCollection(switchMember(c, 'ama'), 'c', 'Add', 't'), /available/)
})

test('a supervisor cannot change a collection another supervisor owns', () => {
  const c = sample()
  Object.assign(collection(c), { owned: false })
  for (const action of ['Unlist', 'Allow adding', 'Allow comments', 'Share'])
    assert.throws(() => changeCollection(c, 'c', action), /owner/)
  assert.throws(() => changeCollection(c, 'c', 'Add', 't'), /available/)
  collection(c).allowContributions = true
  const added = changeCollection(c, 'c', 'Add', 't')
  assert.equal(collection(added).contributions[0].by, 'alex')
  assert.throws(() => changeCollection(added, 'c', 'Remove', 't'), /owner/)
  assert.equal(canAddTo(c, collection(c), ['record']), false)
})

test('changing access updates branch and role without silently moving existing records', () => {
  const c = sample()
  const target = { department: 'Quality', role: 'Viewer', branch: 'Kumasi' }
  assert.throws(() => changeAccess(switchMember(c, 'ama'), 'ama', target), /supervisor/)
  assert.throws(() => changeAccess(c, 'alex', target), /active member/)
  assert.throws(() => changeAccess(c, 'ama', { ...target, role: 'Supervisor' }), /active member/)
  const amended = changeAccess(c, 'ama', target)
  const ama = switchMember(amended, 'ama')
  assert.equal(visibleToMember(ama, record(ama)), false)
  assert.equal(roleOf(ama), 'Viewer')
  assert.equal(canEdit(ama), false)
  assert.equal(record(ama).branch, 'Osu')
  assert.equal(record(ama).assignee, 'Ama Mensah')
  assert.ok(!assignees(ama).includes('Ama Mensah'))
  assert.match(ama.team.activity[0].message, /Kumasi/)
})

test('rendered team, contribution and review controls match the current sample role', async () => {
  const { registerHooks } = await import('node:module')
  const { readFileSync, existsSync } = await import('node:fs')
  const { default: ts } = await import('typescript')
  const { createElement } = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const hook = registerHooks({
    resolve(specifier, context, next) {
      if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) {
        const path = new URL(specifier, context.parentURL)
        for (const extension of ['.ts', '.tsx'])
          if (existsSync(new URL(path.href + extension))) return next(specifier + extension, context)
      }
      return next(specifier, context)
    },
    load(url, context, next) {
      const wrap = (source) => ({ shortCircuit: true, format: 'module', source })
      if (url.endsWith('/team.css')) return wrap('')
      if (url.endsWith('/assets.json'))
        return wrap('export default ' + readFileSync(new URL(url), 'utf8'))
      if (!url.endsWith('.tsx')) return next(url, context)
      return wrap(
        ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
          fileName: new URL(url).pathname,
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
    const { Team, Workflow, Explore, TeamFields, Comments } = await import('../components/Team.tsx')
    const said = { id: '1', authorName: 'Ben', body: 'Thanks', createdAt: '2026-12-24T09:00:00Z' }
    const talk = (group, canDelete) =>
      renderToStaticMarkup(
        createElement(Comments, { group, api: {}, start: [{ ...said, canDelete }] }),
      )
    assert.match(talk({ id: 'c', listed: true, commentsEnabled: true }, true), /Thanks.*Delete.*Post comment/)
    const off = talk({ id: 'c', listed: true }, false)
    assert.match(off, /Thanks.*turned comments off/)
    assert.doesNotMatch(off, /Delete|Post comment/)
    const render = (view, catalog) =>
      renderToStaticMarkup(
        createElement(view, {
          catalog,
          row: record(catalog),
          open: () => {},
          update: async () => {},
        }),
      )
    const c = sample(),
      staff = switchMember(c, 'ama'),
      viewer = switchMember(c, 'ben')
    assert.match(render(Team, c), /Invite member/)
    assert.match(render(Team, c), /Manage access/)
    assert.doesNotMatch(render(Team, viewer), /Invite member|Manage access/)
    assert.match(render(TeamFields, staff), /name="assignee".*Ama Mensah/)
    assert.match(render(Workflow, staff), /Submit for review/)
    assert.doesNotMatch(render(Workflow, viewer), /Submit for review/)
    assert.doesNotMatch(render(Explore, staff), /Preview and contribute/)
    collection(staff).allowContributions = true
    assert.match(render(Explore, staff), /Preview and contribute/)
    assert.doesNotMatch(render(Explore, viewer), /Preview and contribute/)
    const submitted = reviewRecord(staff, 'r', 'Submit')
    assert.match(render(Workflow, switchMember(submitted, 'alex')), /Return for changes/)
    assert.match(render(Workflow, submitted), /Waiting for a supervisor/)
  } finally {
    hook.deregister()
  }
})

test('approved follow-ups preserve the review form, but revised fields and decisions invalidate it', () => {
  const before = record(sample())
  const after = { ...before, reviews: [{ state: 'Approved', by: 'Alex', at: 1 }] }
  const updated = {
    ...after,
    modified: 42,
    occurrences: [{ date: '2026-12-17' }],
    progress: { date: '2027-01-13' },
    expenseLedger: { payments: [] },
  }
  assert.equal(reviewSignature(after), reviewSignature(updated))
  assert.equal(reviewSignature(before), reviewSignature({ ...before, favorite: true }))
  assert.equal(reviewSignature(after), reviewSignature({ ...updated, favorite: true }))
  assert.notEqual(reviewSignature(after), reviewSignature({ ...updated, values: { cost: '300' } }))
  assert.notEqual(reviewSignature(after), reviewSignature({ ...updated, pins: { receipt: 'v2' } }))
  assert.notEqual(reviewSignature(after), reviewSignature({ ...updated, reviews: [] }))
  assert.notEqual(reviewSignature(before), reviewSignature({ ...before, modified: 2 }))
})

test('EA-001: revoking a member hands their open work to an eligible successor and keeps the history', () => {
  let c = sample()
  c.entries.push({ ...record(c), id: 'r2', name: 'Kumasi generator check', branch: 'Kumasi' })
  c.entries.push({ ...record(c), id: 'gone', deleted: 1 })
  c = switchMember(c, 'ama')
  c = reviewRecord(c, 'r', 'Submit', 'Completed service')
  c = switchMember(c, 'alex')
  c = reviewRecord(c, 'r', 'Approve', 'Looks right')
  const ama = c.team.members.find((m) => m.id === 'ama')
  assert.deepEqual(openWork(c, 'Ama Mensah').map((e) => e.id).sort(), ['r', 'r2'])
  assert.deepEqual(eligibleSuccessors(c, ama).map((m) => m.id).sort(), ['alex', 'mia'])
  assert.throws(() => memberAction(c, 'ama', 'Revoke', 'ben'), /take over/)
  // Mia works in Kumasi only: she takes the Kumasi item; the Osu item goes to the unassigned queue.
  c = memberAction(c, 'ama', 'Revoke', 'mia')
  const byId = (id) => c.entries.find((e) => e.id === id)
  assert.equal(byId('r2').assignee, 'Mia Owusu')
  assert.equal(byId('r').assignee, undefined)
  assert.equal(byId('gone').assignee, 'Ama Mensah')
  assert.deepEqual(
    byId('r').handovers.map(({ from, to, by, reason }) => ({ from, to, by, reason })),
    [{ from: 'Ama Mensah', to: undefined, by: 'Alex Morgan', reason: 'Access revoked' }],
  )
  assert.equal(byId('r2').handovers[0].to, 'Mia Owusu')
  // Review history still names the original submitter and approver.
  assert.deepEqual(byId('r').reviews.map((r) => r.by), ['Ama Mensah', 'Alex Morgan'])
  assert.equal(reviewState(byId('r')), 'Approved')
  assert.throws(() => switchMember(c, 'ama'), /unavailable/)
  assert.equal(openWork(c, 'Ama Mensah').length, 0)
  assert.match(c.team.activity[0].message, /moved 1 open item to Mia Owusu; 1 open item awaits reassignment/)
  // A supervisor successor (all branches) takes everything.
  let d = memberAction(sample(), 'ama', 'Revoke', 'alex')
  assert.equal(d.entries.find((e) => e.id === 'r').assignee, 'Alex Morgan')
})

test('a supervisor’s answer reaches only the person whose work it is', () => {
  const now = Date.UTC(2026, 11, 26)
  const step = (state, by, at = now) => ({ state, by, at, note: state === 'Returned' ? 'Add a date' : '' })
  const people = ['Efua', 'Kofi', 'Ama'].map((name) => ({
    id: name,
    name,
    role: name === 'Kofi' ? 'Supervisor' : 'Staff',
    branch: '',
    state: 'Active',
  }))
  const row = (id, reviews, more = {}) => ({ id, kind: 'record', workspace: 'team', reviews, ...more })
  const entries = [
    row('returned', [step('Submitted', 'Efua'), step('Returned', 'Kofi')]),
    row('handed on', [step('Submitted', 'Efua'), step('Returned', 'Kofi')], { assignee: 'Ama' }),
    row('approved', [step('Submitted', 'Efua'), step('Approved', 'Kofi', now - 1)]),
    row('old', [step('Submitted', 'Efua'), step('Approved', 'Kofi', now - 8 * 86_400_000)]),
    row('waiting', [step('Submitted', 'Efua'), step('Returned', 'Kofi'), step('Submitted', 'Efua')]),
    row('own answer', [step('Submitted', 'Kofi'), step('Approved', 'Kofi')]),
    row('in trash', [step('Submitted', 'Efua'), step('Returned', 'Kofi')], { deleted: now }),
  ]
  const told = (current, seen) =>
    answeredReviews({ entries, team: { current, members: people } }, seen, now).map((x) => x.row.id)
  assert.deepEqual(told('Efua'), ['returned', 'approved'])
  assert.deepEqual(told('Efua', [now - 1]), ['returned'])
  assert.deepEqual(told('Ama'), ['handed on'])
  assert.deepEqual(told('Kofi'), [])
})
