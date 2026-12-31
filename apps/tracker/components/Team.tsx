'use client'
import { useEffect, useState, useRef, type FormEvent } from 'react'
import { useKept } from '../lib/place'
import { JOIN_KEY } from '../lib/account'
import {
  Check,
  ClipboardCheck,
  Folder,
  UserRoundPlus,
  Users,
  Search,
  UserRoundCheck,
  Building2,
  LockKeyhole,
  Plus,
  ShieldCheck,
  Eye,
  History,
  Link2,
} from 'lucide-react'
import {
  type Role,
  type Member,
  roleOf,
  canEdit,
  identity,
  visibleToMember,
  branches,
  switchMember,
  inviteMember,
  addBranch,
  changeAccess,
  memberAction,
  openWork,
  eligibleSuccessors,
  reviewRecord,
  reviewSignature,
  reviewState,
  canAddTo,
  canWithdraw,
  changeCollection,
  ownsCollection,
  publishedTools,
} from '../lib/team'
import { matches, type Catalog, type Collection, type Entry, type RecordItem, type Tool } from '../lib/tracker'
import { ApiError } from '../lib/api'
import { Modal } from './Kit'
import { Revisions } from './Revisions'
import { reviewTimeline, stepName } from '../lib/revisions'
import type { Item } from '../lib/types'
import type { CollectionComment, CollectionComments, TeamApi } from '../lib/serverStore'
import { collectionComments } from '../lib/store'
import { enabled } from '../lib/features'
import './team.css'

type Props = {
  catalog: Catalog
  update: (catalog: Catalog, action: string) => Promise<unknown>
}
// Real-user builds: members, invitations and branches change on the server,
// then the workspace loads again.
export type TeamServer = {
  api: TeamApi
  reload: () => Promise<unknown>
  // Opens another of the person's teams.
  open: (id: string) => void
  // Asks to start or join one more team, whether the person is doing so, and
  // the way out.
  add: () => void
  adding: boolean
  added: () => void
}

const labels = {
  Supervisor: 'Manage members, oversee all branches and review submissions.',
  Staff: 'Edit your branch’s unassigned items or your own work. Submit completed records for review.',
  Viewer: 'Read your branch’s records and shared items. Editing and approvals are disabled.',
}

function useAction(update: Props['update']) {
  const lock = useRef(false)
  const [busy, pending] = useState(false),
    [error, warn] = useState('')
  async function run(change: () => Catalog, message: string, after?: () => void) {
    if (lock.current) return
    lock.current = true
    pending(true)
    warn('')
    try {
      const next = change()
      const result = await update(next, message)
      if (result !== false) after?.()
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Your changes could not be saved. Try again.')
    } finally {
      pending(false)
      lock.current = false
    }
  }
  // A server change, then a fresh load so every view shows it.
  async function act(work: () => Promise<unknown>, after?: () => void) {
    if (lock.current) return
    lock.current = true
    pending(true)
    warn('')
    try {
      await work()
      after?.()
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Your changes could not be saved. Try again.')
    } finally {
      pending(false)
      lock.current = false
    }
  }
  return { busy, error, run, act, reset: () => warn('') }
}

