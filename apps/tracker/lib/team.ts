import type { Catalog, Collection, Entry, RecordItem, Tool } from './tracker.ts'
import { id } from './types.ts'
import { captureSubmission, type SubmissionSnapshot } from './revisions.ts'

// All personas are local simulations. The service must independently authorize each action.
export type Role = 'Supervisor' | 'Staff' | 'Viewer'
export type Member = {
  id: string
  name: string
  email: string
  role: Role
  branch: string
  department: string
  state: 'Active' | 'Invited' | 'Revoked'
}
export type TeamState = {
  // The organization's name, for a team kept on the server.
  name?: string
  current: string
  members: Member[]
  branches: string[]
  activity: { at: number; message: string }[]
}
export type ReviewState = 'Open' | 'Submitted' | 'Returned' | 'Approved'
export type ReviewEvent = {
  state: ReviewState
  at: number
  by: string
  note: string
  branch?: string
  snapshot?: SubmissionSnapshot
}
export type WorkflowRecord = {
  reviews?: ReviewEvent[]
}
// Operational updates to an approved record leave the submitted content intact.
export function reviewSignature(row?: Entry) {
  if (row?.kind !== 'record') return ''
  const { favorite, collections, ...content } = row
  if (reviewState(row) !== 'Approved') return JSON.stringify(content)
  const { progress, occurrences, expenseLedger, modified, ...signed } = content
  return JSON.stringify(signed)
}
export type Handover = { at: number; from: string; to?: string; by: string; reason: string }
export type CommunityCollection = {
  listed?: boolean
  // The owner's switches for a listed collection: others may add tools, and
  // may comment. Only the owner ever removes tools.
  allowContributions?: boolean
  commentsEnabled?: boolean
  // False when another supervisor owns it. Left out, the supervisor owns it.
  owned?: boolean
  contributions?: { tool: string; by: string }[]
}

export function teamSeed(): TeamState {
  return {
    current: 'alex',
    branches: ['Osu', 'East Legon', 'Kumasi'],
    members: [
      {
        id: 'alex',
        name: 'Alex Morgan',
        email: 'alex@example.com',
        role: 'Supervisor',
        department: 'Operations',
        branch: '',
        state: 'Active',
      },
      {
        id: 'ama',
        name: 'Ama Mensah',
        email: 'ama@example.com',
        role: 'Staff',
        department: 'Operations',
        branch: 'Osu',
        state: 'Active',
      },
      {
        id: 'ben',
        name: 'Ben Adams',
        email: 'ben@example.com',
        role: 'Viewer',
        department: 'Finance',
        branch: 'Osu',
        state: 'Active',
      },
      {
        id: 'mia',
        name: 'Mia Owusu',
        email: 'mia@example.com',
        role: 'Staff',
        department: 'Marketing',
        branch: 'Kumasi',
        state: 'Active',
      },
    ],
    activity: [],
  }
}
export function identity(c: Catalog): Member {
  const member = c.team?.members.find((m) => m.id === c.team?.current && m.state === 'Active')
  if (member) return member
  if (!c.team) return teamSeed().members[0]
  return {
    id: '',
    name: 'Unavailable profile',
    role: 'Viewer',
    email: '',
    department: '',
    branch: '',
    state: 'Revoked',
  }
}
export const roleOf = (c: Catalog): Role => identity(c).role
export const assignees = (c: Catalog) =>
  (c.team?.members ?? []).filter((m) => m.state === 'Active' && m.role !== 'Viewer').map((m) => m.name)
export const branches = (c: Catalog) => c.team?.branches ?? []
export const reviewState = (r: RecordItem): ReviewState => r.reviews?.at(-1)?.state ?? 'Open'

