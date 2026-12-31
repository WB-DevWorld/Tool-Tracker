'use client'
import { enabled } from '../lib/features'
import { useState, useRef, useEffect } from 'react'
import { seed, spaces } from '../lib/seed'
import { type State, type Workspace, type Item, LIMIT, ROOT } from '../lib/types'
import { total } from '../lib/model'
import { lastingId, selectStore } from '../lib/store'
import {
  type Account,
  JOIN_KEY,
  accountsEnabled,
  arrival,
  currentAccount,
  keepSignedIn,
  loadFailure,
  mayKeepPage,
  refusalMessage,
  signOut,
} from '../lib/account'
import { Entry, Recipient } from '../components/Entry'
import Tracker, { CollectionPreview } from '../components/Tracker'
import { demoCatalog, resetStudio } from '../lib/demo'
import { useAppearance } from '../lib/appearance'
import { roleOf } from '../lib/team'
import { starterTemplates } from '../lib/starters'
import { fetchParts, later } from '../components/later'
import { watchCrashes } from '../lib/crash'
import { TEAM } from '../lib/early'
import { forgetPlaces, itemOpened, resumePlace } from '../lib/place'
import type { Catalog } from '../lib/tracker'
// Its rules shape every page, so it can't wait for the part it belongs to.
import '../components/workspace.css'
import { StaticHome } from '../components/PublicPages'
import { viewTitle, wording } from '../lib/publicPages'
import { X, WifiOff, RefreshCw } from 'lucide-react'

const SCOPE = 'tt03-workspace'
const store = selectStore(process.env.NEXT_PUBLIC_TRACKER_STORE)
const accounts = accountsEnabled()
// Pages that open without signing in.
const PUBLIC = ['s', 'collection-preview']
function route() {
  return location.hash.slice(2).split('/')
}
// The item a link in a reminder email leads to, until the workspace is loaded.
const LINK_KEY = 'tt03-link'
type ItemLink = { place: string; item: string }
function itemLink(): ItemLink | undefined {
  return JSON.parse(sessionStorage.getItem(LINK_KEY) ?? 'null') ?? undefined
}
const WorkspaceApp = later(() => import('../components/WorkspaceApp').then((x) => x.default))