// Takes the token out of a pasted invitation link, or the token itself.
export function joinToken(text: string) {
  const value = text.trim()
  return value.match(/#\/join\/([A-Za-z0-9_-]+)/)?.[1] ?? value
}

// The server answers the same for a wrong, used, cancelled or expired link.
const LINK_ENDED =
  'This invitation link doesn’t work any more. It may be used, cancelled or expired. Ask a supervisor of the team for a new one.'
// Start a team, or join one with an invitation link from a supervisor. Shown
// before the person belongs to a team, and when they add one more.
function TeamSetup({ server, team }: { server: TeamServer; team?: string }) {
  const { busy, error, act } = useAction(async () => undefined)
  const [link, setLink] = useState(() =>
    typeof sessionStorage === 'undefined' ? '' : (sessionStorage.getItem(JOIN_KEY) ?? ''),
  )
  return (
    <section className="panel tm-panel tm-setup">
      <Users size={30} />
      <h2>{team ? 'Another team' : 'Team workspace'}</h2>
      <p>
        {team
          ? 'You stay in ' + team + '. Switch between your teams from the workspace menu.'
          : 'Track your organization’s tools, subscriptions and records with your team.'}
      </p>
      <form
        className="tm-form"
        onSubmit={(e) => {
          e.preventDefault()
          const token = joinToken(link)
          act(async () => {
            await server.api.accept(token).catch((e: unknown) => {
              throw e instanceof ApiError && e.status === 404 ? Error(LINK_ENDED) : e
            })
            server.added()
            await server.reload()
          })
        }}
      >
        <label className="label">
          Join with an invitation link
          <input
            className="input"
            name="link"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="Paste the link a supervisor shared"
            required
            maxLength={400}
          />
        </label>
        <button className="btn primary" disabled={busy}>
          <Link2 />
          Join team
        </button>
      </form>
      <form
        className="tm-form"
        onSubmit={(e) => {
          e.preventDefault()
          const name = String(new FormData(e.currentTarget).get('name') ?? '').trim()
          act(async () => {
            await server.api.create(name)
            server.added()
            await server.reload()
          })
        }}
      >
        <label className="label">
          Or start a team
          <input className="input" name="name" placeholder="Organization name" required maxLength={80} />
        </label>
        <button className="btn" disabled={busy}>
          <Plus />
          Create team
        </button>
      </form>
      {team && (
        <button className="btn" onClick={server.added} disabled={busy}>
          Back to {team}
        </button>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </section>
  )
}
function Avatar({ member }: { member: Member }) {
  return (
    <span className={'tm-avatar tm-' + member.role} aria-hidden>
      {member.name
        .split(/\s+/)
        .slice(0, 2)
        .map((x) => x[0])
        .join('')
        .toUpperCase()}
    </span>
  )
}
// Role, department and branch, leaving out a department nobody set.
function describe(m: Member) {
  return [m.role, m.department, m.branch || 'All branches'].filter(Boolean).join(' · ')
}
function date(at: number) {
  return new Date(at).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}
export function TeamFields({ catalog, initial }: { catalog: Catalog; initial?: Entry }) {
  const team = catalog.team,
    member = identity(catalog)
  const admin = member.role === 'Supervisor'
  const [branch, chooseBranch] = useState(admin || initial?.id ? initial?.branch || '' : member.branch)
  const [assigned, assign] = useState(admin ? initial?.assignee || '' : member.name)
  if (!team) return null
  if (!admin)
    return (
      <div className="ed-full tm-assigned">
        <UserRoundCheck size={17} />
        <span>
          {member.name} · {branch || 'All branches'}
        </span>
        <input type="hidden" name="assignee" value={assigned} />
        <input type="hidden" name="branch" value={branch} />
      </div>
    )
  const people = team.members.filter(
    (m) => m.state === 'Active' && m.role !== 'Viewer' && (!branch || !m.branch || m.branch === branch),
  )
  return (
    <>
      <label className="label">
        Branch
        <select
          name="branch"
          className="input"
          value={branch}
          onChange={(e) => {
            const b = e.target.value
            chooseBranch(b)
            if (b && team.members.some((m) => m.name === assigned && !!m.branch && m.branch !== b))
              assign('')
          }}
        >
          <option value="">All branches</option>
          {branches(catalog).map((b) => (
            <option key={b}>{b}</option>
          ))}
        </select>
      </label>
      <label className="label">
        Assigned to
        <select
          name="assignee"
          className="input"
          value={assigned}
          onChange={(e) => assign(e.target.value)}
        >
          <option value="">Unassigned</option>
          {assigned && !people.some((m) => m.name === assigned) && (
            <option value={assigned}>{assigned} · unavailable</option>
          )}
          {people.map((m) => (
            <option key={m.id} value={m.name}>
              {m.name}
              {m.branch ? ' · ' + m.branch : ''}
            </option>
          ))}
        </select>
      </label>
    </>
  )
}
export function Workflow({
  catalog,
  update,
  row,
  files = [],
  showFile,
}: Props & { row: RecordItem; files?: Item[]; showFile?: (file: Item, version?: string) => void }) {
  const { busy, error, run } = useAction(update)
  const [note, setNote] = useState('')
  const [acknowledged, acknowledge] = useState(() => reviewSignature(row))
  if (!catalog.team || row.workspace !== 'team' || row.deleted || !visibleToMember(catalog, row))
    return null
  const state = reviewState(row),
    current = identity(catalog)
  const supervisor = current.role === 'Supervisor'
  const submitted = state === 'Submitted'
  const approved = state === 'Approved'
  const editable = canEdit(catalog, row)
  const { versions, visible } = reviewTimeline(row, supervisor ? undefined : current.branch)
  const history = visible.reverse()
  const stale = acknowledged !== reviewSignature(row)
  function act(action: 'Submit' | 'Approve' | 'Return' | 'Reopen' | 'Withdraw') {
    const verb = {
      Submit: 'Submitted',
      Approve: 'Approved',
      Return: 'Returned',
      Reopen: 'Reopened',
      Withdraw: 'Taken back',
    }[action]
    let saved = ''
    run(
      () => {
        const latest = catalog.entries.find((e) => e.id === row.id)
        if (stale || reviewSignature(latest) !== acknowledged)
          throw Error('Reopen the record to review the latest changes.')
        const result = reviewRecord(catalog, row.id, action, note)
        saved = reviewSignature(result.entries.find((e) => e.id === row.id))
        return result
      },
      verb + ' · ' + row.name,
      () => {
        acknowledge(saved)
        setNote('')
      },
    )
  }
  return (
    <section className="tm-workflow" aria-label="Approval workflow">
      <div className="tm-line">
        <h3>Review</h3>
        <span className={'tm-pill tm-' + state}>{state === 'Submitted' ? 'In review' : state}</span>
      </div>
      <small>
        {row.branch || 'All branches'} · {row.assignee || 'Unassigned'}
      </small>
      {state === 'Returned' && history[0] === row.reviews?.at(-1) && history[0]?.note && (
        <p className="tm-feedback">{history[0].note}</p>
      )}
      {versions.length > 0 && (
        <Revisions
          key={row.id + ':' + versions.length + ':' + history.length}
          versions={versions}
          entries={catalog.entries.filter((e) => visibleToMember(catalog, e))}
          files={files}
          showFile={showFile}
        />
      )}
      {current.role === 'Viewer' ? (
        <small>View only · Editing and approval actions are unavailable.</small>
      ) : stale ? (
        <div role="alert">
          <p>This record has changed. Review the latest version before continuing.</p>
          <button
            type="button"
            className="btn"
            onClick={() => {
              acknowledge(reviewSignature(row))
              setNote('')
            }}
          >
            Review latest changes
          </button>
        </div>
      ) : submitted && !supervisor ? (
        canWithdraw(catalog, row) ? (
          <>
            <small>Waiting for a supervisor. Take it back to change something first.</small>
            <div className="tm-actions">
              <button className="btn" disabled={busy} onClick={() => act('Withdraw')}>
                Take back
              </button>
            </div>
          </>
        ) : (
          <small>Waiting for a supervisor. Only {row.reviews?.at(-1)?.by} can take it back.</small>
        )
      ) : approved && !supervisor ? (
        <small>Approved records are locked. A supervisor can reopen this record.</small>
      ) : !submitted && !approved && !editable ? (
        <small>Only the assignee or supervisor can submit this record.</small>
      ) : !submitted && !approved && row.status === 'Draft' ? (
        <small>Set this record to Complete before submitting it.</small>
      ) : (
        <>
          <label className="label">
            {supervisor && (submitted || approved) ? 'Review note' : 'Note for supervisor'}
            <textarea
              className="input"
              placeholder={
                approved
                  ? 'Reason for reopening'
                  : submitted
                    ? 'Required when returning for changes'
                    : 'Optional note'
              }
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
            />
          </label>
          <div className="tm-actions">
            {approved ? (
              <button className="btn" disabled={busy} onClick={() => act('Reopen')}>
                Reopen for changes
              </button>
            ) : submitted ? (
              <>
                <button className="btn" disabled={busy} onClick={() => act('Return')}>
                  Return for changes
                </button>
                <button className="btn primary" disabled={busy} onClick={() => act('Approve')}>
                  <Check />
                  Approve
                </button>
              </>
            ) : (
              <button className="btn primary" disabled={busy} onClick={() => act('Submit')}>
                {state === 'Returned' ? 'Resubmit' : 'Submit for review'}
              </button>
            )}
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {history.length > 0 && (
        <details>
          <summary>Review history ({history.length})</summary>
          {history.map((event, i) => (
            <div className="tm-log" key={i}>
              <strong>
                {stepName(event.state)} · {event.by}
              </strong>
              <small>{date(event.at)}</small>
              {event.note && <p>{event.note}</p>}
            </div>
          ))}
        </details>
      )}
    </section>
  )
}

type TeamDialog = 'invite' | 'access' | 'branch' | 'revoke' | 'link' | null

export function Team({
  catalog,
  update,
  open,
  server,
}: Props & { open: (entry: Entry) => void; server?: TeamServer }) {
  const { busy, error, run, act, reset } = useAction(update)
  const [modal, setModal] = useState<TeamDialog>(null)
  const [target, setTarget] = useState<Member>()
  const [branch, filter] = useKept('team', 'branch', '')
  const [queue, tab] = useKept('team', 'queue', 'Submitted')
  const [link, setLink] = useState('')
  const [uncopied, setUncopied] = useState(false)
  const team = catalog.team
  if (server && (!team || server.adding))
    return <TeamSetup key={String(server.adding)} server={server} team={team && (team.name ?? 'your team')} />
  if (!team)
    return (
      <section className="panel tm-empty">
        <Users size={30} />
        <h2>Team workspace</h2>
        <p>Switch to Studio North to review submissions and manage members.</p>
      </section>
    )
  const current = identity(catalog)
  const manager = current.role === 'Supervisor'
  const visibleBranch = manager ? branch : current.branch
  const members = team.members.filter(
    (m) =>
      (!visibleBranch || !m.branch || m.branch === visibleBranch) && (manager || m.state === 'Active'),
  )
  const items = catalog.entries
    .filter(
      (e): e is RecordItem =>
        e.kind === 'record' &&
        e.workspace === 'team' &&
        !e.deleted &&
        visibleToMember(catalog, e) &&
        (!visibleBranch || !e.branch || e.branch === visibleBranch),
    )
    .sort((a, b) => b.modified - a.modified)
  const todo = items.filter((e) => reviewState(e) === 'Submitted')
  const filtered = items.filter((e) => queue === 'All' || queue === reviewState(e))
  function show(value: TeamDialog) {
    reset()
    setModal(value)
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const d = new FormData(e.currentTarget)
    const str = (key: string) => String(d.get(key) ?? '').trim()
    if (server && team) return submitServer(server, team, str)
    if (modal === 'invite') {
      run(
        () =>
          inviteMember(catalog, {
            name: str('name'),
            email: str('email'),
            role: str('role') as Role,
            department: str('department'),
            branch: str('branch'),
          }),
        'Local invitation created',
        () => show(null),
      )
    } else if (modal === 'access' && target) {
      run(
        () =>
          changeAccess(catalog, target.id, {
            role: str('role') as Role,
            department: str('department'),
            branch: str('branch'),
          }),
        'Updated access for ' + target.name,
        () => {
          filter('')
          show(null)
        },
      )
    } else if (modal === 'branch') {
      run(
        () => addBranch(catalog, str('name')),
        'Added branch',
        () => show(null),
      )
    } else if (modal === 'revoke' && target) {
      run(
        () => memberAction(catalog, target.id, 'Revoke', str('successor') || undefined),
        'Access revoked for ' + target.name,
        () => show(null),
      )
    }
  }
  function submitServer(server: TeamServer, team: NonNullable<Catalog['team']>, str: (key: string) => string) {
    const done = () => {
      filter('')
      show(null)
    }
    if (modal === 'invite') {
      const entry = {
        name: str('name'),
        email: str('email'),
        role: str('role') as Role,
        department: str('department'),
        branch: str('branch'),
      }
      act(async () => {
        if (!entry.name) throw Error('Enter who the invitation is for.')
        const token = await server.api.invite(entry)
        setUncopied(false)
        setLink(location.origin + location.pathname + '#/join/' + token)
        await server.reload()
      }, () => setModal('link'))
    } else if (modal === 'access' && target) {
      act(async () => {
        await server.api.changeAccess(target.id, {
          role: str('role') as Role,
          department: str('department'),
          branch: str('branch'),
        })
        await server.reload()
      }, done)
    } else if (modal === 'branch') {
      const name = str('name')
      act(async () => {
        if (!name || team.branches.some((b) => b.toLowerCase() === name.toLowerCase()))
          throw Error('Choose a unique branch name.')
        await server.api.setBranches([...team.branches, name])
        await server.reload()
      }, done)
    } else if (modal === 'revoke' && target) {
      act(async () => {
        if (target.state === 'Invited') await server.api.cancelInvite(target.id)
        else await server.api.remove(target.id, str('successor') || undefined)
        await server.reload()
      }, done)
    }
  }
  return (
    <div className="tm-area">
      <section className="panel tm-panel">
        <div className="tm-line">
          <div className="tm-person">
            <Avatar member={current} />
            <div>
              <h2>{current.name}</h2>
              <small>
                {describe(current)}
              </small>
            </div>
          </div>
          {!server && (
          <label className="tm-profile">
            Sample profile
            <select
              className="input"
              aria-label="Switch sample profile"
              value={current.id}
              disabled={busy}
              onChange={(e) => {
                const key = e.target.value
                run(
                  () => switchMember(catalog, key),
                  'Changed sample profile',
                  () => {
                    filter('')
                    tab('Submitted')
                  },
                )
              }}
            >
              {team.members
                .filter((m) => m.state === 'Active')
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} · {m.role}
                  </option>
                ))}
            </select>
          </label>
          )}
        </div>
        <div className="tm-note">
          <ShieldCheck size={18} />
          <span>
            {labels[current.role]}{' '}
            {server
              ? 'Changes save to your team right away.'
              : 'Profile changes and invitations are local simulations.'}
          </span>
        </div>
      </section>
      {!modal && error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="tm-line">
        <div className="tm-person">
          <Building2 size={18} />
          {manager ? (
            <select
              className="input"
              value={branch}
              onChange={(e) => filter(e.target.value)}
              aria-label="Filter by branch"
            >
              <option value="">All branches</option>
              {team.branches.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
          ) : (
            <strong>{visibleBranch ? visibleBranch + ' branch' : 'All branches'}</strong>
          )}
        </div>
        {manager && (
          <div className="tm-actions">
            <button className="btn" onClick={() => show('branch')}>
              <Plus />
              Add branch
            </button>
            <button className="btn primary" onClick={() => show('invite')}>
              <UserRoundPlus />
              Invite member
            </button>
          </div>
        )}
      </div>
      <div className="tm-columns">
        <section className="panel tm-panel">
          <div className="tm-line">
            <h2>Record reviews</h2>
            <span className="tm-pill tm-Submitted">{todo.length} waiting</span>
          </div>
          <div className="tm-tabs" role="group" aria-label="Review queue">
            {['Submitted', 'Returned', 'Approved', 'All'].map((key) => (
              <button key={key} aria-pressed={queue === key} onClick={() => tab(key)}>
                {key === 'Submitted' ? 'In review' : key}
              </button>
            ))}
          </div>
          {filtered.length ? (
            filtered.map((item) => (
              <button key={item.id} className="tm-row tm-record" onClick={() => open(item)}>
                <span>
                  <strong>{item.name}</strong>
                  <small>
                    {item.assignee || 'Unassigned'} · {item.branch || 'All branches'}
                  </small>
                  {reviewTimeline(item, manager ? undefined : current.branch).versions.length > 1 && (
                    <small className="tm-comparable">Compare versions</small>
                  )}
                </span>
                <span className={'tm-pill tm-' + reviewState(item)}>
                  {item.status === 'Draft' ? 'Draft' : reviewState(item)}
                </span>
              </button>
            ))
          ) : (
            <div className="tm-empty">
              <ClipboardCheck size={30} />
              <h3>{queue === 'Submitted' ? 'No pending reviews' : 'No matching records'}</h3>
              <small>
                {current.role === 'Viewer'
                  ? 'This branch has no records in this view.'
                  : 'Open a completed record to submit it for review.'}
              </small>
              {queue !== 'All' && (
                <button className="text-btn" onClick={() => tab('All')}>
                  View all records
                </button>
              )}
            </div>
          )}
        </section>
        <section className="panel tm-panel">
          <div className="tm-line">
            <h2>Members</h2>
            <small>{members.filter((m) => m.state === 'Active').length} active</small>
          </div>
          {members.map((m) => (
            <div className="tm-row" key={m.id}>
              <div className="tm-person">
                <Avatar member={m} />
                <div>
                  <strong>
                    {m.name}
                    {m.id === current.id && ' (you)'}
                  </strong>
                  <small>
                    {describe(m)}
                  </small>
                  {m.state !== 'Active' && <span className="tm-pill">{m.state}</span>}
                </div>
              </div>
              {manager && m.id !== current.id && m.state !== 'Revoked' && (
                <div className="tm-actions">
                  {m.state === 'Invited' && !server && (
                    <button
                      className="text-btn"
                      disabled={busy}
                      onClick={() =>
                        run(
                          () => memberAction(catalog, m.id, 'Activate'),
                          'Simulated acceptance for ' + m.name,
                        )
                      }
                    >
                      Simulate acceptance
                    </button>
                  )}
                  {m.state === 'Active' && (
                    <button
                      className="text-btn"
                      disabled={busy}
                      aria-label={'Manage access for ' + m.name}
                      onClick={() => {
                        setTarget(m)
                        show('access')
                      }}
                    >
                      Manage access
                    </button>
                  )}
                  <button
                    className="text-btn danger"
                    disabled={busy}
                    aria-label={
                      (server ? (m.state === 'Invited' ? 'Cancel invitation for ' : 'Remove ') : 'Revoke access for ') +
                      m.name
                    }
                    onClick={() => {
                      setTarget(m)
                      show('revoke')
                    }}
                  >
                    {server && m.state === 'Invited' ? 'Cancel invitation' : server ? 'Remove' : 'Revoke'}
                  </button>
                </div>
              )}
            </div>
          ))}
        </section>
      </div>
      {manager && (
        <details className="panel tm-panel">
          <summary>
            <History size={17} /> Member and branch history
          </summary>
          {team.activity.length ? (
            team.activity.map((x, i) => (
              <div key={i} className="tm-log">
                {x.message}
                <small>{date(x.at)}</small>
              </div>
            ))
          ) : (
            <small>No membership changes yet.</small>
          )}
        </details>
      )}
      {modal === 'link' && (
        <Modal title="Invitation link" close={() => show(null)}>
          <div className="tm-form">
            <small>
              Share this link privately. Anyone signed in who opens it joins the team with the role,
              branch and department you chose. It works once and expires in 7 days. Tool Tracker does
              not email it for you yet.
            </small>
            <input className="input" readOnly value={link} aria-label="Link to share" onFocus={(e) => e.target.select()} />
            {uncopied && (
              <p role="alert" className="error">
                Your browser did not copy the link. Select it above and copy it yourself.
              </p>
            )}
            <footer>
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  // The link is shown once, so keep it on screen unless it was copied.
                  const copied = navigator.clipboard?.writeText(link) ?? Promise.reject()
                  copied.then(
                    () => show(null),
                    () => setUncopied(true),
                  )
                }}
              >
                <Link2 />
                Copy link and close
              </button>
            </footer>
          </div>
        </Modal>
      )}
      {modal && modal !== 'link' && (
        <Modal
          title={
            modal === 'invite'
              ? 'Invite member'
              : modal === 'branch'
                ? 'Add branch'
                : modal === 'access'
                  ? 'Manage access'
                  : server && target?.state === 'Invited'
                    ? 'Cancel invitation'
                    : server
                      ? 'Remove member'
                      : 'Revoke access'
          }
          close={() => show(null)}
        >
          <form className="tm-form" onSubmit={submit}>
            {modal === 'invite' || modal === 'access' ? (
              <>
                {modal === 'access' ? (
                  <div>
                    <strong>{target?.name}</strong>
                    <small>
                      Changing a role affects this profile immediately. Existing assignments stay in
                      their original branch. Reassign open work as needed.
                    </small>
                  </div>
                ) : (
                  <>
                    <small>
                      {server
                        ? 'You get a link to share with this person. Only supervisors see these details.'
                        : 'Use fictional details. This invitation stays in the browser and sends no email.'}
                    </small>
                    <label className="label">
                      Full name
                      <input name="name" className="input" maxLength={60} required />
                    </label>
                    <label className="label">
                      {server ? 'Email (optional)' : 'Sample email'}
                      <input
                        type="email"
                        className="input"
                        name="email"
                        placeholder="name@example.com"
                        required={!server}
                        maxLength={120}
                      />
                    </label>
                  </>
                )}
                <label className="label">
                  Branch
                  <select
                    name="branch"
                    className="input"
                    defaultValue={modal === 'access' ? target?.branch : branch || team.branches[0]}
                  >
                    {server && <option value="">{team.branches.length ? 'No branch' : 'No branches yet'}</option>}
                    {team.branches.map((b) => (
                      <option key={b}>{b}</option>
                    ))}
                  </select>
                </label>
                <label className="label">
                  {server ? 'Department (optional)' : 'Department'}
                  <input
                    className="input"
                    name="department"
                    required={!server}
                    defaultValue={modal === 'access' ? target?.department : server ? '' : 'Operations'}
                    maxLength={40}
                  />
                </label>
                <label className="label">
                  Role
                  <select
                    name="role"
                    className="input"
                    defaultValue={modal === 'access' ? target?.role : 'Staff'}
                  >
                    <option>Staff</option>
                    <option>Viewer</option>
                    {server && <option>Supervisor</option>}
                  </select>
                </label>
              </>
            ) : modal === 'branch' ? (
              <label className="label">
                Branch name
                <input className="input" name="name" required maxLength={48} />
              </label>
            ) : (
              <>
                {server && target?.state === 'Invited' ? (
                  <p>Cancel the invitation for {target.name}? The link stops working.</p>
                ) : (
                  <p>
                    {server
                      ? 'Remove ' + target?.name + ' from the team? They lose access right away.'
                      : 'Revoke access for ' + target?.name + '? Their sample profile will be disabled.'}{' '}
                    Previous records and review history will remain available.
                  </p>
                )}
                {target && target.state !== 'Invited' && <RevokeHandover catalog={catalog} target={target} />}
              </>
            )}
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <footer>
              <button type="button" className="btn" onClick={() => show(null)}>
                Cancel
              </button>
              <button className={'btn primary' + (modal === 'revoke' ? ' danger' : '')} disabled={busy}>
                {modal === 'invite'
                  ? 'Create invitation'
                  : modal === 'branch'
                    ? 'Add branch'
                    : modal === 'access'
                      ? 'Save access'
                      : server && target?.state === 'Invited'
                        ? 'Cancel invitation'
                        : server
                          ? 'Remove member'
                          : 'Revoke access'}
              </button>
            </footer>
          </form>
        </Modal>
      )}
    </div>
  )
}

// Show the leaver's open work and choose who takes it over. Unchosen or out-of-branch work stays unassigned.
function RevokeHandover({ catalog, target }: { catalog: Catalog; target: Member }) {
  const work = openWork(catalog, target.name)
  const successors = eligibleSuccessors(catalog, target)
  if (!work.length) return <p className="muted">{target.name} has no open assigned work.</p>
  const names = work.slice(0, 5).map((e) => e.name)
  return (
    <>
      <p>
        {target.name} is assigned {work.length} open item{work.length === 1 ? '' : 's'}: {names.join(', ')}
        {work.length > 5 ? ' and ' + (work.length - 5) + ' more' : ''}.
      </p>
      <label className="label">
        Hand open work to
        <select className="input" name="successor" defaultValue="">
          <option value="">Unassigned queue (assign later)</option>
          {successors.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} · {m.role} · {m.branch || 'All branches'}
            </option>
          ))}
        </select>
      </label>
      <small className="muted">
        Items in a branch the chosen person cannot work in stay unassigned. Each item keeps a record of the
        handover.
      </small>
    </>
  )
}

