import { useState, useEffect } from 'react'
import {
  Download,
  CircleOff,
  Monitor,
  CloudOff,
  LockKeyhole,
  CalendarCheck2,
  FileCheck2,
  CalendarDays,
  Wrench,
  ShieldCheck,
  LibraryBig,
  ClipboardList,
  UserRound,
  Building2,
  Clock3,
} from 'lucide-react'
import { type State, bytes, when } from '../lib/types'
import { downloadVersion, visible } from '../lib/model'
import {
  type SignInOptions,
  accessLobbyPath,
  accountsEnabled,
  refusalMessage,
  signIn,
  signInOptions,
  signUp,
} from '../lib/account'
import { Brand, Modal } from './Kit'
import Viewer from './Viewer'
import { HomeHeading, HomeStory } from './PublicPages'
import { wording } from '../lib/publicPages'
import './public.css'

type Section =
  | 'Sign in'
  | 'Create account'
  | 'Privacy and storage'
  | 'Personal workspace'
  | 'How it works'
  | 'Return to Tool Tracker'
  | 'Session expired'
  | 'Recover access'
  | 'Recovery preview'
const week = [
  { name: 'Figma', note: 'Professional · 4 seats', cost: 'GHS 680', key: 'figma', offset: 1 },
  {
    name: 'Generator service',
    note: 'Workshop · Maintenance',
    cost: 'Inspection',
    key: 'service',
    offset: 3,
  },
  { name: 'Notion', note: 'Plus · 4 seats', cost: 'GHS 460', key: 'notion', offset: 5 },
]

function WeekPreview() {
  const [offset, setOffset] = useState<number>()
  const [start] = useState(() => new Date())
  const dates = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start)
    d.setDate(start.getDate() + i)
    return d
  })
  const short = (date: Date) => date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  const weekday = (date: Date) => date.toLocaleDateString('en-GB', { weekday: 'short' })
  const rows = week.filter((x) => offset === undefined || x.offset === offset)
  return (
    <section className="tt-week" aria-label="Try the sample calendar">
      <div className="tt-week-paper">
        <div className="tt-week-heading">
          <CalendarDays size={21} />
          <h2>Week ahead</h2>
          <span>
            {short(dates[0])} – {short(dates[6])}
          </span>
        </div>
        <div className="tt-week-days">
          {dates.map((d, i) => {
            const due = week.some((x) => x.offset === i)
            return (
              <button
                key={i}
                type="button"
                aria-label={weekday(d) + ' ' + short(d) + (due ? ', one item due' : ', nothing due')}
                aria-pressed={offset === i}
                className={due ? 'has-due' : ''}
                onClick={() => setOffset(i === offset ? undefined : i)}
              >
                <span>{weekday(d)}</span>
                <b>{d.getDate()}</b>
              </button>
            )
          })}
        </div>
        <div className="tt-week-label">
          <span>{offset === undefined ? 'Coming up' : short(dates[offset])}</span>
          {offset === undefined ? (
            <span>3 items</span>
          ) : (
            <button className="text-btn" onClick={() => setOffset(undefined)}>
              Show week
            </button>
          )}
        </div>
        <div className="tt-week-items" aria-live="polite">
          {rows.map((x) => (
            <div key={x.key}>
              {x.key === 'service' ? (
                <span className="tt-week-service">
                  <Wrench size={20} />
                </span>
              ) : (
                <img src={'/brands/' + x.key + '.svg'} width="30" height="30" alt="" />
              )}
              <div>
                <b>{x.name}</b>
                <small>{x.note}</small>
              </div>
              <div>
                <b>{x.cost}</b>
                <small>{short(dates[x.offset])}</small>
              </div>
            </div>
          ))}
          {!rows.length && <p>Nothing due on {short(dates[offset!])}.</p>}
        </div>
      </div>
    </section>
  )
}

const guides = [
  {
    label: 'Organize your tools',
    text: 'Find the software each department uses and see which licences need attention.',
    icon: LibraryBig,
  },
  {
    label: 'Plan for payments',
    text: 'Compare upcoming renewals with past payments, one currency at a time.',
    icon: CalendarCheck2,
  },
  {
    label: 'Build a service history',
    text: 'Create a form for each visit, add parts and see what each job cost.',
    icon: ClipboardList,
  },
]