// How the person came back from AccessLobby, if this page load is that return.
const arrived = accounts && typeof window !== 'undefined' ? arrival(location.search) : undefined
// Applies it, then tidies the address so a reload doesn't repeat it.
function settle() {
  if (!arrived || !location.search) return
  const signedIn = arrived.step === 'connect' || arrived.result === 'done'
  if (signedIn) sessionStorage.removeItem('tt03-signed-out')
  else sessionStorage.setItem('tt03-signed-out', 'yes')
  // Someone who came with an invitation goes to their team.
  const joining = signedIn && !!sessionStorage.getItem(JOIN_KEY)
  history.replaceState(history.state, '', location.pathname + (joining ? '#/team' : location.hash))
}
function initialData(): State {
  const initial = seed()
  initial.items = initial.items.filter((x) => x.workspace === 'team')
  return {
    ...initial,
    catalog: demoCatalog([...starterTemplates('team'), ...starterTemplates('personal')], initial.items),
  }
}
// Real accounts start empty: no sample team, files or entries.
function accountData(): State {
  return {
    items: [],
    events: [],
    revision: 1,
    catalog: {
      entries: [],
      collections: [],
      templates: [...starterTemplates('personal'), ...starterTemplates('team')],
    },
  }
}
export default function Home() {
  useAppearance()
  const [data, setData] = useState<State>(),
    [parts, go] = useState<string[]>([]),
    [workspace, choose] = useState<Workspace>('team')
  // Who is signed in, in a real-user build.
  const [me, setMe] = useState<Account>()
  const [error, fail] = useState(''),
    [message, say] = useState(''),
    [offline, setOffline] = useState(false)
  const [epoch, refresh] = useState(0)
  const [undoReset, keepReset] = useState<State>()
  const [offlineSaves, countSaves] = useState(0)
  const busy = useRef(false),
    channel = useRef<BroadcastChannel | null>(null),
    toast = useRef<number>(undefined),
    reload = useRef<() => Promise<unknown>>(async () => {}),
    // The next load may move someone without a team out of the team workspace.
    arriving = useRef(accounts),
    // A workspace has loaded and is on the page.
    opened = useRef(false),
    // What the last load brought.
    seen = useRef<State>(undefined)
  const notify = (s: string) => {
    say(s)
    clearTimeout(toast.current)
    toast.current = window.setTimeout(() => say(''), 4500)
  }
  useEffect(() => {
    const stopWatching = watchCrashes()
    settle()
    resumePlace()
    function navigate(event?: HashChangeEvent) {
      if (event && !window.dispatchEvent(new Event('tracker-before-route', { cancelable: true }))) {
        history.replaceState(history.state, '', event.oldURL)
        return
      }
      let path = route()
      // An invitation link: keep the token until the person is signed in,
      // then offer it under Team.
      if (accounts && path[0] === 'join' && path[1]) {
        sessionStorage.setItem(JOIN_KEY, path[1])
        history.replaceState(history.state, '', '#/team')
        localStorage.setItem(SCOPE, 'team')
        choose('team')
        path = ['team']
      }
      // A link to one item: keep it until the person is signed in and the
      // workspace is loaded. The page starts over to open the right team.
      if (accounts && path[0] === 'open' && path[1] && path[2]) {
        sessionStorage.setItem(LINK_KEY, JSON.stringify({ place: path[1], item: path[2] } satisfies ItemLink))
        history.replaceState(history.state, '', '#/overview')
        if (event) return location.reload()
        path = ['overview']
      }
      // Only leaving a page of the app for the welcome page signs out. Someone
      // whose tab opens on that address is still signed in; the load below
      // brings the welcome page back if they aren't.
      if (accounts && !event && path[0] === 'welcome' && !sessionStorage.getItem('tt03-signed-out')) {
        history.replaceState(history.state, '', '#/overview')
        path = ['overview']
      }
      if (path[0] === 'welcome') {
        // Leaving for the welcome page ends a real session too.
        if (accounts && !sessionStorage.getItem('tt03-signed-out')) signOut().catch(() => {})
        sessionStorage.setItem('tt03-signed-out', 'yes')
        forgetPlaces()
      }
      go(
        sessionStorage.getItem('tt03-signed-out') && !PUBLIC.includes(path[0])
          ? ['welcome']
          : path,
      )
      window.scrollTo(0, 0)
    }
    // Goes to the item a link named, now that everything it needs is here.
    function followLink(next: State) {
      const link = itemLink()
      if (!link) return
      sessionStorage.removeItem(LINK_KEY)
      const space = link.place === 'personal' ? 'personal' : 'team'
      const item = next.catalog?.entries.find(
        (x) => x.workspace === space && !x.deleted && lastingId(x.id) === link.item,
      )
      if (!item || (space === 'team' && store.team?.current() !== link.place))
        return notify('The item in this link is in Trash or gone, or this account can’t see it.')
      const page = { tool: 'tools', subscription: 'subscriptions', record: 'records' }[item.kind]
      choose(space)
      localStorage.setItem(SCOPE, space)
      history.replaceState(null, '', '#/' + page)
      itemOpened(space, link.item)
      go([page])
    }
    // Asked once for the first load and the check below.
    const who = accounts ? currentAccount() : undefined
    // `replace` takes the loaded workspace even when its revision is not
    // newer, as after sign-in replaces the signed-out placeholder.
    function load(replace = false, first?: typeof who) {
      const take = (next: State) =>
        setData((old) => (replace || !old || next.revision > old.revision ? next : old))
      // Coming back to an open page asks who this is only if something changed.
      const again = opened.current && !replace
      const asked = first ?? (accounts && !again ? currentAccount() : undefined)
      // Without a name the profile says "Your account"; the workspace still
      // opens. A name that is already here stays.
      const name = asked?.catch(() => null)
      return store
        .load(accounts ? accountData : initialData)
        .then(async (next) => {
          // The same workspace, unchanged: then the person is the same too.
          if (again && next === seen.current) return
          seen.current = next
          if (again) take(next)
          const account = accounts ? await (name ?? currentAccount().catch(() => null)) : undefined
          opened.current = true
          if (account !== null) setMe(account)
          const team = store.team?.current()
          if (team) localStorage.setItem(TEAM, team)
          if (arriving.current) {
            arriving.current = false
            if (!next.catalog?.team && !sessionStorage.getItem(JOIN_KEY)) choose('personal')
          }
          if (account) followLink(next)
          take(next)
        })
        .catch((e) => {
          if (mayKeepPage(e, opened.current)) return notify(e.message)
          const outcome = loadFailure(e, accounts)
          if (outcome !== 'welcome') return fail(outcome)
          // Signed out: show the welcome page over an empty workspace and
          // load again after sign-in.
          sessionStorage.setItem('tt03-signed-out', 'yes')
          setData((old) => old ?? accountData())
          // A public link stays open for someone who isn't signed in.
          if (!PUBLIC.includes(route()[0])) go(['welcome'])
        })
    }
    reload.current = () => load(true)
    const onFocus = () => load()
    function network(event?: Event) {
      if (event?.type === 'online') {
        notify(accounts ? 'Back online.' : 'Back online. This preview keeps changes on this device.')
        countSaves(0)
      }
      setOffline(!navigator.onLine)
    }
    load(false, who).then(() => {
      // What the first page didn't need, once the browser has a moment.
      if ('requestIdleCallback' in window) requestIdleCallback(fetchParts, { timeout: 3000 })
      else setTimeout(fetchParts, 1000)
    })
    network()
    if (arrived?.step === 'connect')
      notify(arrived.result === 'done' ? 'AccessLobby connected' : refusalMessage(arrived.result))
    // Server builds open the workspace only for a signed-in account.
    if (who)
      who
        .then((account) => {
          if (account) return
          sessionStorage.setItem('tt03-signed-out', 'yes')
          if (PUBLIC.includes(route()[0])) return
          if (route()[0] !== 'welcome') location.hash = '/welcome'
          else go(['welcome'])
        })
        .catch(() => {})
    try {
      const joining = route()[0] === 'join' || !!sessionStorage.getItem(JOIN_KEY)
      choose(
        accounts
          ? joining || localStorage.getItem(SCOPE) === 'team'
            ? 'team'
            : 'personal'
          : localStorage.getItem(SCOPE) === 'personal'
            ? 'personal'
            : 'team',
      )
      // The load above asks for the list of teams first, so this is in time.
      const wanted = route()[0] === 'open' ? route()[1] : itemLink()?.place
      store.team?.choose((wanted !== 'personal' && wanted) || (localStorage.getItem(TEAM) ?? undefined))
      navigate()
    } catch {
      fail('Site storage is unavailable. Enable storage and reload.')
    }
    if ('BroadcastChannel' in window) {
      channel.current = new BroadcastChannel('tt03-live')
      channel.current.onmessage = () => load()
    }
    const stopKeeping = accounts
      ? keepSignedIn(async () => {
          if (!sessionStorage.getItem('tt03-signed-out')) await currentAccount()
        })
      : undefined
    window.addEventListener('hashchange', navigate)
    window.addEventListener('focus', onFocus)
    window.addEventListener('online', network)
    window.addEventListener('offline', network)
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production')
      navigator.serviceWorker
        .register('/sw.js')
        .catch(() => notify('Offline setup unavailable. You can still work here.'))
    return () => {
      stopWatching()
      stopKeeping?.()
      window.removeEventListener('hashchange', navigate)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('offline', network)
      window.removeEventListener('online', network)
      channel.current?.close()
    }
  }, [])
  useEffect(() => {
    if (data) document.title = viewTitle(parts[0] || 'overview')
  }, [data, parts])
  async function commit(items: Item[], action: string, catalog?: Catalog) {
    if (!data || busy.current) throw Error('Another change is saving. Try again in a moment.')
    if (workspace === 'team' && data.catalog && roleOf(data.catalog) === 'Viewer' && !catalog)
      throw Error('Viewer access is read-only. Switch role under Team.')
    if (total(items.filter((x) => x.workspace === workspace)) > LIMIT)
      throw Error('Workspace is full. Empty the trash or try a smaller file.')
    busy.current = true
    try {
      const next: State = {
        catalog: catalog || data.catalog,
        items,
        events: action
          ? [{ workspace, action, at: Date.now() }, ...data.events].slice(0, 200)
          : data.events,
        revision: data.revision + 1,
      }
      await store.save(next)
      if (!navigator.onLine) countSaves((n) => n + 1)
      setData(next)
      keepReset(undefined)
      channel.current?.postMessage(next.revision)
    } finally {
      busy.current = false
    }
  }
  async function restore(next: State, reset = false) {
    if (!data || busy.current || next.revision !== data.revision + 1)
      throw Error('The workspace changed. Choose the backup again.')
    if (workspace === 'team' && roleOf(data.catalog!) !== 'Supervisor')
      throw Error('Switch to the supervisor profile first.')
    busy.current = true
    try {
      await store.save(next)
      keepReset(reset ? data : undefined)
      setData(next)
      refresh((n) => n + 1)
      channel.current?.postMessage(next.revision)
      go(['overview'])
      location.hash = '/overview'
    } finally {
      busy.current = false
    }
  }
  function enter() {
    sessionStorage.removeItem('tt03-signed-out')
    // A real account starts in its own workspace, not the shared sample,
    // unless it arrived with an invitation link or last worked in its team.
    const joining = accounts && !!sessionStorage.getItem(JOIN_KEY)
    const team = !accounts || joining || localStorage.getItem(SCOPE) === 'team'
    switchSpace(team ? 'team' : 'personal')
    if (accounts) {
      notify('Signed in')
      arriving.current = true
      // Show the loading screen until this account's workspace is here. The
      // page behind the welcome screen is an empty placeholder: nothing can be
      // saved to it, and a team joined from it could be missed.
      opened.current = false
      setData(undefined)
      reload.current()
    }
    if (joining) location.hash = '/team'
  }
  // Opens another of the person's teams. The page starts over, so nothing of
  // the team before it can be shown or saved there.
  function openTeam(id: string) {
    if (busy.current) return notify('Another change is saving. Try again in a moment.')
    const team = store.team!.teams().find((t) => t.id === id)
    if (!team) return
    if (id === store.team!.current()) return switchSpace('team')
    if (!window.dispatchEvent(new Event('tracker-before-route', { cancelable: true }))) return
    store.team!.choose(id)
    forgetPlaces()
    switchSpace('team')
    notify(team.name + ' workspace')
    opened.current = false
    setData(undefined)
    reload.current()
  }
  function switchSpace(w: Workspace) {
    // The person's own choice stands, even if a load is still on its way.
    arriving.current = false
    choose(w)
    localStorage.setItem(SCOPE, w)
    location.hash = '/overview'
    go(['overview'])
    notify(spaces[w] + ' workspace')
  }
  if (error)
    return (
      <main className="empty">
        <h1>Workspace unavailable</h1>
        <p>{error}</p>
        <button className="btn" onClick={() => location.reload()}>
          <RefreshCw />
          Try again
        </button>
      </main>
    )
  if (!data)
    return (
      <>
        {wording && <StaticHome home={wording.home} />}
        <div
          className={wording ? 'skeleton tt-scripts' : 'skeleton'}
          role="status"
          aria-label="Loading your workspace"
        >
          <i />
          {Array.from({ length: 8 }, (_, i) => (
            <b key={i} />
          ))}
        </div>
      </>
    )
  // Views name the team workspace from here; a real team has its own name.
  if (accounts) spaces.team = data.catalog?.team?.name ?? 'Team'
  const role = workspace === 'team' ? roleOf(data.catalog!) : 'Supervisor'
  const teamServer = store.team && {
    api: store.team,
    reload: () => reload.current(),
    open: openTeam,
    add: () => {
      switchSpace('team')
      location.hash = '/team/new'
    },
    adding: parts[1] === 'new' || !!sessionStorage.getItem(JOIN_KEY),
    added: () => {
      sessionStorage.removeItem(JOIN_KEY)
      // Someone who went to another page meanwhile stays there.
      if (route()[0] !== 'team') return
      go(['team'])
      location.hash = '/team'
    },
  }
  const instance =
    workspace === 'team'
      ? workspace + '-' + data.catalog?.team?.current + (store.team?.current() ?? '')
      : workspace
  const display = role === 'Supervisor' ? data : { ...data, events: [] }
  return (
    <>
      {offline && (
        <div className="offline">
          <WifiOff size={16} />
          Offline ·{' '}
          {accounts
            ? 'Changes can’t be saved until you reconnect'
            : offlineSaves
            ? offlineSaves + ' local save' + (offlineSaves === 1 ? '' : 's') + ' this session'
            : 'Changes stay on this device'}
        </div>
      )}
      {parts[0] === 'welcome' ? (
        <Entry
          enter={enter}
          invited={accounts && !!sessionStorage.getItem(JOIN_KEY)}
          refused={arrived?.step === 'sign-in' && arrived.result !== 'done' ? arrived.result : undefined}
          personalStarted={data.catalog!.entries.some((e) => e.workspace === 'personal')}
          start={() => {
            sessionStorage.removeItem('tt03-signed-out')
            switchSpace('personal')
          }}
        />
      ) : parts[0] === 's' ? (
        <Recipient data={data} token={parts[1]} />
      ) : parts[0] === 'collection-preview' ? (
        <CollectionPreview catalog={data.catalog!} token={parts[1]} />
      ) : !enabled.files || !['files', 'recent', 'starred', 'shared', 'trash'].includes(parts[0]) ? (
        <Tracker
          key={instance + epoch}
          restore={restore}
          resetDemo={async () => {
            await restore(resetStudio(data, initialData()), true)
            notify('Studio North restored to sample data')
          }}
          undoReset={
            workspace === 'team' &&
            role === 'Supervisor' &&
            undoReset &&
            data.revision === undoReset.revision + 1
              ? async () => {
                  await restore({ ...undoReset, revision: data.revision + 1 })
                  notify('Reset undone')
                }
              : undefined
          }
          {...{ data: display, workspace, commit, switchSpace, notify }}
          team={teamServer}
          account={me}
          view={accounts && workspace === 'team' && !data.catalog?.team ? 'team' : parts[0] && enabled.view(parts[0]) ? parts[0] : 'overview'}
          collectionId={parts[0] === 'collection' ? parts[1] : undefined}
        />
      ) : role === 'Viewer' ? (
        <main className="empty">
          <h1>File management is unavailable</h1>
          <p>Open attached evidence from a record. Switch to an editor under Team to manage files.</p>
          <button className="btn" onClick={() => (location.hash = '/overview')}>
            Back to Tracker
          </button>
        </main>
      ) : (
        <WorkspaceApp
          key={instance}
          {...{ data: display, workspace, commit, switchSpace, notify, message }}
          view={parts[0] || 'files'}
          folderId={(parts[0] === 'files' && parts[1]) || ROOT}
        />
      )}
      {message && (
        <div role="status" className="toast">
          {message}
          <button onClick={() => say('')} aria-label="Dismiss notification">
            <X size={16} />
          </button>
        </div>
      )}
    </>
  )
}