// Comments on a team collection: anyone who can open it may write while the
// owner has comments on. People delete their own; the owner deletes any.
export function Comments({
  group,
  api,
  start,
}: {
  group: Collection
  api: CollectionComments
  start?: CollectionComment[]
}) {
  const [rows, show] = useState(start)
  const [text, write] = useState('')
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const failure = (e: unknown) => (e instanceof Error ? e.message : 'Could not reach the comments. Try again.')
  useEffect(() => {
    let live = true
    api
      .list(group.id)
      .then((r) => live && show(r.comments))
      .catch((e) => live && warn(failure(e)))
    return () => {
      live = false
    }
  }, [api, group.id])
  async function act(work: () => Promise<void>) {
    if (busy) return
    wait(true)
    warn('')
    try {
      await work()
    } catch (e) {
      warn(failure(e))
    } finally {
      wait(false)
    }
  }
  const on = !!group.listed && !!group.commentsEnabled
  if (!on && !rows?.length && !error) return null
  return (
    <section className="tm-comments" aria-label="Comments">
      <h3>Comments{rows ? ' (' + rows.length + ')' : ''}</h3>
      {!rows && !error && <small>Loading comments…</small>}
      {rows?.length === 0 && <small>No comments yet.</small>}
      {rows?.map((c) => (
        <div key={c.id} className="tm-row">
          <div>
            <strong>{c.authorName}</strong>{' '}
            <small>
              <time dateTime={c.createdAt}>
                {new Date(c.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
              </time>
            </small>
            <p>{c.body}</p>
          </div>
          {c.canDelete && (
            <button
              type="button"
              className="text-btn danger"
              disabled={busy}
              aria-label={'Delete comment by ' + c.authorName}
              onClick={() =>
                act(async () => {
                  await api.remove(group.id, c.id)
                  show((all) => all?.filter((x) => x.id !== c.id))
                })
              }
            >
              Delete
            </button>
          )}
        </div>
      ))}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {on ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const body = text.trim()
            if (!body) return
            act(async () => {
              const made = await api.add(group.id, body)
              show((all) => [...(all ?? []), made])
              write('')
            })
          }}
        >
          <label className="label">
            Add a comment
            <textarea
              className="input"
              rows={2}
              maxLength={2000}
              value={text}
              onChange={(e) => write(e.target.value)}
            />
          </label>
          <button className="btn" disabled={busy || !text.trim()}>
            Post comment
          </button>
        </form>
      ) : (
        <small>The owner has turned comments off. Earlier comments stay readable.</small>
      )}
    </section>
  )
}

