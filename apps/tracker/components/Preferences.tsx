import { useState, useEffect } from 'react'
import {
  Sun,
  Moon,
  Monitor,
  HelpCircle,
  UserRound,
  Blocks,
  ShieldCheck,
  FileText,
  Network,
  Microscope,
  Search,
  Lightbulb,
  Download,
  CheckCircle2,
  Mail,
} from 'lucide-react'
import { Modal } from './Kit'
import { type DeletionControl, DeletionSettings } from './AccountDeletion'
import { SignInSettings } from './SignInSettings'
import { EmailDefaultsForm } from './ReminderEmails'
import { enabled } from '../lib/features'
import { spaces } from '../lib/seed'
import type { Workspace } from '../lib/types'
import type { Entry } from '../lib/tracker'
import type { Member } from '../lib/team'
import './public.css'

type Theme = 'light' | 'dark' | 'system'
type Page = 'Profile' | 'Reminders' | 'Connections' | 'Help'
type Prefs = {
  // Who is signed in, in real-user builds.
  person?: Member
  // Asking to have the account deleted, in real-user builds.
  deletion?: DeletionControl
  workspace: Workspace
  close: () => void
  rows?: Entry[]
  go?: (path: string) => void
  notify: (message: string) => void
  section?: Page
}
const pages = [
  ['Profile', UserRound],
  ['Reminders', Mail],
  ['Connections', Blocks],
  ['Help', HelpCircle],
] as const
const appearances = [
  ['light', Sun, 'Light'],
  ['dark', Moon, 'Dark'],
  ['system', Monitor, 'System'],
] as const

function read(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function savedAppearance(): Theme {
  const value = read('tt03-theme')
  return value === 'light' || value === 'dark' ? value : 'system'
}
export function applyTheme(theme: Theme = savedAppearance()) {
  if (typeof window === 'undefined') return
  const dark =
    theme === 'dark' ||
    (theme === 'system' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
}
export function useAppearance() {
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-color-scheme: dark)')
    const apply = () => applyTheme()
    const onSave = (event: StorageEvent) => {
      if (!event.key || event.key === 'tt03-theme') apply()
    }
    apply()
    query?.addEventListener?.('change', apply)
    window.addEventListener('storage', onSave)
    return () => {
      query?.removeEventListener?.('change', apply)
      window.removeEventListener('storage', onSave)
    }
  }, [])
}

export function Preferences({ workspace, close, notify, person, deletion, section = 'Profile', rows = [], go }: Prefs) {
  const [page, setPage] = useState<Page>(section)
  const [name, setName] = useState(() => (enabled.demo ? read('tt03-name') || 'Alex Morgan' : (person?.name ?? '')))
  const [theme, setTheme] = useState(savedAppearance)
  const [error, warn] = useState('')
  const active = rows.filter((x) => x.workspace === workspace && !x.deleted)
  function visit(path: string) {
    close()
    go?.(path)
  }
  function save() {
    if (enabled.demo && !name.trim()) return warn('Enter a display name.')
    try {
      if (enabled.demo) localStorage.setItem('tt03-name', name.trim())
      localStorage.setItem('tt03-theme', theme)
      applyTheme(theme)
      close()
      notify('Preferences saved in this browser')
    } catch {
      warn('Your browser could not save these settings. Check available storage.')
    }
  }
  return (
    <Modal title="Preferences" close={close} styleName="tt-prefs">
      <nav className="tt-prefs-tabs" aria-label="Preferences">
        {pages.filter(([label]) => label !== 'Connections' || enabled.connections).map(([label, Icon]) => (
          <button key={label} aria-pressed={page === label} onClick={() => setPage(label)}>
            <Icon size={17} />
            {label}
          </button>
        ))}
      </nav>
      {page === 'Profile' && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            save()
          }}
        >
          <div className="tt-prefs-me">
            <span aria-hidden>
              {name
                .trim()
                .split(/\s+/)
                .map((n) => n[0])
                .slice(0, 2)
                .join('')
                .toUpperCase() || '?'}
            </span>
            <div>
              <b>{enabled.demo ? spaces[workspace] : name}</b>
              <small>
                {enabled.demo ? 'Local profile' : person?.email || spaces[workspace]} · {active.length} {active.length === 1 ? 'entry' : 'entries'}
              </small>
            </div>
          </div>
          {enabled.demo && (
            <>
              <label className="label">
                Display name
                <input
                  className="input"
                  maxLength={48}
                  autoComplete="off"
                  value={name}
                  onChange={(e) => {
                    warn('')
                    setName(e.target.value)
                  }}
                  required
                />
              </label>
              <small className="tt-prefs-tip">
                Use a sample name. This label applies to this browser and leaves team roles
                unchanged.
              </small>
            </>
          )}
          <fieldset className="tt-prefs-theme">
            <legend>Appearance</legend>
            <div>
              {appearances.map(([value, Icon, label]) => (
                <button
                  className="btn"
                  type="button"
                  key={value}
                  aria-pressed={value === theme}
                  onClick={() => setTheme(value)}
                >
                  <Icon />
                  {label}
                </button>
              ))}
            </div>
          </fieldset>
          <small>System follows the light or dark theme on your device.</small>
          {!enabled.demo && <SignInSettings notify={notify} />}
          {deletion && <DeletionSettings control={deletion} notify={notify} />}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <footer>
            <button className="btn" type="button" onClick={close}>
              Cancel
            </button>
            <button className="btn primary" type="submit">
              Save changes
            </button>
          </footer>
        </form>
      )}
      {page === 'Reminders' && <EmailDefaultsForm notify={notify} />}
      {page === 'Help' && <Help open={go ? visit : undefined} />}
      {page === 'Connections' && <Connections entries={active} open={go ? visit : undefined} />}
    </Modal>
  )
}
export default Preferences