// Every way in that this server offers. Which ones is the server's choice, so
// the form waits for it rather than showing a field that can't work.
function SignInChoices({
  create,
  refused,
  done,
  other,
}: {
  create: boolean
  refused?: string
  done: () => void
  other: () => void
}) {
  const [options, setOptions] = useState<SignInOptions>()
  const [error, warn] = useState('')
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let current = true
    warn('')
    signInOptions().then(
      (next) => current && setOptions(next),
      (e) => current && warn(e instanceof Error ? e.message : 'Something went wrong. Please try again.'),
    )
    return () => {
      current = false
    }
  }, [attempt])
  if (!options)
    return error ? (
      <div className="tt-account-form">
        <p className="tt-account-error" role="alert">
          {error}
        </p>
        <button className="btn wide" type="button" onClick={() => retry((n) => n + 1)}>
          Try again
        </button>
      </div>
    ) : (
      <p role="status">Loading sign-in…</p>
    )
  const step = refused === 'ended' ? 'again' : create ? 'create' : undefined
  return (
    <>
      {options.accessLobby && (
        <div className="tt-account-form">
          <div className="tt-access-icon">
            <ShieldCheck />
          </div>
          <h3>{create ? 'Create your account' : 'Sign in to Tool Tracker'}</h3>
          {refused && (
            <p className="tt-account-error" role="alert">
              {refusalMessage(refused, options.passwords)}{' '}
              {refused === 'unverified' && options.web && (
                <a href={options.web + '/verify-email'}>Verify your email</a>
              )}
            </p>
          )}
          <a className="btn primary wide" href={accessLobbyPath(step)}>
            {create ? 'Create account with AccessLobby' : 'Continue with AccessLobby'}
          </a>
          <small>
            AccessLobby keeps your password and helps you if you forget it. One account works in every
            connected app.
          </small>
          {!options.passwords && (
            <button type="button" className="text-btn tt-access-back" onClick={other}>
              {create ? 'Already have an account? Sign in' : 'New here? Create an account'}
            </button>
          )}
        </div>
      )}
      {options.accessLobby && options.passwords && (
        <p className="tt-account-or">Or use a Tool Tracker password</p>
      )}
      {options.passwords && (
        <AccountForm create={create} done={done} other={other} plain={options.accessLobby} />
      )}
    </>
  )
}

// Where a person's account is kept and how to leave a shared device, which
// depend on the ways in this server offers.
function AccountPrivacy({ part }: { part: 'account' | 'device' }) {
  const [options, setOptions] = useState<SignInOptions>()
  useEffect(() => {
    signInOptions().then(setOptions, () => {})
  }, [])
  if (part === 'account')
    return (
      <>
        {options?.accessLobby && 'AccessLobby keeps your password and gives us your name and email. '}
        {options?.passwords &&
          'A Tool Tracker password is stored only in a scrambled form that can’t be read back. '}
      </>
    )
  return options?.accessLobby ? (
    <>
      On a shared device, choose Sign out of all connected apps. Sign out alone leaves AccessLobby signed in,
      so the next person could open your account.{' '}
    </>
  ) : (
    <>Sign out when you share a device. </>
  )
}

// Email and password sign-in for server builds. The API sets the session
// cookie; nothing about the password is kept in the browser.
function AccountForm({
  create,
  done,
  other,
  plain,
}: {
  create: boolean
  done: () => void
  other: () => void
  // Under another way in, which already has the icon and heading.
  plain: boolean
}) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [pending, wait] = useState(false)
  const [error, warn] = useState('')
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (pending) return
    wait(true)
    warn('')
    try {
      if (create) await signUp(name, email, password)
      else await signIn(email, password)
      done()
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Something went wrong. Please try again.')
    } finally {
      wait(false)
    }
  }
  return (
    <form className="tt-account-form" onSubmit={submit} noValidate>
      {!plain && (
        <>
          <div className="tt-access-icon">
            <LockKeyhole />
          </div>
          <h3>{create ? 'Create your account' : 'Sign in to Tool Tracker'}</h3>
        </>
      )}
      {create && (
        <label className="label">
          Name
          <input
            className="input"
            autoComplete="name"
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </label>
      )}
      <label className="label">
        Email
        <input
          className="input"
          type="email"
          autoComplete="email"
          maxLength={254}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </label>
      <label className="label">
        Password
        <input
          className="input"
          type="password"
          autoComplete={create ? 'new-password' : 'current-password'}
          minLength={create ? 8 : undefined}
          maxLength={128}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
      </label>
      {create && <small>Use at least 8 characters.</small>}
      {error && (
        <p className="tt-account-error" role="alert">
          {error}
        </p>
      )}
      <button
        className={plain ? 'btn wide' : 'btn primary wide'}
        type="submit"
        disabled={pending || !email || !password}
      >
        {pending ? 'Please wait…' : create ? 'Create account' : 'Sign in'}
      </button>
      <button type="button" className="text-btn tt-access-back" onClick={other}>
        {create ? 'Already have an account? Sign in' : 'New here? Create an account'}
      </button>
    </form>
  )
}