function CollectionSheet({
  catalog,
  update,
  group,
  close,
  comments,
}: Props & { group: Collection; close: () => void; comments?: CollectionComments }) {
  const { busy, error, run } = useAction(update)
  const [query, search] = useState('')
  const [selected, pick] = useState('')
  const [ask, confirm] = useState(false)
  const user = identity(catalog)
  const manage = ownsCollection(catalog, group)
  const canAdd = canAddTo(catalog, group)
  const publicRows = publishedTools(catalog, group)
  const candidates = catalog.entries
    .filter(
      (e): e is Tool =>
        e.kind === 'tool' &&
        e.workspace === group.workspace &&
        !e.deleted &&
        !e.collections.includes(group.id) &&
        canEdit(catalog, e),
    )
    .filter((e) => matches(e.name + ' ' + e.category, query))
    .sort((a, b) => a.name.localeCompare(b.name))
  const chosen = candidates.find((e) => e.id === selected)
  const shareUrl = group.shareId ? '#/collection-preview/' + group.shareId : ''
  return (
    <Modal title={group.name} close={close}>
      <div className="tm-form">
        <div className="tm-note">
          <Eye size={18} />
          <span>
            Recipients see the tool names and categories below. Notes, files, records and billing details
            stay hidden.
          </span>
        </div>
        {manage && catalog.team && (
          <fieldset className="tm-settings">
            <legend>Team access</legend>
            {(
              [
                ['List in team Explore', !!group.listed, 'List', 'Unlist', false],
                [
                  'Others can add tools',
                  !!group.allowContributions,
                  'Allow adding',
                  'Stop adding',
                  !group.listed,
                ],
                ...(comments
                  ? ([
                      [
                        'Others can comment',
                        !!group.commentsEnabled,
                        'Allow comments',
                        'Stop comments',
                        !group.listed,
                      ],
                    ] as const)
                  : []),
              ] as const
            ).map(([label, checked, turnOn, turnOff, waiting]) => (
              <label key={label} className="tm-visibility">
                <input
                  type="checkbox"
                  disabled={busy || waiting}
                  checked={checked}
                  onChange={() =>
                    run(
                      () => changeCollection(catalog, group.id, checked ? turnOff : turnOn),
                      label + (checked ? ': off' : ': on'),
                    )
                  }
                />
                {label}
              </label>
            ))}
            <small>
              {group.listed
                ? 'Only you can rename or delete this collection, or remove tools from it.'
                : 'List the collection first to let others add' + (comments ? ' or comment.' : '.')}
            </small>
          </fieldset>
        )}
        {enabled.sharing && group.shared && shareUrl && manage && (
          <div className="tm-line">
            <a className="text-btn" href={shareUrl}>
              {enabled.demo ? 'Preview local link' : 'Preview link'}
            </a>
            {manage && (
              <button
                className="text-btn danger"
                disabled={busy}
                onClick={() => run(() => changeCollection(catalog, group.id, 'Revoke'), 'Link revoked')}
              >
                Revoke link
              </button>
            )}
          </div>
        )}
        {manage &&
          enabled.sharing &&
          !group.shared &&
          (!ask ? (
            <button className="btn" disabled={busy} onClick={() => confirm(true)}>
              <Link2 />
              {enabled.demo ? 'Create local link' : 'Create read-only link'}
            </button>
          ) : (
            <div className="tm-confirm">
              <p>
                {enabled.demo ? 'Anyone using this browser with the link' : 'Anyone with the link, signed in or not,'} can see the collection’s tool names and
                categories, including future additions.
              </p>
              <div className="tm-actions">
                <button className="btn" onClick={() => confirm(false)}>
                  Cancel
                </button>
                <button
                  className="btn primary"
                  disabled={busy}
                  onClick={() =>
                    run(
                      () => changeCollection(catalog, group.id, 'Share'),
                      enabled.demo ? 'Created local link' : 'Created read-only link',
                      () => confirm(false),
                    )
                  }
                >
                  Enable link
                </button>
              </div>
            </div>
          ))}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div>
          <h3>Included tools ({publicRows.length})</h3>
          {publicRows.length === 0 && <small>This collection has no available tools.</small>}
          {publicRows.map((tool) => {
            const mine = group.contributions?.some((x) => x.tool === tool.id && x.by === user.id)
            return (
              <div key={tool.id} className="tm-row">
                <div>
                  <strong>{tool.name}</strong>
                  <small>
                    {tool.category || 'Uncategorized'}
                    {mine ? ' · Your contribution' : ''}
                  </small>
                </div>
                {manage && (
                  <button
                    className="text-btn danger"
                    disabled={busy}
                    aria-label={'Remove ' + tool.name}
                    onClick={() =>
                      run(
                        () => changeCollection(catalog, group.id, 'Remove', tool.id),
                        'Removed ' + tool.name + ' from ' + group.name,
                      )
                    }
                  >
                    Remove
                  </button>
                )}
              </div>
            )
          })}
        </div>
        {canAdd && (
          <>
            <h3>{manage ? 'Add a tool' : 'Contribute a tool'}</h3>
            <input
              className="input"
              aria-label="Find a tool to contribute"
              placeholder="Search by name or category"
              type="search"
              value={query}
              onChange={(e) => {
                search(e.target.value)
                pick('')
              }}
            />
            <select
              className="input"
              value={selected}
              onChange={(e) => pick(e.target.value)}
              aria-label="Available tools"
            >
              <option value="">
                {candidates.length ? 'Choose a tool (' + candidates.length + ')' : 'No matching tools'}
              </option>
              {candidates.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} · {e.category || 'Uncategorized'}
                </option>
              ))}
            </select>
            {chosen && (
              <small>
                Share “{chosen.name}” and its category with{' '}
                {group.listed ? 'the team' : 'this collection'}
                {group.shared ? (enabled.demo ? ' and anyone using the local link' : ' and anyone with the link') : ''}.{' '}
                {manage
                  ? 'Removing it later keeps the tool in your workspace.'
                  : 'Only the collection’s owner can remove it later.'}
              </small>
            )}
            <button
              className="btn primary"
              disabled={busy || !chosen}
              onClick={() =>
                chosen &&
                run(
                  () => changeCollection(catalog, group.id, 'Add', chosen.id),
                  'Added ' + chosen.name + ' to ' + group.name,
                  () => {
                    pick('')
                    search('')
                  },
                )
              }
            >
              <Plus />
              Add to collection
            </button>
          </>
        )}
        {!canAdd && (
          <small>
            {user.role === 'Viewer'
              ? 'Viewers can look at collections but not add to them.'
              : 'Only the owner can change this collection. They have not opened it for others to add tools.'}
          </small>
        )}
        {comments && catalog.team && <Comments key={group.id} group={group} api={comments} />}
      </div>
    </Modal>
  )
}