const help = [
  [
    'Start with one tool',
    'Choose Tools, add the software you use and select its access type. Open the tool and link a subscription to track its cost and next renewal.',
    'tools',
    'Open tools',
  ],
  [
    'Record an expense',
    'Add a bill or import an expense CSV. Confirm the amount and date before completing a draft. Record a payment against the bill to update its balance and history.',
    'expenses',
    'Open expenses',
  ],
  [
    'Track a service visit',
    'Create a record with a template. Try Equipment service, add parts and set the next service date. Save a draft to return later or complete the record.',
    'records',
    'Open records',
  ],
  [
    'Find an upcoming commitment',
    'Compare your schedule with the amount actually paid. Recording a payment never charges an account.',
    'calendar',
    'Open calendar',
  ],
  [
    'Work with files',
    'Attach a non-sensitive test file from the editor. Open DonLoft to review its versions. Sharing and recipient links work within this browser profile only.',
    'files',
    'Open DonLoft',
  ],
  [
    'Find records quickly',
    'Press Ctrl or Command with K to search the workspace. Apply filters to narrow the results. Try a service part name as your search term.',
    '',
    '',
  ],
  [
    'Install and work offline',
    'Open this site once while connected. Use Install app or Add to Home Screen if available in your browser. After setup, try reopening offline on the same device. Keep separate copies of important files.',
    '',
    '',
  ],
  [
    'Use it like an app',
    'Use Install app or Add to Home Screen in your browser. You need a connection to see or change your items.',
    '',
    '',
  ],
  [
    'Protect local data',
    'The review stores files and records in this browser profile. Anyone with access to it can reopen the workspace, even after sign-out. Clearing site data can remove all changes. Use Settings → Backup and restore as a supervisor or personal user to download an unencrypted workspace copy. CSV reports contain selected details only.',
    '',
    '',
  ],
] as const
// Tips for parts a real-user build does not have yet, or that only describe
// the browser-only demo, are left out there.
const DEMO_ONLY = new Set(['Work with files', 'Protect local data', 'Install and work offline'])
const ACCOUNT_ONLY = new Set(['Use it like an app'])
function Help({ open }: { open?: (path: string) => void }) {
  const tips = help.filter(([title, , path]) => !(enabled.demo ? ACCOUNT_ONLY : DEMO_ONLY).has(title) && (!path || enabled.view(path)))
  return (
    <div className="tt-prefs-help">
      {tips.map(([title, description, path, action]) => (
        <details key={title}>
          <summary>{title}</summary>
          <p>{description}</p>
          {path && open && (
            <button className="text-btn" onClick={() => open(path)}>
              {action}
            </button>
          )}
        </details>
      ))}
    </div>
  )
}

const peers = [
  ['DonLoft', FileText, 'File versions'],
  ['AccessLobby', ShieldCheck, 'Sign-in'],
  ['POII', Network, 'Evidence'],
  ['ResearchFlow', Microscope, 'Observation'],
  ['MindMesh', Lightbulb, 'Suggestions'],
  ['SearchMesh', Search, 'Discovery'],
] as const
type Peer = (typeof peers)[number][0]
function savePreview(peer: Peer, packet: Record<string, unknown>) {
  const payload = new Blob(
    [JSON.stringify({ mode: 'local preview', destination: peer, ...packet }, null, 2)],
    { type: 'application/json' },
  )
  const url = URL.createObjectURL(payload)
  const link = document.createElement('a')
  link.href = url
  link.download = 'tracker-' + peer.toLowerCase() + '-preview.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
function Connections({ entries, open }: { entries: Entry[]; open?: (path: string) => void }) {
  const [peer, pick] = useState<Peer>('DonLoft')
  const candidates = peer === 'ResearchFlow' ? entries.filter((x) => x.kind === 'record') : entries
  const [selected, choose] = useState('')
  const row =
    candidates.find((x) => x.id === selected) ||
    candidates.find((x) => x.attachments.length) ||
    candidates[0]
  return (
    <>
      <p>
        Local previews only. No accounts are connected and no data leaves Tool Tracker through these
        actions.
      </p>
      <div className="tt-prefs-peers">
        {peers.map(([name, Icon, caption]) => (
          <button key={name} onClick={() => pick(name)} aria-pressed={peer === name}>
            <Icon size={19} />
            <span>
              {name}
              <small>{caption}</small>
            </span>
          </button>
        ))}
      </div>
      {peer === 'AccessLobby' ? (
        <div className="tt-peer-note">
          <h3>Preview sign-in</h3>
          <p>
            Sign out of the local sample, then choose Sign in on the welcome page to rehearse a return,
            recovery or expired session.
          </p>
          {open && (
            <button className="btn" onClick={() => open('welcome')}>
              Sign out of sample
            </button>
          )}
        </div>
      ) : row ? (
        <>
          <label className="label">
            {peer === 'ResearchFlow' ? 'Observation source' : 'Choose an entry'}
            <select className="input" value={row.id} onChange={(e) => choose(e.target.value)}>
              {candidates.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name} · {x.kind}
                </option>
              ))}
            </select>
          </label>
          <PeerPreview key={peer + row.id} peer={peer} row={row} open={open} />
        </>
      ) : (
        <p>
          {peer === 'ResearchFlow'
            ? 'Save a record to preview an observation.'
            : 'Add an entry to try this preview.'}
        </p>
      )}
    </>
  )
}