export function Entry({
  enter,
  start,
  personalStarted = false,
  refused,
  invited = false,
}: {
  enter: () => void
  // Opened from an invitation link.
  invited?: boolean
  // Why AccessLobby sent the person back without signing them in.
  refused?: string
  start?: () => void | Promise<void>
  personalStarted?: boolean
}) {
  const [section, show] = useState<Section | undefined>(refused ? 'Sign in' : undefined)
  const accounts = accountsEnabled()
  // The demonstration build keeps its own words.
  const home = accounts ? wording?.home : undefined
  const [pending, wait] = useState(false)
  const [error, warn] = useState('')
  function close() {
    if (!pending) {
      show(undefined)
      warn('')
    }
  }
  // The page explains itself once it has its approved wording. Addresses with
  // # belong to the app, so this moves there without one.
  function explain() {
    const steps = document.querySelector<HTMLElement>('[data-part="steps"] h2')
    if (!steps) return show('How it works')
    steps.scrollIntoView({ block: 'start' })
    steps.focus({ preventScroll: true })
  }
  async function begin() {
    if (!start || pending) return
    wait(true)
    warn('')
    try {
      await start()
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Could not open your workspace. Please try again.')
    } finally {
      wait(false)
    }
  }
  const personalLabel = personalStarted ? 'Open personal workspace' : 'Start a personal workspace'
  return (
    <main className="tt-public">
      <header className="tt-public-head">
        <Brand />
        <nav aria-label="About Tool Tracker">
          <button onClick={explain}>How it works</button>
          <button onClick={() => show('Privacy and storage')}>Privacy</button>
          {home && <a href="/security">Security</a>}
          <button className="btn" onClick={() => show('Sign in')}>
            Sign in
          </button>
        </nav>
      </header>
      <div className="tt-public-hero">
        <div className="tt-public-copy">
          <HomeHeading lines={home?.heading ?? ['Track your tools.', 'Know what’s due.']} />
          <p>
            {home?.intro ??
              'Bring subscriptions, expenses and service records together. See the next payment and what you paid last time.'}
          </p>
          {invited && (
            <p className="tt-invited" role="status">
              <Building2 size={20} />
              You’re invited to join a team. Create an account or sign in to accept. If that
              continues in another tab, open your invitation link again there.
            </p>
          )}
          <div className="tt-public-actions">
            {accounts ? (
              <button className="btn primary" onClick={() => show('Create account')}>
                <UserRound /> {home?.action ?? 'Create a free account'}
              </button>
            ) : (
              <button className="btn primary" onClick={enter}>
                <Building2 /> Explore the workspace
              </button>
            )}
            {!accounts && start && (
              <button className="text-btn" onClick={() => show('Personal workspace')}>
                {personalLabel}
              </button>
            )}
          </div>
          <small>{accounts ? 'Already registered? Choose Sign in.' : 'Local demo · Changes stay in this browser'}</small>
        </div>
        <WeekPreview />
      </div>
      {home ? (
        <HomeStory home={home} />
      ) : (
        <div className="tt-public-guides">
          {guides.map(({ label, text, icon: Icon }) => (
            <section key={label}>
              <Icon size={24} />
              <h2>{label}</h2>
              <p>{text}</p>
            </section>
          ))}
        </div>
      )}
      <footer className="tt-public-foot">
        <small>{accounts ? 'Tool Tracker' : 'Tool Tracker v0.3'}</small>
        <button className="text-btn" onClick={explain}>
          How it works
        </button>
        <button className="text-btn" onClick={() => show('Privacy and storage')}>
          Privacy
        </button>
        {home && (
          <a className="text-btn" href="/security">
            Security
          </a>
        )}
      </footer>
      {section && (
        <Modal key={section} title={section} close={close} styleName="tt-access">
          {accounts && (section === 'Sign in' || section === 'Create account') && (
            <SignInChoices
              key={section}
              create={section === 'Create account'}
              refused={section === 'Sign in' ? refused : undefined}
              done={enter}
              other={() => show(section === 'Sign in' ? 'Create account' : 'Sign in')}
            />
          )}
          {!accounts && section === 'Sign in' && (
            <>
              <div className="tt-access-icon">
                <LockKeyhole />
              </div>
              <h3>AccessLobby preview</h3>
              <p>
                Try the sign-in flow with a sample identity. This browser demo uses no passwords and
                opens no external accounts.
              </p>
              <button className="btn primary wide" onClick={() => show('Return to Tool Tracker')}>
                <UserRound />
                Continue with sample profile
              </button>
              <div className="tt-access-links">
                <button className="text-btn" onClick={() => show('Recover access')}>
                  Recover access
                </button>
                <button className="text-btn" onClick={() => show('Session expired')}>
                  Preview expired session
                </button>
              </div>
            </>
          )}
          {section === 'Return to Tool Tracker' && (
            <>
              <div className="tt-access-icon">
                <ShieldCheck />
              </div>
              <h3>Sample profile selected</h3>
              <p>
                Return to the workspace saved on this device. You can switch between the team and
                personal views from the workspace menu.
              </p>
              <button className="btn primary wide" onClick={enter}>
                Open Tool Tracker
              </button>
              <button className="text-btn tt-access-back" onClick={() => show('Sign in')}>
                Back to sign in
              </button>
            </>
          )}
          {section === 'Recover access' && (
            <>
              <div className="tt-access-icon">
                <ShieldCheck />
              </div>
              <h3>Verify your identity in AccessLobby</h3>
              <p>
                In a connected account, AccessLobby handles recovery using a verified contact. Try the
                next step using the sample identity.
              </p>
              <button className="btn primary wide" onClick={() => show('Recovery preview')}>
                Simulate verification
              </button>
              <button className="text-btn tt-access-back" onClick={() => show('Sign in')}>
                Back to sign in
              </button>
            </>
          )}
          {section === 'Recovery preview' && (
            <>
              <div className="tt-access-icon">
                <FileCheck2 />
              </div>
              <h3>Sample verification complete</h3>
              <p>
                Sign in again to return to the workspace. This preview sends no code and changes no
                account credentials.
              </p>
              <button className="btn primary wide" onClick={() => show('Sign in')}>
                Sign in again
              </button>
            </>
          )}
          {section === 'Session expired' && (
            <>
              <div className="tt-access-icon">
                <Clock3 />
              </div>
              <h3>Sign in again to resume</h3>
              <p>
                Your saved changes are still in this browser. An expired session would require a fresh
                check by AccessLobby.
              </p>
              <button className="btn primary wide" onClick={() => show('Sign in')}>
                Restart sample sign-in
              </button>
            </>
          )}
          {section === 'Personal workspace' && (
            <>
              <div className="tt-access-icon">
                <UserRound />
              </div>
              <h3>
                {personalStarted ? 'Return to your saved records' : 'Start with a blank workspace'}
              </h3>
              <p>
                Choose a starter template for an expense or a service visit, or design your own. Switch
                back to the team sample whenever you like.
              </p>
              <p>Use fictional data. Anyone using this browser profile can reopen your records.</p>
              {error && (
                <p className="error" role="alert">
                  {error}
                </p>
              )}
              <button className="btn primary wide" disabled={pending} onClick={begin}>
                {pending ? 'Opening…' : personalLabel}
              </button>
            </>
          )}
          {accounts && section === 'How it works' && (
            <>
              <h3>Add what you use</h3>
              <p>
                Create an account, then add a tool or a subscription with its cost and next renewal. You
                can also import a CSV.
              </p>
              <h3>Keep the history</h3>
              <p>
                Record each payment and service visit. Tool Tracker works out what is still due and the
                next date. It never charges you or moves money.
              </p>
              <h3>Share the work</h3>
              <p>
                Start a team, invite people with a link and choose what each person can do. Supervisors
                approve records.
              </p>
              <button className="btn primary wide" onClick={() => show('Create account')}>
                <UserRound />
                {home?.action ?? 'Create a free account'}
              </button>
            </>
          )}
          {!accounts && section === 'How it works' && (
            <>
              <h3>Choose a starting point</h3>
              <p>
                Explore the team sample or use Personal for your own test records. Try adding a tool and
                linking a plan from its details.
              </p>
              <h3>Record a visit</h3>
              <p>
                Open Records and choose Equipment service. Add each part on its own line. Attach a test
                receipt and choose a next service date.
              </p>
              <h3>Find the next action</h3>
              <p>
                Open the calendar to see what’s due. Compare payment history with expected charges on
                Overview.
              </p>
              <button className="btn primary wide" onClick={enter}>
                <Monitor />
                Explore the workspace
              </button>
            </>
          )}
          {accounts && section === 'Privacy and storage' && (
            <>
              <div className="tt-access-icon">
                <ShieldCheck />
              </div>
              <h3>Where your information is kept</h3>
              <p>
                Your account and everything you save are kept on Tool Tracker’s server.{' '}
                <AccountPrivacy part="account" />
                Where you can attach files, they are kept in DonLoft, our file storage service.
              </p>
              <h3>Who can see it</h3>
              <p>
                Only you can open your personal workspace. In a team, supervisors see everything. Other
                members see their own branch and items that have no branch. Anyone with a collection’s
                share link can see its name and its tools’ names and categories until the link is turned
                off.
              </p>
              <h3>On this device</h3>
              <p>
                Appearance, saved views and your sign-in stay in this browser.{' '}
                <AccountPrivacy part="device" />
                Backup files you download are not encrypted, so keep them somewhere safe.
              </p>
              <button className="btn wide" onClick={close}>
                Close privacy information
              </button>
            </>
          )}
          {!accounts && section === 'Privacy and storage' && (
            <>
              <div className="tt-access-icon">
                <CloudOff />
              </div>
              <h3>Local review only</h3>
              <p>
                Records, attachments and settings stay in this browser profile. Anyone using the same
                profile can reopen them, even after sign-out. Use fictional data and non-sensitive files.
              </p>
              <p>
                AccessLobby, DonLoft, role changes and sharing are simulated. No invitations are
                delivered. Recording a payment moves no money.
              </p>
              <p>
                Clearing site data can erase your changes. A supervisor or personal user can download a
                workspace backup in Settings. Backup files are unencrypted.
              </p>
              <button className="btn wide" onClick={close}>
                Close privacy information
              </button>
            </>
          )}
        </Modal>
      )}
    </main>
  )
}