export function Explore({
  catalog,
  update,
  comments = collectionComments(),
}: Props & { comments?: CollectionComments }) {
  const [selected, pick] = useState('')
  const [query, search] = useState('')
  const [mine, onlyMine] = useState(false)
  const [manage, showPrivate] = useState(false)
  const user = identity(catalog)
  const manager = user.role === 'Supervisor'
  const groups = catalog.collections.filter(
    (g) =>
      (!catalog.team || g.listed || (manager && manage)) &&
      (!mine ||
        g.contributions?.some(
          (x) =>
            x.by === user.id &&
            catalog.entries.some((e) => e.id === x.tool && !e.deleted && e.collections.includes(g.id)),
        )),
  )
  const q = query.trim()
  const matching = groups.filter(
    (g) =>
      !q ||
      matches(g.name, q) ||
      publishedTools(catalog, g).some((x) => matches(x.name + ' ' + x.category, q)),
  )
  const current = catalog.collections.find((g) => g.id === selected && (manager || g.listed))
  return (
    <div className="tm-area">
      <div className="tm-line">
        <label className="tm-search">
          <Search size={18} />
          <input
            type="search"
            aria-label="Find collections or tools"
            placeholder="Find collections or tools"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <div className="tm-actions">
          {catalog.team && manager && (
            <button className="btn" aria-pressed={manage} onClick={() => showPrivate(!manage)}>
              <LockKeyhole />
              {manage ? 'Hide unlisted' : 'Include unlisted'}
            </button>
          )}
          {user.role !== 'Viewer' && (
            <button className="btn" aria-pressed={mine} onClick={() => onlyMine(!mine)}>
              <UserRoundCheck />
              My contributions
            </button>
          )}
        </div>
      </div>
      <small>
        {catalog.team
          ? 'Explore the team’s shared tools.'
          : 'Browse collections from your personal workspace.'}{' '}
        Only tool names and categories appear in a recipient preview.
      </small>
      <div className="tm-groups">
        {matching.map((g) => {
          const tools = publishedTools(catalog, g)
          return (
            <button className="panel tm-group" key={g.id} onClick={() => pick(g.id)}>
              <span className="tm-line">
                <span className="tm-folder" style={{ backgroundColor: g.color + '15' }}>
                  <Folder color={g.color} fill={g.color + '30'} size={26} />
                </span>
                <span className="tm-actions">
                  {g.shared && (
                    <span className="tm-pill">
                      <Link2 size={14} /> Link
                    </span>
                  )}
                  {catalog.team && (
                    <span className="tm-pill">
                      {g.listed ? <Users size={14} /> : <LockKeyhole size={14} />}
                      {g.listed ? 'Team' : 'Unlisted'}
                    </span>
                  )}
                </span>
              </span>
              <span className="tm-group-name">{g.name}</span>
              <small>
                {tools.length} {tools.length === 1 ? 'tool' : 'tools'}
                {tools.length
                  ? ' · ' +
                    tools
                      .slice(0, 3)
                      .map((t) => t.name)
                      .join(', ')
                  : ''}
                {tools.length > 3 ? ' and ' + (tools.length - 3) + ' more' : ''}
              </small>
              <span className="tm-line">
                <span className="text-btn">
                  {canAddTo(catalog, g) ? 'Preview and contribute' : 'Preview'}
                </span>
                <Eye size={18} />
              </span>
            </button>
          )
        })}
      </div>
      {!matching.length && (
        <div className="panel tm-empty">
          <Folder size={30} />
          <h2>No collections found</h2>
          {query || mine ? (
            <button
              className="text-btn"
              onClick={() => {
                search('')
                onlyMine(false)
              }}
            >
              Clear filters
            </button>
          ) : (
            <small>
              {catalog.team && manager && !manage
                ? 'Include unlisted collections to make one available to your team.'
                : manager
                  ? 'Create a collection in the sidebar.'
                  : 'Your supervisor can list a collection in Explore.'}
            </small>
          )}
        </div>
      )}
      {current && (
        <CollectionSheet
          key={current.id}
          catalog={catalog}
          update={update}
          group={current}
          comments={comments}
          close={() => pick('')}
        />
      )}
    </div>
  )
}