function PeerPreview({ peer, row, open }: { peer: Peer; row: Entry; open?: (path: string) => void }) {
  const [topic, setTopic] = useState('')
  const [category, include] = useState(false)
  const [ready, review] = useState(false)
  const [query, search] = useState('')
  const [proposal, suggest] = useState(false)
  const packet = {
    title: row.name,
    kind: row.kind,
    ...(category ? { category: row.category } : {}),
    ...(peer === 'ResearchFlow' && row.kind === 'record'
      ? { template: row.template.name, version: row.template.version, study: topic.trim() }
      : { purpose: topic.trim() }),
    updated: new Date(row.modified).toISOString(),
  }
  const count = row.attachments.length
  const pins = row.attachments.filter((k) => row.pins?.[k]).length
  const match = (row.name + ' ' + (category ? row.category : ''))
    .toLowerCase()
    .includes(query.trim().toLowerCase())
  return (
    <div className="tt-peer-note">
      {peer === 'DonLoft' ? (
        <>
          <h3>File evidence</h3>
          <p>
            {count
              ? count +
                ' attached ' +
                (count === 1 ? 'file' : 'files') +
                ' · ' +
                pins +
                ' pinned to a version.'
              : 'This entry has no attached files. Edit the entry to attach a sample receipt or document.'}
          </p>
          {open && (
            <button className="btn" onClick={() => open('files')}>
              Open DonLoft preview
            </button>
          )}
        </>
      ) : peer === 'MindMesh' ? (
        <>
          <h3>Suggested follow-up</h3>
          <p>Try a local rule using the entry type and attachment count. No AI request will be made.</p>
          {proposal ? (
            <p role="status">
              {row.kind === 'subscription'
                ? 'Check the ' +
                  row.cycle.toLowerCase() +
                  ' charge against the next bill for ' +
                  row.name +
                  '.'
                : row.kind === 'tool' && row.access === 'Subscription'
                  ? 'Review the linked plan for ' + row.name + ' before its next renewal.'
                  : count
                    ? 'Check the supporting file version before sharing ' + row.name + '.'
                    : 'Attach supporting evidence to ' + row.name + ' before review.'}
            </p>
          ) : (
            <button className="btn" onClick={() => suggest(true)}>
              Generate sample suggestion
            </button>
          )}
        </>
      ) : peer === 'SearchMesh' ? (
        <>
          <h3>Preview a search result</h3>
          <label className="tt-peer-toggle">
            <input type="checkbox" checked={category} onChange={(e) => include(e.target.checked)} />
            Search title and category
          </label>
          <input
            aria-label="Search preview"
            className="input"
            value={query}
            onChange={(e) => search(e.target.value)}
            placeholder="Search this entry"
          />
          <p role="status">
            {match
              ? row.name + (category && row.category ? ' · ' + row.category : '')
              : 'No matching title' + (category ? ' or category' : '') + '.'}
          </p>
        </>
      ) : (
        <>
          <h3>{peer === 'POII' ? 'Evidence summary' : 'Observation summary'}</h3>
          <label className="label">
            {peer === 'POII' ? 'Purpose' : 'Study reference'}
            <input
              className="input"
              value={topic}
              onChange={(e) => {
                setTopic(e.target.value)
                review(false)
              }}
              maxLength={120}
              placeholder={peer === 'POII' ? 'Quarterly review' : 'Service cycle study'}
            />
          </label>
          {row.category && (
            <label className="tt-peer-toggle">
              <input
                type="checkbox"
                checked={category}
                onChange={(e) => {
                  include(e.target.checked)
                  review(false)
                }}
              />
              Include category
            </label>
          )}
          {ready ? (
            <>
              <pre>{JSON.stringify(packet, null, 2)}</pre>
              <button className="btn" onClick={() => savePreview(peer, packet)}>
                <Download />
                Save local JSON
              </button>
            </>
          ) : (
            <button className="btn" disabled={!topic.trim()} onClick={() => review(true)}>
              <CheckCircle2 />
              Review fields
            </button>
          )}
          <small className="tt-prefs-tip">
            This preview omits file contents, field values and payments.
          </small>
        </>
      )}
    </div>
  )
}