// What a supervisor answered to this person's own submissions. Returned work
// stays until it is sent in again. An approval is news for a week, or until
// the person has opened it (`seen` holds the times of approvals they opened).
const NEWS = 7 * 86_400_000
export function answeredReviews(
  c: Catalog,
  seen: number[] = [],
  now = Date.now(),
): { row: RecordItem; answer: ReviewEvent }[] {
  if (!c.team) return []
  const me = identity(c).name
  return c.entries
    .flatMap((row) => {
      if (row.kind !== 'record' || row.workspace !== 'team' || row.deleted) return []
      const answer = row.reviews?.at(-1)
      if (!answer || answer.by === me || !visibleToMember(c, row)) return []
      const sender = row.reviews?.findLast((r) => r.state === 'Submitted')?.by
      const mine =
        answer.state === 'Returned'
          ? (row.assignee || sender) === me
          : answer.state === 'Approved' &&
            sender === me &&
            now - answer.at < NEWS &&
            !seen.includes(answer.at)
      return mine ? [{ row, answer }] : []
    })
    .sort((a, b) => b.answer.at - a.answer.at)
}

export function visibleToMember(c: Catalog, e: Entry) {
  if (!c.team || e.workspace === 'personal') return true
  const m = identity(c)
  return m.state === 'Active' && (m.role === 'Supervisor' || !e.branch || e.branch === m.branch)
}
export function canEdit(c: Catalog, e?: Entry) {
  if (!c.team || e?.workspace === 'personal') return true
  const m = identity(c)
  if (m.role === 'Viewer' || m.state !== 'Active') return false
  if (!e) return true
  if (e.kind === 'record' && ['Submitted', 'Approved'].includes(reviewState(e))) return false
  return visibleToMember(c, e) && (m.role === 'Supervisor' || !e.assignee || e.assignee === m.name)
}
function supervisor(c: Catalog) {
  if (!c.team || roleOf(c) !== 'Supervisor')
    throw Error('Switch to the supervisor profile to manage this workspace.')
  return c.team
}
function stamp(c: Catalog, team: TeamState, message: string): Catalog {
  return {
    ...c,
    team: { ...team, activity: [{ at: Date.now(), message }, ...team.activity].slice(0, 100) },
  }
}
export function switchMember(c: Catalog, key: string) {
  const member = c.team?.members.find((m) => m.id === key && m.state === 'Active')
  if (!c.team || !member) throw Error('This profile is unavailable.')
  return { ...c, team: { ...c.team, current: key } }
}
export function inviteMember(
  c: Catalog,
  entry: Pick<Member, 'name' | 'email' | 'department' | 'role' | 'branch'>,
) {
  const t = supervisor(c)
  const next: Member = {
    ...entry,
    id: id(),
    name: entry.name.trim(),
    email: entry.email.trim().toLowerCase(),
    department: entry.department.trim(),
    state: 'Invited',
  }
  if (!next.name || !next.department || !/^\S+@[^@\s]+\.[^@\s]+$/.test(next.email))
    throw Error('Enter a name, department and sample email.')
  if (!['Staff', 'Viewer'].includes(next.role) || !t.branches.includes(next.branch))
    throw Error('Select a branch and role.')
  if (t.members.some((m) => m.email === next.email || m.name.toLowerCase() === next.name.toLowerCase()))
    throw Error('Use a unique name and email for this sample profile.')
  return stamp(
    c,
    { ...t, members: [...t.members, next] },
    'Invited ' + next.name + ' as ' + next.role + ' in ' + next.branch,
  )
}
// Open work: entries in the team workspace still assigned to this person.
export function openWork(c: Catalog, name: string) {
  return c.entries.filter((e) => e.workspace !== 'personal' && !e.deleted && e.assignee === name)
}
// Who may take over: an active non-viewer other than the leaver, in the entry's branch or with all branches.
export function eligibleSuccessors(c: Catalog, leaver: Member, entry?: Entry) {
  return (c.team?.members ?? []).filter(
    (m) =>
      m.id !== leaver.id &&
      m.state === 'Active' &&
      m.role !== 'Viewer' &&
      (!m.branch || !entry?.branch || m.branch === entry.branch),
  )
}
export function memberAction(c: Catalog, key: string, action: 'Activate' | 'Revoke', successor?: string) {
  const t = supervisor(c),
    m = t.members.find((m) => m.id === key)
  if (!m || m.role === 'Supervisor' || m.id === t.current) throw Error('Choose a different member.')
  if (action === 'Activate' ? m.state !== 'Invited' : m.state === 'Revoked')
    throw Error('This action no longer applies.')
  const next: Member = { ...m, state: action === 'Activate' ? 'Active' : 'Revoked' }
  const members = t.members.map((x) => (x === m ? next : x))
  if (action === 'Activate') return stamp(c, { ...t, members }, 'Activated ' + next.name)
  // Revoking never waits for a successor. Work the successor cannot take goes to the unassigned queue.
  const heir = successor ? t.members.find((x) => x.id === successor) : undefined
  if (successor && !eligibleSuccessors(c, m).some((x) => x.id === successor))
    throw Error('Choose an active staff member or supervisor to take over.')
  const by = identity(c).name,
    at = Date.now(),
    work = new Set(openWork(c, m.name).map((e) => e.id))
  let moved = 0,
    queued = 0
  const entries = c.entries.map((e) => {
    if (!work.has(e.id)) return e
    const to = heir && eligibleSuccessors(c, m, e).some((x) => x.id === heir.id) ? heir.name : undefined
    if (to) moved++
    else queued++
    const handover: Handover = { at, from: m.name, to, by, reason: 'Access revoked' }
    return { ...e, assignee: to, handovers: [...(e.handovers ?? []), handover] } as Entry
  })
  const parts = [
    moved ? 'moved ' + moved + ' open item' + (moved === 1 ? '' : 's') + ' to ' + heir?.name : '',
    queued ? queued + ' open item' + (queued === 1 ? ' awaits' : 's await') + ' reassignment' : '',
  ].filter(Boolean)
  return stamp(
    { ...c, entries },
    { ...t, members },
    'Revoked access for ' + next.name + (parts.length ? '; ' + parts.join('; ') : ''),
  )
}
export function changeAccess(
  c: Catalog,
  key: string,
  values: Pick<Member, 'department' | 'role' | 'branch'>,
) {
  const team = supervisor(c)
  const target = team.members.find(
    (m) => m.id === key && m.role !== 'Supervisor' && m.state === 'Active',
  )
  if (
    !target ||
    !['Staff', 'Viewer'].includes(values.role) ||
    !values.department.trim() ||
    !team.branches.includes(values.branch)
  )
    throw Error('Choose an active member, branch, department and role.')
  const next: Member = {
    ...target,
    branch: values.branch,
    department: values.department.trim(),
    role: values.role,
  }
  return stamp(
    c,
    { ...team, members: team.members.map((m) => (m === target ? next : m)) },
    next.name +
      ' · ' +
      target.role +
      ' / ' +
      target.department +
      ' / ' +
      target.branch +
      ' changed to ' +
      next.role +
      ' / ' +
      next.department +
      ' / ' +
      next.branch,
  )
}
export function addBranch(c: Catalog, value: string) {
  const t = supervisor(c),
    name = value.trim()
  if (!name || t.branches.some((b) => b.toLowerCase() === name.toLowerCase()))
    throw Error('Choose a unique branch name.')
  return stamp(c, { ...t, branches: [...t.branches, name] }, 'Created branch ' + name)
}