export function Recipient({ data, token }: { data: State; token: string }) {
  const x = visible(data.items, false).find((x) => x.link?.key === token)
  const v = x?.versions.find((v) => v.id === x.link?.version)
  const [now, set] = useState(Date.now),
    [msg, say] = useState('')
  useEffect(() => {
    const timer = setInterval(() => set(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  return (
    <main className="recipient">
      <header>
        <Brand />
        <a className="btn" href="#/welcome">
          About Tool Tracker
        </a>
      </header>
      {!x || !v || !x.link || x.link.expires <= now ? (
        <div className="empty">
          <CircleOff />
          <h1>Link unavailable</h1>
          <p>This local link has expired, was revoked or belongs to another browser.</p>
        </div>
      ) : (
        <>
          <div className="receiver-info">
            <div>
              <h1>{x.name}</h1>
              <p>
                Version {x.versions.length - x.versions.indexOf(v)} · {bytes(v.size)} · Expires{' '}
                {when(x.link.expires)}
              </p>
            </div>
            {x.link.download && (
              <button
                className="btn primary"
                onClick={() => {
                  if (x.link!.expires > Date.now())
                    downloadVersion(v, x.name).catch((e) => say(e.message))
                }}
              >
                <Download />
                Download
              </button>
            )}
          </div>
          {msg && <p role="alert">{msg}</p>}
          <div className="shared-stage">
            <Viewer version={v} name={x.name} />
          </div>
          <p>
            Recipient preview · This link works only in the browser profile that created it. Viewers may
            still capture what they see.
          </p>
        </>
      )}
    </main>
  )
}