// Whoever sent a record in may take it back until a supervisor answers.
export function canWithdraw(c: Catalog, item: RecordItem) {
  const me = identity(c)
  return (
    me.role !== 'Viewer' &&
    me.state === 'Active' &&
    reviewState(item) === 'Submitted' &&
    item.reviews?.at(-1)?.by === me.name
  )
}
export function reviewRecord(
  c: Catalog,
  key: string,
  action: 'Submit' | 'Approve' | 'Return' | 'Reopen' | 'Withdraw',
  text = '',
) {
  const item = c.entries.find((e) => e.id === key && !e.deleted && e.workspace === 'team')
  if (!c.team || item?.kind !== 'record' || !visibleToMember(c, item)) throw Error('Record unavailable.')
  const member = identity(c),
    state = reviewState(item),
    note = text.trim()
  if (action === 'Submit') {
    if (!canEdit(c, item)) throw Error('This profile cannot submit the record.')
    if (item.status !== 'Complete') throw Error('Complete this record before submitting it.')
  } else if (action === 'Withdraw') {
    if (state !== 'Submitted') throw Error('This review has already changed.')
    if (!canWithdraw(c, item)) throw Error('Only the person who submitted this record can take it back.')
  } else {
    supervisor(c)
    if (action === 'Reopen' ? state !== 'Approved' : state !== 'Submitted')
      throw Error('This review has already changed.')
    if ((action === 'Return' || action === 'Reopen') && !note)
      throw Error('Describe the changes needed.')
  }
  const next = (
    { Submit: 'Submitted', Approve: 'Approved', Return: 'Returned', Reopen: 'Returned', Withdraw: 'Open' } as const
  )[action]
  const record: RecordItem = {
    ...item,
    modified: Date.now(),
    assignee: item.assignee || (member.role === 'Staff' ? member.name : undefined),
    branch: item.branch || (member.role === 'Staff' ? member.branch : undefined),
  }
  const event: ReviewEvent = {
    state: next,
    at: record.modified,
    by: member.name,
    note,
    branch: record.branch,
  }
  if (action === 'Submit') event.snapshot = captureSubmission(record)
  record.reviews = [...(item.reviews ?? []), event]
  return { ...c, entries: c.entries.map((e) => (e === item ? record : e)) }
}

// Only names and categories are exposed by Explore. Source membership and audit
// data stay in the workspace, even when a separate read-only link exists.
export function publishedTools(c: Catalog, group: Collection) {
  return c.entries
    .filter(
      (x): x is Tool =>
        x.kind === 'tool' &&
        !x.deleted &&
        x.workspace === group.workspace &&
        x.collections.includes(group.id) &&
        visibleToMember(c, x),
    )
    .map(({ id, name, category }) => ({ id, name, category }))
}
export const ownsCollection = (c: Catalog, group: Collection) =>
  roleOf(c) === 'Supervisor' && group.owned !== false
// The owner adds anything; others add tools once the owner allows it.
export const canAddTo = (c: Catalog, group: Collection, kinds: Entry['kind'][] = ['tool']) =>
  ownsCollection(c, group) ||
  (roleOf(c) !== 'Viewer' &&
    !!group.listed &&
    !!group.allowContributions &&
    kinds.every((kind) => kind === 'tool'))

const settings = {
  List: { listed: true },
  Unlist: { listed: false },
  'Allow adding': { allowContributions: true },
  'Stop adding': { allowContributions: false },
  'Allow comments': { commentsEnabled: true },
  'Stop comments': { commentsEnabled: false },
} as const

export function changeCollection(
  c: Catalog,
  groupId: string,
  action: keyof typeof settings | 'Share' | 'Revoke' | 'Add' | 'Remove',
  key = '',
): Catalog {
  const group = c.collections.find((g) => g.id === groupId)
  if (!group || roleOf(c) === 'Viewer') throw Error('You cannot change this collection.')
  const owner = ownsCollection(c, group)
  const who = identity(c).id
  let next = { ...group },
    entries = c.entries
  if (action === 'Remove' && !owner) throw Error('Only the collection’s owner can remove tools from it.')
  if (action === 'Add' || action === 'Remove') {
    const tool = entries.find(
      (e) =>
        e.id === key &&
        e.kind === 'tool' &&
        !e.deleted &&
        e.workspace === group.workspace &&
        visibleToMember(c, e),
    )
    if (!tool || (action === 'Add' && !canAddTo(c, group)))
      throw Error('Choose an available tool and collection.')
    const includes = tool.collections.includes(group.id)
    if (action === 'Add' ? includes || !canEdit(c, tool) : !includes)
      throw Error('This action is unavailable for the selected tool.')
    const contributions = (group.contributions ?? []).filter((e) => e.tool !== key)
    if (action === 'Add' && !owner) contributions.push({ tool: key, by: who })
    next = { ...group, contributions }
    entries = entries.map((e) =>
      e === tool
        ? {
            ...e,
            collections:
              action === 'Add'
                ? [...e.collections, group.id]
                : e.collections.filter((k) => k !== group.id),
            modified: Date.now(),
          }
        : e,
    )
  } else {
    if (!owner) throw Error('Only the collection’s owner can change its settings.')
    if (action === 'Share' || action === 'Revoke') {
      next = {
        ...group,
        shared: action === 'Share',
        shareId: action === 'Share' ? id() : undefined,
      }
    } else next = { ...group, ...settings[action] }
  }
  return { ...c, entries, collections: c.collections.map((g) => (g === group ? next : g)) }
}
