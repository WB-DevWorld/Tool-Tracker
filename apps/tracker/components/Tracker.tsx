'use client'
import { enabled } from '../lib/features'
import { useActionFocus } from './Kit'
import { useEffect, useState, useRef, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import {
  LayoutDashboard,
  UsersRound,
  Compass,
  PanelsTopLeft,
  ChartNoAxesCombined,
  FileUp,
  SlidersHorizontal,
  Link2,
  FileSpreadsheet,
  Boxes,
  CreditCard,
  CalendarDays,
  ClipboardList,
  Star,
  Folder,
  Paperclip,
  Trash2,
  Settings,
  Plus,
  Menu,
  Search,
  ChevronDown,
  ChevronsUpDown,
  Building2,
  UserRound,
  CircleHelp,
  Bell,
  Ellipsis,
  Filter,
  ArrowUpDown,
  X,
  Pencil,
  RotateCcw,
  Download,
  LogOut,
  Check,
  FolderPlus,
  CalendarCheck,
  Activity,
  LayoutGrid,
  List,
  Eye,
  ChevronRight,
} from 'lucide-react'
import { type Workspace, type State, type Item, ROOT, id, when } from '../lib/types'
import {
  type Entry,
  type RecordItem,
  type Template,
  type Money,
  type Catalog,
  type Subscription,
  type Collection,
  type Tool,
  money,
  currencies,
  day,
  monthly,
  shift,
  categoryOf,
  matches,
  sameSpelling,
} from '../lib/tracker'
import { recordText, activeSubs, palette, collectionPublic } from '../lib/catalog'
import { spaces, photo } from '../lib/seed'
import { visible, importFiles } from '../lib/model'
import { Overview, Logo, calendar, relative, moment } from './Overview'
import { Brand, Modal, Icon, Selection } from './Kit'
import { later } from './later'
import { Growing } from './Growing'
// The order of these files decides which rule wins, so all of them stay here.
import './finance.css'
import './schedule.css'
import './team.css'
import './recordFields.css'
import './reminderEmails.css'
import './attachments.css'
import './editor.css'
import './fillFromText.css'
import './viewer.css'
import './share.css'
import './tracker.css'
import type { TeamServer } from './Team'
import { type Account, accountMember, signInOptions, signOutEverywhere } from '../lib/account'
import { answeredReviews, roleOf, identity, canAddTo, canEdit, ownsCollection, reviewState } from '../lib/team'
import { isolate, mergeScope, scoped, pinEvidence, planProtected } from '../lib/workspace'
import { chargeLabel } from '../lib/finance'
import { reminderItems } from '../lib/schedule'
import { lastingId } from '../lib/store'
import {
  forgetPlaces,
  itemClosed,
  itemOpened,
  keep,
  kept,
  noteHere,
  stayAt,
} from '../lib/place'
import { featuredFields } from '../lib/fields'
import { Filters, SavedViews, OtherView, ImportCSV, ColumnTable } from './Views'
import {
  emptyQuery,
  applyQuery,
  departments,
  queryCount,
  type Query,
  type Mode,
  modes,
} from '../lib/views'
import './public.css'
import { DeletionNotice, useAccountDeletion } from './AccountDeletion'
import { Insights, exportLedger, Evidence } from './Insights'
import './v02.css'
import { ReceiptText, ArchiveRestore, RotateCcw as ResetIcon } from 'lucide-react'
import './backup.css'
import './expenses.css'
import './expenseImport.css'
import { ToolShortcuts, CategoryPicker, ResetDemo } from './Shortcuts'
import { canLog, ledgerRows, isExpense, expensePlan } from '../lib/obligations'
import './v03.css'

const Editor = later(() => import('./Editor').then((x) => x.default))
const RecordDetail = later(() => import('./RecordDetail').then((x) => x.RecordDetail))
const Calendar = later(() => import('./Calendar').then((x) => x.Calendar))
const Team = later(() => import('./Team').then((x) => x.Team))
const Explore = later(() => import('./Team').then((x) => x.Explore))
const Templates = later(() => import('./Templates').then((x) => x.Templates))
const Expenses = later(() => import('./Expenses').then((x) => x.Expenses))
const ExpenseImport = later(() => import('./ExpenseImport').then((x) => x.ExpenseImport))
const Preferences = later(() => import('./Preferences').then((x) => x.Preferences))
const Backup = later(() => import('./Backup').then((x) => x.Backup))
const Detail = later(() => import('./Detail').then((x) => x.default))
const SharePanel = later(() => import('./SharePanel').then((x) => x.default))
const SEEN = 'tt03-seen-approvals'
// A list as someone left it.
type ListPlace = { query: Query; order: string; whenDue: string; q: string }
type Props = {
  restore: (data: State) => Promise<void>
  resetDemo: () => Promise<void>
  undoReset?: () => Promise<void>
  data: State
  workspace: Workspace
  view: string
  collectionId?: string
  commit: (items: Item[], action: string, catalog?: Catalog) => Promise<void>
  switchSpace: (w: Workspace) => void
  notify: (s: string) => void
  // Real-user builds: team membership changes on the server.
  team?: TeamServer
  // Real-user builds: who is signed in.
  account?: Account
}
type Dialog = {
  version?: string
  kind: string
  key?: string
  create?: Entry['kind']
  from?: string
  ids?: string[]
  template?: Template
  parent?: Entry
  currency?: Money
  name?: string
}
// A category left blank is kept as Other, as the server does.
// A name already in use in another spelling keeps that spelling, so that lists
// and totals don't split it in two.
const filed = <T extends Entry>(x: T, entries: Entry[]): T => {
  const old = entries.find((e) => e.id === x.id)
  const others = entries.filter((e) => e.id !== x.id && e.workspace === x.workspace && !e.deleted)
  const settle = (name: string) =>
    sameSpelling(name, others.flatMap((e) => [...(e.departments ?? []), e.department]))
  const category =
    x.category === old?.category ? x.category : sameSpelling(x.category, others.map((e) => e.category))
  const placed = JSON.stringify([x.department, x.departments])
  const moved = placed !== JSON.stringify([old?.department, old?.departments])
  return {
    ...x,
    category: enabled.demo ? category : categoryOf(category),
    ...(moved && x.department ? { department: settle(x.department) } : {}),
    ...(moved && x.departments ? { departments: [...new Set(x.departments.map(settle))] } : {}),
  }
}
const sortName = (order: string) =>
  order === 'Name' ? 'Name A–Z' : order === 'Latest' ? 'Recently updated' : order
const nav = [
  ['overview', 'Overview', LayoutDashboard],
  ['tools', 'Tools', Boxes],
  ['subscriptions', 'Subscriptions', CreditCard],
  ['expenses', 'Expenses', ReceiptText],
  ['records', 'Records', ClipboardList],
  ['calendar', 'Calendar', CalendarDays],
  ['templates', 'Templates', PanelsTopLeft],
  ['insights', 'Insights', ChartNoAxesCombined],
  ['team', 'Team', UsersRound],
  ['explore', 'Explore', Compass],
  ['favorites', 'Starred', Star],
] as const

const sections = { tool: 'tools', subscription: 'subscriptions', record: 'records' }
function upsert<T extends { id: string }>(rows: T[], row: T) {
  return [row, ...rows.filter((x) => x.id !== row.id)]
}
function tag(x: Entry) {
  return x.kind === 'tool' ? 'Tool' : x.kind === 'subscription' ? 'Subscription' : 'Record'
}
function csv(rows: Entry[], title: string) {
  const cell = (value: string) =>
    '"' + (/^[\s]*[=+@-]/.test(value) ? "'" : '') + value.replaceAll('"', '""') + '"'
  const lines = [
    [
      'Name',
      'Type',
      'Status',
      'Category',
      'Department',
      'Access',
      'Website',
      'Plan',
      'Cost',
      'Currency',
      'Period',
      'Renewal',
      'Seats',
      'Record form',
      'Fields (JSON)',
      'Notes',
      'Last day to cancel',
      'Trial ends',
      'Renews automatically',
    ],
    ...rows.map((x) => [
      x.name,
      tag(x),
      x.status,
      x.category,
      departments(x).join(', '),
      ...(x.kind === 'tool' ? [x.access, x.website] : ['', '']),
      ...(x.kind === 'subscription'
        ? [x.plan, String(x.cost), x.currency, x.cycle, x.renewal, String(x.seats)]
        : Array(6).fill('')),
      ...(x.kind === 'record' ? [x.template.name, JSON.stringify(x.values)] : ['', '']),
      x.description,
      ...(x.kind === 'subscription'
        ? [
            x.cancelBy ?? '',
            x.trialEnds ?? '',
            x.autoRenew === undefined ? '' : x.autoRenew ? 'Yes' : 'No',
          ]
        : ['', '', '']),
    ]),
  ]
  const blob = new Blob(['\uFEFF' + lines.map((r) => r.map(cell).join(',')).join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = title.replace(/[^a-z0-9]/gi, '-') + '-' + day() + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
type Preview = { name: string; tools: { name: string; category: string }[] }
type Shared = { loading: boolean; safe?: Preview; busy?: boolean }
// Real-user builds read the link from the server, so it works for anyone,
// signed in or not.
function useSharedCollection(token: string) {
  const [state, set] = useState<Shared>({ loading: true })
  useEffect(() => {
    let live = true
    fetch('/api/v2/shared-collections/' + encodeURIComponent(token), { credentials: 'omit' })
      .then(
        async (r): Promise<Shared> => ({
          loading: false,
          safe: r.ok ? ((await r.json()) as Preview) : undefined,
          busy: r.status === 429,
        }),
      )
      .catch((): Shared => ({ loading: false }))
      .then((next) => live && set(next))
    return () => {
      live = false
    }
  }, [token])
  return state
}
export function CollectionPreview({ catalog, token }: { catalog: Catalog; token: string }) {
  return enabled.demo ? (
    <PreviewBody safe={collectionPublic(catalog, token)} local />
  ) : (
    <ServerPreview token={token} />
  )
}
function ServerPreview({ token }: { token: string }) {
  const { loading, safe, busy } = useSharedCollection(token)
  return loading ? (
    <main className="recipient" aria-busy>
      <p>Loading…</p>
    </main>
  ) : (
    <PreviewBody safe={safe} busy={busy} />
  )
}
type PreviewProps = { safe?: Preview; local?: boolean; busy?: boolean }
function PreviewBody({ safe, local = false, busy = false }: PreviewProps) {
  return (
    <main className="recipient">
      <header>
        <Brand />
        <a className="btn" href="#/overview">
          Open workspace
        </a>
      </header>
      <h1>{safe?.name || (busy ? 'Too many visits at once' : 'Collection unavailable')}</h1>
      <p>
        {safe
          ? 'Read-only preview · Tool names and categories only.' +
            (local ? ' This local link works in the original browser.' : '')
          : busy
            ? 'Wait a minute, then reload this page.'
            : local
              ? 'This link was revoked or created in another browser.'
              : 'This link was revoked or does not exist.'}
      </p>
      {safe?.tools.map((x, i) => (
        <div className="metric" key={i}>
          <div className="row">
            <Logo row={x} />
            {x.name}
          </div>
          {x.category}
        </div>
      ))}
      {safe && !safe.tools.length && <p>No tools shared.</p>}
    </main>
  )
}
export default function Tracker({
  restore,
  resetDemo,
  undoReset,
  data,
  view,
  workspace,
  collectionId,
  notify,
  commit,
  switchSpace,
  team,
  account,
}: Props) {
  const catalog = data.catalog!
  const whole = isolate(catalog, workspace)
  const local = scoped(whole)
  // Team is chosen, but the person has not started or joined one yet.
  const noTeam = !enabled.demo && workspace === 'team' && !whole.team
  const readOnly = roleOf(local) === 'Viewer',
    manager = roleOf(local) === 'Supervisor'
  const person = !enabled.demo && !local.team ? accountMember(account) : identity(local)
  const deletion = useAccountDeletion(!enabled.demo && !!account)
  // The demo's sample person can be renamed in Preferences.
  const profileName = enabled.demo ? localStorage.getItem('tt03-name') || 'Alex Morgan' : person.name
  const ledger = ledgerRows(local.entries)
  const [undoImport, setUndoImport] = useState<Entry[]>([])
  const [query, setQuery] = useState<Query>(emptyQuery)
  const drill = useRef<Query | undefined>(undefined)
  const [viewMode, setViewMode] = useState<Mode>('table')
  const [activeStart, showStart] = useState(true)
  const [recent, setRecent] = useState<'tool' | 'record'>('tool')
  const rows = local.entries.filter((x) => !x.deleted),
    files = visible(
      data.items.filter((x) => x.workspace === workspace),
      false,
    ).filter((x) => !x.tint)
  const collection = local.collections.find((c) => c.id === collectionId)
  const [q, search] = useState(''),
    [order, sort] = useState('Latest')
  const [dlg, show] = useState<Dialog>(),
    [menu, setMenu] = useState<{ key: string; x: number; y: number }>(),
    [drawer, slide] = useState(false),
    [currency, setCurrency] = useState<Money>('GHS'),
    [checked, select] = useState<string[]>([]),
    [error, warn] = useState(''),
    [offline, setReady] = useState(false),
    [busy, pending] = useState(false)
  const [cname, setName] = useState(''),
    [color, paint] = useState(palette[0]),
    [target, setTarget] = useState(''),
    [whenDue, period] = useState('All dates')
  const afterSave = useRef('')
  const place = useRef<{ hash: string; note?: ReturnType<typeof noteHere> }>({ hash: '' }),
    returning = useRef(false),
    // The address whose list is on the page.
    shown = useRef(''),
    step = useRef(() => {})
  const popup = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null)
  const isSearch = !!q.trim(),
    home = view === 'overview' && !isSearch,
    inTrash = view === 'bin' && !isSearch,
    ren = view === 'renewals' && !isSearch
  const specials: Record<string, string> = {
    expenses: 'Track bills, schedules and actual payments',
    calendar: 'Plans, deadlines and scheduled follow-ups',
    templates: 'Design a form or reuse an existing template',
    team: 'People, branches and record approvals',
    insights: 'Spending, ownership and tools by category',
    explore: 'Discover shared tools in your workspace',
  }
  const special = !isSearch && !!specials[view]
  // Someone with nothing yet gets one question instead of an empty overview.
  const starting = home && !rows.length && activeStart && !readOnly
  const title = isSearch
    ? 'Search results'
    : inTrash
      ? 'Trash'
      : view === 'collection'
        ? collection?.name || 'Collection'
        : ren
          ? 'Renewals'
          : starting
            ? workspace === 'team'
              ? 'Start your team’s tracker'
              : 'Start your personal tracker'
            : nav.find(([k]) => k === view)?.[1] || 'Overview'
  const kind =
    view === 'tools'
      ? 'tool'
      : view === 'subscriptions'
        ? 'subscription'
        : view === 'records'
          ? 'record'
          : ''
  const plans = activeSubs(rows),
    soon = reminderItems(rows)
  const pendingReviews =
    manager && workspace === 'team'
      ? rows.filter((x) => x.kind === 'record' && reviewState(x) === 'Submitted')
      : []
  // Approvals this person has already opened, on this device.
  const [seen, setSeen] = useState<number[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(SEEN) ?? '[]')
    } catch {
      return []
    }
  })
  const answers = workspace === 'team' ? answeredReviews(local, seen) : []
  const noted = (item?: string) => rows.find((x) => item && lastingId(x.id) === item)
  const news = soon.length + answers.length
  const opened = local.entries.find((x) => x.id === dlg?.key)
  const currentFile = files.find((x) => x.id === dlg?.key)
  const c = local.collections.find((a) => a.id === dlg?.key)
  const popupRow = local.entries.find((x) => x.id === menu?.key)
  const choices = [
    ...new Set([
      ...ledger.map((x) => x.currency),
      ...rows.flatMap((r) => (r.kind === 'record' && isExpense(r) ? [expensePlan(r).currency] : [])),
      currency,
    ]),
  ]
  function currencyChange(value: Money) {
    setCurrency(value)
    localStorage.setItem('tt03-money-' + workspace, value)
  }
  function reset() {
    setQuery(emptyQuery())
    sort('Latest')
    period('All dates')
    select([])
  }
  function drillTo(path: string, criteria: Query) {
    drill.current = criteria
    go(path)
    if (view === path) {
      setQuery(criteria)
      drill.current = undefined
    }
  }
  function go(path: string) {
    setMenu(undefined)
    slide(false)
    close()
    search('')
    reset()
    location.hash = '/' + path
    window.scrollTo(0, 0)
  }
  // Someone who came in through AccessLobby may leave every app at once.
  const [everywhere, offerEverywhere] = useState(false)
  useEffect(() => {
    if (!enabled.demo)
      signInOptions().then(
        (options) => offerEverywhere(options.viaAccessLobby),
        () => {},
      )
  }, [])
  function leave() {
    go('welcome')
    // Otherwise the next person at this device could walk straight back in.
    if (everywhere) notify('Signed out of Tool Tracker. This browser is still signed in to AccessLobby.')
  }
  async function leaveEverywhere() {
    try {
      const { url } = await signOutEverywhere()
      sessionStorage.setItem('tt03-signed-out', 'yes')
      forgetPlaces()
      if (url) return location.assign(url)
      notify('Signed out of Tool Tracker only. Open AccessLobby to sign out there.')
      go('welcome')
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Something went wrong. Please try again.')
    }
  }
  function close() {
    show(undefined)
    warn('')
  }
  function modal(kind: string, key?: string, extra?: Partial<Dialog>) {
    warn('')
    setMenu(undefined)
    slide(false)
    show({ kind, key, ...extra })
  }
  function open(x: Entry) {
    modal(x.deleted ? 'Restore' : 'detail', x.id)
  }
  function add(create: Entry['kind'], from?: string) {
    if (readOnly) return notify('Switch to an editor under Team.')
    modal('editor', undefined, { create, from })
  }
  function context(e: React.MouseEvent, key: string, h = 260, align = false) {
    const r = e.currentTarget.getBoundingClientRect()
    const xx = e.type === 'contextmenu' ? e.clientX : align ? r.left : r.right - 238,
      yy = e.type === 'contextmenu' ? e.clientY : r.bottom + 6
    e.preventDefault()
    setMenu({
      key,
      x: Math.max(8, Math.min(xx, innerWidth - 246)),
      y: Math.max(8, Math.min(yy, innerHeight - h - 10)),
    })
  }
  function startCollection(c?: Collection) {
    if (!manager) return notify('Only supervisors can manage collections.')
    if (c && !ownsCollection(local, c)) return notify('Only the collection’s owner can change it.')
    setName(c?.name || '')
    paint(c?.color || palette[0])
    modal('collection', c?.id)
  }
  useActionFocus(popup, menu?.key)
  useEffect(() => {
    const pref = localStorage.getItem('tt03-money-' + workspace) as Money
    if (currencies.includes(pref)) setCurrency(pref)
    if ('serviceWorker' in navigator) navigator.serviceWorker.ready.then(() => setReady(true))
  }, [workspace])
  useEffect(() => {
    const list = kept<ListPlace>(workspace, 'list')
    const item = noted(noteHere(workspace)?.item)
    search(list?.q ?? '')
    reset()
    if (list) {
      setQuery(list.query)
      sort(list.order)
      period(list.whenDue)
    }
    slide(false)
    place.current = { hash: location.hash, note: noteHere(workspace) }
    shown.current = location.hash
    returning.current = false
    if (afterSave.current) {
      show({ kind: 'detail', key: afterSave.current })
      afterSave.current = ''
    } else if (item) {
      returning.current = true
      show({ kind: 'detail', key: item.id })
    } else show(undefined)
    const top = kept<number>(workspace, 'top')
    if (top) requestAnimationFrame(() => window.scrollTo(0, top))
    const stored = localStorage.getItem('tt03-layout-' + workspace + '-' + view) as Mode
    setViewMode(modes.includes(stored) ? stored : 'table')
    if (drill.current) {
      setQuery(drill.current)
      drill.current = undefined
    }
    setRecent('tool')
  }, [view, collectionId])
  useEffect(() => {
    // Someone quick may be back on another page before this runs. That page
    // keeps its own list.
    if (shown.current && shown.current !== location.hash) return
    keep(workspace, 'list', { query, order, whenDue, q } satisfies ListPlace)
  }, [query, order, whenDue, q])
  useEffect(() => {
    // The item is about to reopen, so it hasn't been closed.
    if (returning.current) {
      returning.current = false
      return
    }
    if (dlg?.kind === 'detail' && dlg.key) {
      itemOpened(workspace, lastingId(dlg.key))
      const answer = answers.find((x) => x.row.id === dlg.key)?.answer
      if (answer?.state === 'Approved') {
        const next = [answer.at, ...seen].slice(0, 50)
        setSeen(next)
        localStorage.setItem(SEEN, JSON.stringify(next))
      }
    } else if (!dlg) itemClosed(workspace)
    place.current = { hash: location.hash, note: noteHere(workspace) }
  }, [dlg])
  useEffect(() => {
    let timer = 0
    const scrolled = () => {
      clearTimeout(timer)
      timer = window.setTimeout(() => keep(workspace, 'top', Math.round(scrollY)), 250)
    }
    window.addEventListener('scroll', scrolled)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('scroll', scrolled)
    }
  }, [workspace])
  useEffect(() => {
    // The move is known before the new page is drawn, so that a quick Back isn't
    // taken for a step on the page before. A refused move has gone back already.
    const moved = (e: HashChangeEvent) => {
      if (location.href === e.newURL) place.current = { hash: location.hash, note: noteHere(workspace) }
    }
    window.addEventListener('hashchange', moved)
    return () => window.removeEventListener('hashchange', moved)
  }, [workspace])
  // Back and Forward between a list and an item opened from it. Moving to
  // another page changes the address and is handled above.
  useEffect(() => {
    step.current = () => {
      const { hash, note: before } = place.current
      if (location.hash !== hash) return
      const note = noteHere(workspace)
      if (note?.item) {
        const item = noted(note.item)
        if (item) show({ kind: 'detail', key: item.id })
      } else if (dlg) {
        // An open form asks before it drops what was typed.
        if (!window.dispatchEvent(new Event('tracker-before-route', { cancelable: true }))) {
          if (before) stayAt(before)
          return
        }
        close()
      } else if (before?.closed) {
        // The same list as before the item: go on to the page before it.
        history.back()
      }
      place.current = { hash, note }
    }
  })
  // Attached once: the page can be drawn again while the browser is still
  // telling its listeners about a step, and one replaced then isn't told.
  useEffect(() => {
    const stepped = () => step.current()
    window.addEventListener('popstate', stepped)
    return () => window.removeEventListener('popstate', stepped)
  }, [])
  useEffect(() => {
    const dismiss = (e: Event) => {
      if (!popup.current?.contains(e.target as Node)) setMenu(undefined)
    }
    const key = (e: KeyboardEvent) => {
      if (dlg) return
      if (e.key === 'Escape') {
        if (menu) setMenu(undefined)
        else if (drawer) slide(false)
        else if (checked.length) select([])
        else if (q) {
          search('')
          reset()
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        input.current?.focus()
      }
      if (e.key === '/' && !(e.target as HTMLElement).matches('input,select,textarea')) {
        e.preventDefault()
        input.current?.focus()
      }
    }
    const hide = () => setMenu(undefined)
    window.addEventListener('pointerdown', dismiss)
    window.addEventListener('keydown', key)
    window.addEventListener('scroll', hide)
    window.addEventListener('resize', hide)
    return () => {
      window.removeEventListener('pointerdown', dismiss)
      window.removeEventListener('keydown', key)
      window.removeEventListener('scroll', hide)
      window.removeEventListener('resize', hide)
    }
  })
  async function execute(next: Catalog, action: string, after = close) {
    if (busy) return
    pending(true)
    try {
      await commit(data.items, action, next)
      after()
      notify(action)
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Could not save this change.'
      warn(msg)
      notify(msg)
    } finally {
      pending(false)
    }
  }
  async function update(part: Catalog, action: string) {
    const merged = mergeScope(catalog, workspace, part)
    await commit(data.items, action, merged)
    if (part.team?.current !== whole.team?.current) {
      close()
      reset()
      search('')
      setUndoImport([])
    }
    notify(action)
  }
  async function updateScoped(part: Catalog, action: string) {
    const known = new Set(local.entries.map((e) => e.id))
    await update(
      {
        ...part,
        collections: whole.collections,
        entries: [...part.entries, ...whole.entries.filter((e) => !known.has(e.id))],
      },
      action,
    )
  }
  async function saveRecord(row: RecordItem) {
    const current = local.entries.find((e) => e.id === row.id)
    if (current?.kind !== 'record' || !canLog(local, current)) throw Error('This record is locked.')
    let next: RecordItem = pinEvidence(row, data.items, row)
    if (reviewState(current) === 'Approved') {
      // Only operational progress, never signed fields or review snapshots, may be appended.
      next = {
        ...current,
        modified: row.modified,
        progress: row.progress,
        occurrences: row.occurrences,
        expenseLedger: row.expenseLedger,
      }
    }
    if (next.occurrences?.length === (current.occurrences?.length ?? 0) + 1) {
      next = {
        ...next,
        occurrences: [
          {
            ...next.occurrences[0],
            id: id(),
            by: person.name,
            approvedAt:
              current.reviews?.at(-1)?.state === 'Approved' ? current.reviews.at(-1)?.at : undefined,
          },
          ...(current.occurrences ?? []),
        ],
      }
    }
    await update({ ...whole, entries: upsert(whole.entries, next) }, row.name + ' updated')
  }
  function createExpense(unit = currency) {
    if (readOnly) return
    const template =
      local.templates.find((t) => t.id === workspace + '-recurring' && !t.archived) ??
      local.templates.find((t) => t.id === workspace + '-expense' && !t.archived)
    if (!template) return notify('Restore an expense template in Templates first.')
    show({ kind: 'editor', create: 'record', template, currency: unit })
  }
  function addRelated(parent: Entry, service: boolean) {
    const t = local.templates.find(
      (t) => t.id === workspace + (service ? '-service' : '-log') && !t.archived,
    )
    show({ kind: 'editor', create: 'record', template: t, parent })
  }
  async function importRows(items: Entry[]) {
    if (readOnly || !items.length) return
    const edits = items.map((x, i) => ({
      ...filed(x, [...whole.entries, ...items.slice(0, i)]),
      created: x.created ?? x.modified,
      ...(manager ? {} : { assignee: person.name, branch: person.branch }),
    }))
    await update(
      { ...whole, entries: [...edits, ...whole.entries] },
      'Imported ' + items.length + (items[0].kind === 'tool' ? ' tools' : ' expenses'),
    )
    setUndoImport(edits)
    close()
    reset()
    search('')
  }
  async function revertImport() {
    const keys = new Set(undoImport.map((i) => i.id))
    if (
      undoImport.some(
        (x) => JSON.stringify(whole.entries.find((e) => e.id === x.id)) !== JSON.stringify(x),
      ) ||
      whole.entries.some(
        (x) =>
          keys.has(x.relatedId || '') ||
          (x.kind === 'subscription' && keys.has(x.toolId || '')) ||
          (x.kind === 'record' && [...keys].some((k) => JSON.stringify(x.values).includes(k))),
      )
    )
      return notify('These entries have changed or been linked. Review them individually.')
    try {
      await update({ ...whole, entries: whole.entries.filter((e) => !keys.has(e.id)) }, 'Import undone')
      setUndoImport([])
    } catch (e) {
      notify((e as Error).message)
    }
  }
  async function save(row: Entry, uploads: File[] = [], payment = false) {
    const prior = whole.entries.find((x) => x.id === row.id)
    if (readOnly || !canEdit(whole, prior) || row.workspace !== workspace)
      throw Error('Editing is unavailable for this entry.')
    const next = uploads.length ? importFiles(data.items, workspace, ROOT, uploads) : data.items
    const newIds = next
      .slice(data.items.length)
      .filter((f) => !f.tint)
      .map((f) => f.id)
    row = pinEvidence({ ...filed(row, whole.entries), attachments: [...row.attachments, ...newIds] }, next)
    const templates =
      row.kind === 'record' &&
      manager &&
      !row.template.localOnly &&
      !catalog.templates.some((t) => t.id === row.template.id && t.version >= row.template.version)
        ? upsert(catalog.templates, row.template)
        : catalog.templates
    let entries = upsert(catalog.entries, row)
    if (row.kind === 'subscription' && row.toolId)
      entries = entries.map((x) =>
        x.id === row.toolId && x.kind === 'tool' && x.workspace === workspace && canEdit(whole, x)
          ? { ...x, access: 'Subscription' }
          : x,
      )
    const message = payment ? 'Payment history updated · ' + row.name : row.name + ' saved'
    await commit(next, message, { ...catalog, entries, templates })
    // Take the form off the page before moving on. While it is there, it asks
    // whether to discard what was in fact just saved.
    flushSync(close)
    notify(message)
    if (!payment) {
      // An edit leaves the person where they were.
      if (prior || (view === 'expenses' && row.kind === 'record' && isExpense(row))) {
        modal('detail', row.id)
        return
      }
      const next = sections[row.kind]
      if (next !== view) afterSave.current = row.id
      go(next)
      if (next === view) modal('detail', row.id)
    }
  }
  const toggle = (x: Entry) =>
    execute(
      {
        ...catalog,
        entries: catalog.entries.map((a) => (a.id === x.id ? { ...a, favorite: !x.favorite } : a)),
      },
      (x.favorite ? 'Unstarred ' : 'Starred ') + x.name,
      () => {},
    )
  const base = isSearch
    ? rows.filter((x) => matches(recordText(x), q))
    : home
      ? rows.filter((x) => x.kind === recent)
      : inTrash
        ? local.entries.filter((x) => x.deleted)
        : ren
          ? plans.filter(
              (x) =>
                whenDue === 'All dates' ||
                (whenDue === 'Overdue'
                  ? x.renewal < day()
                  : x.renewal >= day() && x.renewal <= shift(whenDue === 'Next 7 days' ? 7 : 30)),
            )
          : view === 'favorites'
            ? rows.filter((x) => x.favorite)
            : collection
              ? rows.filter((x) => x.collections.includes(collection.id))
              : rows.filter((x) => x.kind === kind)
  let results = applyQuery(base, home ? emptyQuery() : query)
  if (!ren && !query.sortField)
    results = results.sort((a, b) =>
      order === 'Name Z–A'
        ? b.name.localeCompare(a.name)
        : order === 'Recently added'
          ? (b.created ?? b.modified) - (a.created ?? a.modified)
          : order === 'Name'
            ? a.name.localeCompare(b.name)
            : order === 'Oldest'
              ? a.modified - b.modified
              : (b.deleted || b.modified) - (a.deleted || a.modified),
    )
  if (home) results = results.slice(0, 5)
  const selected = results.filter((x) => checked.includes(x.id)),
    ids = selected.map((x) => x.id)
  const listTools = ((home && recent === 'tool') || view === 'tools') && !isSearch
  const listSubs = (ren || view === 'subscriptions') && !isSearch
  const listRecords = (view === 'records' || (home && recent === 'record')) && !isSearch
  function selectAll() {
    select(selected.length === results.length ? [] : results.map((x) => x.id))
  }
  function switchMode(value: Mode) {
    setViewMode(value)
    localStorage.setItem('tt03-layout-' + workspace + '-' + view, value)
  }
  const mode = viewMode === 'cards' && !home
  const controls = {
    rows: base,
    query,
    change: (q: Query) => {
      setQuery(q)
      select([])
    },
    workspace,
    scope: view + (collectionId || '') + '-' + person.id,
  }
  const countTitle = results.length + ' ' + (results.length === 1 ? 'item' : 'items')
  const filtersActive = queryCount(query)
  function heading(x: Entry) {
    const sub =
      x.kind === 'subscription'
        ? chargeLabel(x) + ' · ' + x.cycle.toLowerCase()
        : x.kind === 'record'
          ? x.template.name
          : x.website.replace(/^https?:\/\/(www\.)?/i, '').split('/')[0]
    return (
      <button className="entity" onClick={() => open(x)}>
        <Logo row={x} />
        <span className="name-stack">
          <b className="truncate">{x.name}</b>
          <small className="truncate">{sub || x.category || tag(x)}</small>
        </span>
        {x.favorite && !home && <Star size={14} fill="#ffbe39" color="#c07800" />}
      </button>
    )
  }
  function render(x: Entry) {
    const on = checked.includes(x.id)
    const featured = x.kind === 'record' ? featuredFields(x, rows, files) : []
    const review = x.kind === 'record' ? reviewState(x) : 'Open'
    const label =
      x.kind === 'subscription' ? chargeLabel(x) : x.kind === 'tool' ? x.access : x.template.name
    const ctrl = !home && (
      <Selection
        label={'Select ' + x.name}
        checked={on}
        onChange={() => select(on ? checked.filter((a) => a !== x.id) : [...checked, x.id])}
      />
    )
    const more = (
      <Icon label={'Actions for ' + x.name} className="more" onClick={(e) => context(e, x.id, 350)}>
        <Ellipsis />
      </Icon>
    )
    const status = (
      <span className={'status ' + (review === 'Open' ? x.status : review)}>
        {review === 'Open' ? x.status : review}
      </span>
    )
    const right = x.kind === 'subscription' ? calendar(x.renewal) : when(x.modified)
    const onContextMenu = (e: React.MouseEvent) => context(e, x.id, 350)
    if (mode)
      return (
        <article
          key={x.id}
          className={'entity-card panel' + (on ? ' picked' : '')}
          onContextMenu={onContextMenu}
        >
          <div className="row">
            {ctrl}
            {heading(x)}
            {more}
          </div>
          {!!featured.length && (
            <dl className="record-tiles">
              {featured.map((f) => (
                <div key={f.label}>
                  <dt>{f.label}</dt>
                  <dd>{f.value}</dd>
                </div>
              ))}
            </dl>
          )}
          {!featured.length && (
            <p>
              {x.kind === 'subscription'
                ? label + ' · ' + x.cycle
                : x.description || x.category || tag(x)}
            </p>
          )}
          <div className="row">
            {status}
            <small className="push">{right}</small>
          </div>
        </article>
      )
    return (
      <div key={x.id} className={'data-row' + (on ? ' picked' : '')} onContextMenu={onContextMenu}>
        {ctrl}
        {heading(x)}
        <span className="hide-md truncate">
          {listRecords && featured.length ? (
            <span className="record-col">
              {featured.slice(0, 2).map((f) => (
                <small key={f.label} className="truncate">
                  {f.label} · {f.value}
                </small>
              ))}
            </span>
          ) : listSubs ? (
            x.kind === 'subscription' ? (
              x.plan || x.cycle
            ) : (
              ''
            )
          ) : listTools || listRecords ? (
            x.category || '—'
          ) : (
            tag(x)
          )}
        </span>
        <span className="hide-sm truncate">
          {listSubs ? (x.kind === 'subscription' ? x.seats : '') : departments(x).join(', ') || '—'}
        </span>
        <span className="access-cell truncate">
          {listTools ? label : inTrash ? when(x.deleted!) : right}
        </span>
        <div className="status-cell">
          {ren && x.kind === 'subscription' ? (
            <button
              className={'due-action ' + (x.renewal <= shift(3) ? 'urgent' : '')}
              onClick={() => modal('payment', x.id)}
            >
              {relative(x.renewal)}
            </button>
          ) : (
            status
          )}
        </div>
        {more}
      </div>
    )
  }
  const menuButton = (name: string, icon: ReactNode, fn: () => void, danger = false) => (
    <button
      key={name}
      className={danger ? 'danger' : ''}
      onClick={() => {
        setMenu(undefined)
        fn()
      }}
    >
      {icon}
      {name}
    </button>
  )
  function adjust(status: 'Trash' | 'Restore' | 'Remove permanently' | 'Collect', keys: string[]) {
    if (
      readOnly ||
      keys.some(
        (k) =>
          !canEdit(
            local,
            local.entries.find((e) => e.id === k),
          ),
      )
    )
      return notify('Some selected entries are locked or read-only.')
    if (
      status === 'Remove permanently' &&
      keys.some((k) => local.entries.some((x) => x.id === k && planProtected(x)))
    )
      return notify('Entries with payment history are kept in the archive.')
    setTarget(addable(keys)[0]?.id || '')
    modal(status, keys[0], { ids: keys })
  }
  // Collections these entries can go in: the person's own, or for tools, ones
  // whose owner lets others add.
  function addable(keys: string[]) {
    const kinds = local.entries.filter((x) => keys.includes(x.id)).map((x) => x.kind)
    return local.collections.filter((g) => canAddTo(local, g, kinds))
  }
  async function apply() {
    const keys = dlg?.ids || [dlg!.key!],
      action = dlg!.kind
    const chosen = local.entries.filter((e) => keys.includes(e.id))
    if (readOnly || chosen.length !== keys.length || chosen.some((e) => !canEdit(local, e)))
      return warn('Editing these entries is unavailable.')
    if (action === 'Remove permanently' && chosen.some(planProtected))
      return warn('Payment history must be preserved.')
    const entries = catalog.entries
      .filter((x) => action !== 'Remove permanently' || !keys.includes(x.id))
      .map((x) => {
        if (
          action === 'Remove permanently' &&
          x.kind === 'subscription' &&
          keys.includes(x.toolId || '')
        )
          return { ...x, toolId: undefined }
        if (!keys.includes(x.id)) return x
        return action === 'Collect'
          ? { ...x, collections: [...new Set([...x.collections, target])] }
          : { ...x, deleted: action === 'Trash' ? Date.now() : undefined }
      })
    const verb =
      action === 'Collect'
        ? 'Added to collection'
        : action === 'Restore'
          ? 'Restored'
          : action === 'Trash'
            ? 'Moved to trash'
            : 'Deleted permanently'
    await execute(
      { ...catalog, entries },
      verb + ' · ' + (keys.length === 1 ? opened?.name : keys.length + ' items'),
      () => {
        close()
        select([])
      },
    )
  }
  const navContent = (
    <>
      <a href="#/overview" onClick={() => go('overview')}>
        <Brand />
      </a>
      <button className="workspace-switch" onClick={(e) => context(e, 'workspace', 154 + 44 * (team?.api.teams().length ?? 0), true)}>
        <span className={'space-mark ' + workspace}>
          {workspace === 'team' ? <Building2 /> : <UserRound />}
        </span>
        <span>
          <b>{spaces[workspace]}</b>
          <small>
            {workspace === 'team'
              ? (whole.team || enabled.demo ? person.role : 'Not set up') + (enabled.demo ? ' · Demo' : '')
              : enabled.demo
                ? 'Personal · Local'
                : 'Personal'}
          </small>
        </span>
        <ChevronsUpDown size={17} />
      </button>
      <nav aria-label="Workspace">
        {nav
          .filter(([k]) => workspace === 'team' || !['team', 'explore'].includes(k))
          .filter(([k]) => enabled.view(k))
          .filter(([k]) => !noTeam || k === 'team')
          .map(([key, name, Glyph]) => (
            <button
              key={key}
              aria-current={view === key && !isSearch ? 'page' : undefined}
              onClick={() => go(key)}
            >
              <Glyph />
              {name}
              {key === 'team' && !!pendingReviews.length && (
                <span
                  className="renew-count"
                  title="Awaiting review"
                  aria-label={pendingReviews.length + ' awaiting review'}
                >
                  {pendingReviews.length}
                </span>
              )}
              {key === 'calendar' && !!soon.length && (
                <span className="renew-count" title="Due within seven days, including overdue">
                  {soon.length}
                </span>
              )}
            </button>
          ))}
      </nav>
{enabled.collections && !noTeam && (
      <nav className="pinned" aria-label="Collections">
        <div className="navtitle row">
          Collections
          {manager && (
            <Icon className="push" label="New collection" onClick={() => startCollection()}>
              <Plus />
            </Icon>
          )}
        </div>
        {local.collections.map((x) => (
          <button
            key={x.id}
            aria-current={collection?.id === x.id && !isSearch ? 'page' : undefined}
            onClick={() => go('collection/' + x.id)}
          >
            <Folder size={18} color={x.color} fill={x.color + '25'} />
            <span className="truncate">{x.name}</span>
          </button>
        ))}
        {manager && !local.collections.length && (
          <button onClick={() => startCollection()}>Create a collection</button>
        )}
      </nav>
      )}
      <div className="bottomside">
        <nav aria-label="Workspace options">
          {enabled.files && (
            <button onClick={() => go('files')}>
              <Paperclip />
              DonLoft files
            </button>
          )}
          <button onClick={() => go('bin')} aria-current={inTrash ? 'page' : undefined}>
            <Trash2 />
            Trash
          </button>
          <button onClick={() => modal('Settings')}>
            <Settings />
            Settings
          </button>
        </nav>
      </div>
    </>
  )
  return (
    <div className="shell tracker">
      {drawer && <button className="scrim" onClick={() => slide(false)} aria-label="Close navigation" />}
      <aside className={'sidebar ' + (drawer ? 'drawer' : '')}>{navContent}</aside>
      <div className="content" inert={drawer}>
        <header className="top">
          <Icon label="Open navigation" className="mobile" onClick={() => slide(true)}>
            <Menu />
          </Icon>
          <div className="search">
            <Search size={19} />
            <input
              ref={input}
              type="text"
              placeholder="Search tools, subscriptions, records…"
              aria-label="Search workspace"
              value={q}
              onChange={(e) => {
                if (e.target.value.trim()) select([])
                else reset()
                search(e.target.value)
              }}
            />
            {q ? (
              <Icon
                label="Clear search"
                onClick={() => {
                  search('')
                  reset()
                }}
              >
                <X />
              </Icon>
            ) : (
              <kbd>Ctrl K</kbd>
            )}
          </div>
          <div className="top-tools">
            <Icon label="Help" className="help" onClick={() => modal('Help')}>
              <CircleHelp />
            </Icon>
            <Icon label="Notifications" className="notify" onClick={() => modal('Notifications')}>
              <Bell />
              {news > 0 && <i />}
            </Icon>
            <button
              className="avatar"
              title={profileName}
              aria-label="Profile menu"
              onClick={(e) => context(e, 'profile', 276)}
            >
              {person.id === 'alex' ? (
                <img src={photo('alex')} alt="" />
              ) : (
                <b>{person.name.charAt(0)}</b>
              )}
            </button>
          </div>
        </header>
        <main className="main">
          {!enabled.demo && <DeletionNotice control={deletion} />}
          <div className="page-head">
            <div>
              <h1>{title}</h1>
              <p className="dashboard-sub">
                {special
                  ? specials[view]
                  : home
                    ? new Date().toLocaleDateString('en-GB', {
                        weekday: 'long',
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                      })
                    : ren
                      ? 'Review billing dates and record payments.'
                      : inTrash
                        ? 'Restore items or remove them permanently.'
                        : countTitle + ' · ' + spaces[workspace]}
              </p>
            </div>
            <div className="actions">
              {collection && ownsCollection(local, collection) && !isSearch && (
                <Icon label="Manage collection" onClick={() => startCollection(collection)}>
                  <Settings />
                </Icon>
              )}
              {home && choices.length > 1 && (
                <label className="range">
                  <select
                    aria-label="Dashboard currency"
                    value={currency}
                    onChange={(e) => currencyChange(e.target.value as Money)}
                  >
                    {choices.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                  <ChevronDown size={14} />
                </label>
              )}
              {listTools && !home && !readOnly && (
                <button className="btn import-head" onClick={() => modal('import')}>
                  <FileUp />
                  Import CSV
                </button>
              )}
              {listSubs && !ren && (
                <button className="btn import-head" onClick={() => exportLedger(ledger)}>
                  <FileSpreadsheet />
                  All payments CSV
                </button>
              )}
              {!readOnly &&
                !inTrash &&
                !starting &&
                (!special || view === 'calendar') &&
                ((kind && !isSearch) || ren ? (
                  <button className="btn primary" onClick={() => add(kind || 'subscription')}>
                    <Plus />
                    {kind === 'tool'
                      ? 'Add tool'
                      : kind === 'record'
                        ? 'New record'
                        : 'Add subscription'}
                  </button>
                ) : (
                  <button className="btn primary" onClick={(e) => context(e, 'new', 184)}>
                    <Plus />
                    Add new
                    <ChevronDown size={15} />
                  </button>
                ))}
            </div>
          </div>
          {home && undoReset && (
            <aside className="review-note">
              Studio North has been reset.{' '}
              <button className="text-btn" onClick={() => undoReset().catch((e) => notify(e.message))}>
                Undo reset
              </button>
            </aside>
          )}
          {listTools && !home && (
            <ToolShortcuts
              rows={base}
              query={query}
              change={(q) => {
                setQuery(q)
                select([])
              }}
              categories={() => modal('categoryPicker')}
            />
          )}
          {((view === 'tools' && undoImport[0]?.kind === 'tool') ||
            (view === 'expenses' && undoImport[0]?.kind === 'record')) &&
            !isSearch &&
            !readOnly && (
              <aside className="review-note">
                {undoImport.length} {undoImport[0].kind === 'tool' ? 'tools' : 'expenses'} imported{' '}
                <button className="text-btn" onClick={revertImport}>
                  Undo import
                </button>
                <Icon label="Dismiss" onClick={() => setUndoImport([])}>
                  <X />
                </Icon>
              </aside>
            )}
          {special && view === 'expenses' && (
            <Expenses
              catalog={local}
              space={spaces[workspace]}
              workspace={workspace}
              open={open}
              create={createExpense}
              importCSV={() => modal('expenseImport')}
              readOnly={readOnly}
            />
          )}
          {special && view === 'team' && workspace === 'team' && (
            <Team catalog={whole} update={update} open={open} server={team} />
          )}
          {special && view === 'explore' && workspace === 'team' && (
            <Explore catalog={whole} update={update} />
          )}
          {special && workspace === 'personal' && ['team', 'explore'].includes(view) && (
            <div className="panel empty">
              <p>Switch to your team workspace to continue.</p>
              <button className="btn" onClick={() => switchSpace('team')}>
                Switch to {spaces.team}
              </button>
            </div>
          )}
          {special && view === 'templates' && (
            <Templates
              workspace={workspace}
              catalog={local}
              save={async (t: Template) => {
                if (!manager) throw Error('Template management requires a supervisor.')
                await update(
                  { ...whole, templates: upsert(whole.templates, t) },
                  'Template saved · ' + t.name,
                )
              }}
              useTemplate={(t: Template) => {
                if (readOnly) return notify('Your current role is read-only.')
                show({ kind: 'editor', create: 'record', template: t })
              }}
              readOnly={readOnly}
              allowPublish={manager}
            />
          )}
          {special && view === 'calendar' && (
            <Calendar
              workspace={workspace}
              rows={local.entries}
              open={open}
              save={saveRecord}
              pay={(x: Subscription) => modal('payment', x.id)}
              readOnly={readOnly}
              canAct={(e: Entry) => canLog(local, e)}
            />
          )}
          {special && view === 'insights' && (
            <Insights
              rows={rows}
              ledger={ledger}
              currency={currency}
              setCurrency={currencyChange}
              drill={drillTo}
              open={open}
            />
          )}
          {starting && (
            <section className="panel start-panel">
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  const name = String(new FormData(e.currentTarget).get('first') ?? '').trim()
                  modal('editor', undefined, { create: 'subscription', name })
                }}
              >
                <h2>
                  <label htmlFor="start-first">What do you pay for that renews next?</label>
                </h2>
                <div className="row">
                  <input
                    className="input"
                    id="start-first"
                    name="first"
                    maxLength={160}
                    autoComplete="off"
                    placeholder="e.g. Canva, internet, insurance"
                  />
                  <button className="btn primary">Continue</button>
                </div>
              </form>
              <div className="row start-other">
                <span>Something else?</span>
                <button className="text-btn" onClick={() => createExpense()}>
                  Add an expense
                </button>
                <button className="text-btn" onClick={() => add('tool')}>
                  Add a tool
                </button>
                <button className="text-btn" onClick={() => go('templates')}>
                  Use a template
                </button>
                <button className="text-btn" onClick={() => showStart(false)}>
                  Skip to the overview
                </button>
              </div>
            </section>
          )}
          {home && !starting && (
            <Overview
              rows={rows}
              ledger={ledger}
              currency={currency}
              pendingReviews={pendingReviews}
              answers={answers}
              showAnswers={() => modal('Notifications')}
              go={go}
              drill={drillTo}
              open={open}
            />
          )}
          {listSubs && !ren && (
            <div className="totals">
              {choices.map((m) => (
                <div className="panel" key={m}>
                  <small>Monthly plan cost · All active plans</small>
                  <h2>
                    {money(
                      plans.filter((x) => x.currency === m).reduce((n, s) => n + monthly(s), 0),
                      m,
                    )}
                  </h2>
                </div>
              ))}
            </div>
          )}
          {ren && (
            <div className="tabs">
              {['All dates', 'Overdue', 'Next 7 days', 'Next 30 days'].map((x) => (
                <button
                  key={x}
                  aria-pressed={whenDue === x}
                  onClick={() => {
                    period(x)
                    select([])
                  }}
                >
                  {x}
                </button>
              ))}
            </div>
          )}
          {!special && !starting && (
            <section className={'inventory ' + (!mode ? 'panel' : '')}>
              {home ? (
                <div className="panel-head">
                  <div className="recent-switch">
                    <button aria-pressed={recent === 'tool'} onClick={() => setRecent('tool')}>
                      Recent tools
                    </button>
                    <button aria-pressed={recent === 'record'} onClick={() => setRecent('record')}>
                      Records
                    </button>
                  </div>
                  <button className="text-btn" onClick={() => go(sections[recent])}>
                    View all
                  </button>
                </div>
              ) : (
                <div className="table-bar">
                  <button
                    className={'btn ' + (filtersActive ? 'tinted' : '')}
                    onClick={() => modal('Filters')}
                  >
                    <Filter />
                    Filters{filtersActive ? ' (' + filtersActive + ')' : ''}
                  </button>
                  {!ren && (
                    <button className="btn" onClick={(e) => context(e, 'sort', 150, true)}>
                      <ArrowUpDown />
                      {sortName(order)}
                    </button>
                  )}
                  <div className="push row">
                    <Icon
                      label="Export visible rows as CSV"
                      disabled={!results.length}
                      onClick={() => csv(results, title)}
                    >
                      <Download />
                    </Icon>
                    {listTools && !readOnly && (
                      <Icon className="mobile" label="Import CSV" onClick={() => modal('import')}>
                        <FileUp />
                      </Icon>
                    )}
                    {listSubs && (
                      <Icon
                        className="mobile"
                        label="Download all payments CSV"
                        onClick={() => exportLedger(ledger)}
                      >
                        <FileSpreadsheet />
                      </Icon>
                    )}
                  </div>
                </div>
              )}
              {!home && (
                <SavedViews
                  {...controls}
                  mode={viewMode}
                  setMode={switchMode}
                  search={q}
                  setSearch={search}
                  order={order}
                  setOrder={sort}
                />
              )}
              {!!selected.length && (
                <div className="bulk">
                  <Icon label="Clear selection" onClick={() => select([])}>
                    <X />
                  </Icon>
                  {selected.length} selected{' '}
                  <button className="text-btn" onClick={selectAll}>
                    Select all
                  </button>
                  <div className="row push">
                    <Icon label="Export selection" onClick={() => csv(selected, title)}>
                      <Download />
                    </Icon>
                    {readOnly ? null : inTrash ? (
                      <Icon label="Restore selected" onClick={() => adjust('Restore', ids)}>
                        <RotateCcw />
                      </Icon>
                    ) : (
                      <>
                        {manager && enabled.collections && (
                          <Icon label="Collect selected" onClick={() => adjust('Collect', ids)}>
                            <FolderPlus />
                          </Icon>
                        )}
                        <Icon label="Trash selected" onClick={() => adjust('Trash', ids)}>
                          <Trash2 />
                        </Icon>
                      </>
                    )}
                  </div>
                </div>
              )}
              {results.length && !home && viewMode === 'table' && query.columns?.length ? (
                <ColumnTable
                  query={query}
                  rows={results}
                  files={files}
                  open={open}
                  checked={checked}
                  select={select}
                />
              ) : results.length && !home && !['cards', 'table'].includes(viewMode) ? (
                <OtherView rows={results} mode={viewMode} open={open} />
              ) : results.length ? (
                <div className={(mode ? 'entity-grid' : 'rows') + (home ? ' dashboard-rows' : '')}>
                  {!mode && (
                    <div className="data-row data-head">
                      {!home && (
                        <Selection
                          checked={selected.length === results.length}
                          onChange={selectAll}
                          label="Select all"
                        />
                      )}
                      <span>
                        {listTools
                          ? 'Tool name'
                          : listSubs
                            ? 'Subscription'
                            : listRecords
                              ? 'Record name'
                              : 'Name'}
                      </span>
                      <span className="hide-md">
                        {listRecords
                          ? 'Key fields'
                          : listTools
                            ? 'Category'
                            : listSubs
                              ? 'Plan'
                              : 'Type'}
                      </span>
                      <span className="hide-sm">{listSubs ? 'Seats' : 'Department'}</span>
                      <span className="access-cell">
                        {listTools
                          ? 'Access type'
                          : listSubs
                            ? 'Next renewal'
                            : inTrash
                              ? 'Deleted'
                              : 'Modified'}
                      </span>
                      <span>{ren ? 'Due' : 'Status'}</span>
                      <span />
                    </div>
                  )}
                  <Growing rows={results} list={[view, collectionId, q, order, whenDue, JSON.stringify(query)].join('|')}>
                    {render}
                  </Growing>
                </div>
              ) : (
                <div className="empty">
                  <Boxes size={32} />
                  <h2>
                    {inTrash
                      ? 'Trash is empty'
                      : filtersActive || isSearch
                        ? 'No matching items'
                        : ren
                          ? 'No renewals in this period'
                          : 'Nothing here yet'}
                  </h2>
                  {!!(filtersActive || isSearch) ? (
                    <button
                      className="btn"
                      onClick={() => {
                        reset()
                        search('')
                      }}
                    >
                      Clear filters and search
                    </button>
                  ) : collection && ownsCollection(local, collection) ? (
                    <button className="btn" onClick={() => startCollection(collection)}>
                      Choose items
                    </button>
                  ) : home && !readOnly ? (
                    <button className="btn" onClick={() => add('tool')}>
                      Add a tool
                    </button>
                  ) : null}
                </div>
              )}
            </section>
          )}
        </main>
      </div>
      {menu && (
        <div
          className="popover"
          ref={popup}
          style={{ top: menu.y, left: menu.x, maxHeight: 'calc(100dvh - ' + (menu.y + 8) + 'px)' }}
        >
          {menu.key === 'new' && (
            <>
              {menuButton('Add tool', <Boxes />, () => add('tool'))}
              {enabled.kind('subscription') &&
                menuButton('Add subscription', <CreditCard />, () => add('subscription'))}
              {enabled.kind('record') &&
                menuButton('New expense', <ReceiptText />, () => {
                  setMenu(undefined)
                  createExpense()
                })}
              {enabled.kind('record') && menuButton('New record', <ClipboardList />, () => add('record'))}
              {enabled.collections && <hr />}
              {enabled.collections &&
                manager &&
                menuButton('New collection', <FolderPlus />, () => startCollection())}
            </>
          )}
          {menu.key === 'sort' &&
            ['Latest', 'Recently added', 'Oldest', 'Name', 'Name Z–A'].map((k) =>
              menuButton(
                sortName(k),
                order === k ? <Check /> : <ArrowUpDown />,
                () => {
                  sort(k)
                  setQuery({ ...query, sortField: undefined })
                },
              ),
            )}
          {menu.key === 'workspace' && (
            <>
              <small>Switch workspace</small>
              {team?.api.teams().map((t) =>
                menuButton(
                  t.name,
                  workspace === 'team' && t.id === team.api.current() ? <Check /> : <Building2 />,
                  () => {
                    slide(false)
                    team.open(t.id)
                  },
                ),
              )}
              {(['team', 'personal'] as const).filter((w) => w === 'personal' || (enabled.teamWorkspace && !team?.api.teams().length)).map((w) =>
                menuButton(
                  !enabled.demo && w === 'team' && !data.catalog?.team
                    ? 'Set up or join a team'
                    : spaces[w],
                  w === workspace ? <Check /> : w === 'team' ? <Building2 /> : <UserRound />,
                  () => {
                    slide(false)
                    switchSpace(w)
                  },
                ),
              )}
              {!!team?.api.teams().length && (
                <>
                  <hr />
                  {menuButton('Start or join another team', <Plus />, () => {
                    slide(false)
                    team.add()
                  })}
                </>
              )}
            </>
          )}
          {menu.key === 'profile' && (
            <>
              <b className="pop-name">{person.id === 'alex' ? profileName : person.name}</b>
              <small>{workspace === 'personal' ? 'Personal' : person.role}
                {enabled.demo ? ' · Local sample' : ''}
              </small>
              {menuButton(
                'Notifications' + (news ? ' (' + news + ')' : ''),
                <Bell />,
                () => modal('Notifications'),
              )}
              {menuButton('Preferences', <SlidersHorizontal />, () => modal('Profile'))}
              {enabled.connections && menuButton('Connections', <Link2 />, () => modal('Connections'))}
              <hr />
              {menuButton('Settings', <Settings />, () => modal('Settings'))}
              {manager && menuButton('Activity', <Activity />, () => modal('Activity'))}
              {menuButton('Help', <CircleHelp />, () => modal('Help'))}
              {menuButton('Sign out', <LogOut />, leave)}
              {everywhere && menuButton('Sign out of all connected apps', <LogOut />, leaveEverywhere)}
            </>
          )}
          {popupRow &&
            (!canEdit(local, popupRow) ? (
              <>
                {!inTrash && menuButton('View details', <Eye />, () => open(popupRow))}
                <small>Read-only item</small>
              </>
            ) : inTrash ? (
              <>
                {menuButton('Restore', <RotateCcw />, () => adjust('Restore', [popupRow.id]))}
                {planProtected(popupRow) ? (
                  <small>Retained for payment history</small>
                ) : (
                  menuButton(
                    'Delete permanently',
                    <Trash2 />,
                    () => adjust('Remove permanently', [popupRow.id]),
                    true,
                  )
                )}
              </>
            ) : (
              <>
                {menuButton('View details', <Eye />, () => open(popupRow))}
                {menuButton('Edit', <Pencil />, () =>
                  modal('editor', popupRow.id, { create: popupRow.kind }),
                )}
                {popupRow.kind === 'subscription' &&
                  popupRow.status === 'Active' &&
                  menuButton('Record payment', <CalendarCheck />, () => modal('payment', popupRow.id))}
                {popupRow.kind === 'tool' &&
                  enabled.kind('subscription') &&
                  menuButton('Add subscription', <CreditCard />, () => add('subscription', popupRow.id))}
                {menuButton(popupRow.favorite ? 'Remove star' : 'Star', <Star />, () =>
                  toggle(popupRow),
                )}
                {manager &&
                  enabled.collections &&
                  menuButton('Add to collection', <FolderPlus />, () =>
                    adjust('Collect', [popupRow.id]),
                  )}
                <hr />
                {menuButton('Move to trash', <Trash2 />, () => adjust('Trash', [popupRow.id]), true)}
              </>
            ))}
        </div>
      )}
      {dlg?.kind === 'editor' && dlg.create && (
        <Editor
          kind={dlg.create}
          initialAccess={view === 'tools' ? query.access : undefined}
          initialCategory={view === 'tools' ? query.category : undefined}
          useTemplate={dlg.template}
          currency={dlg.currency ?? currency}
          initialName={dlg.name}
          parent={dlg.parent}
          {...{ workspace, files, save, close }}
          entry={opened}
          catalog={local}
          collection={collection && ownsCollection(local, collection) ? collection.id : undefined}
          linkTool={rows.find((x) => x.id === dlg.from && x.kind === 'tool') as Tool | undefined}
        />
      )}
      {opened && (dlg?.kind === 'detail' || dlg?.kind === 'payment') && (
        <RecordDetail
          key={opened.id}
          row={opened}
          catalog={local}
          paying={dlg.kind === 'payment'}
          update={updateScoped}
          saveRecord={saveRecord}
          addRelated={addRelated}
          {...{ files, close, open }}
          edit={() => modal('editor', opened.id, { create: opened.kind })}
          star={() => toggle(opened)}
          remove={() => adjust('Trash', [opened.id])}
          showFile={(x, version) => modal('evidence', x.id, { from: opened.id, version })}
          addPlan={() => add('subscription', opened.id)}
          save={(x) => save(x, [], true)}
        />
      )}
      {dlg?.kind === 'evidence' && (
        <Evidence
          file={currentFile}
          versionId={dlg.version ?? rows.find((x) => x.id === dlg.from)?.pins?.[dlg.key!]}
          close={() => modal('detail', dlg.from)}
          manage={readOnly ? undefined : () => modal('file', dlg.key, { from: dlg.from })}
        />
      )}
      {currentFile && dlg?.kind === 'file' && (
        <Detail
          item={currentFile}
          initial="Details"
          close={() => modal('detail', dlg.from)}
          path="DonLoft preview"
          notify={notify}
          share={() => modal('share', currentFile.id, { from: dlg.from })}
          update={async (p, a) => {
            try {
              await commit(
                data.items.map((x) => (x.id === currentFile.id ? { ...x, ...p } : x)),
                a,
              )
              return true
            } catch (e) {
              notify((e as Error).message)
              return false
            }
          }}
        />
      )}
      {currentFile && dlg?.kind === 'share' && (
        <Modal title="Share attachment" close={() => modal('file', currentFile.id, { from: dlg.from })}>
          <SharePanel
            item={currentFile}
            notify={notify}
            update={async (p, a) => {
              try {
                await commit(
                  data.items.map((x) => (x.id === currentFile.id ? { ...x, ...p } : x)),
                  a,
                )
                return true
              } catch {
                return false
              }
            }}
          />
        </Modal>
      )}
      {dlg?.kind === 'expenseImport' && !readOnly && (
        <ExpenseImport catalog={local} workspace={workspace} save={importRows} close={close} />
      )}
      {dlg?.kind === 'categoryPicker' && (
        <CategoryPicker
          rows={base}
          query={query}
          choose={(category) => {
            setQuery({ ...query, category })
            select([])
            close()
          }}
          close={close}
        />
      )}
      {dlg?.kind === 'Backup' && manager && (
        <Modal title="Backup and restore" close={close} styleName="backup-dialog">
          <Backup {...{ data, workspace, restore, notify, close }} />
        </Modal>
      )}
      {dlg?.kind === 'resetDemo' && manager && workspace === 'team' && (
        <ResetDemo close={close} reset={resetDemo} backup={() => modal('Backup')} />
      )}
      {dlg?.kind === 'Filters' && <Filters {...controls} close={close} />}
      {dlg?.kind === 'import' && (
        <ImportCSV workspace={workspace} rows={local.entries} save={importRows} close={close} />
      )}
      {dlg && ['Profile', 'Connections', 'Help'].includes(dlg.kind) && (
        <Preferences
          person={person}
          deletion={enabled.demo ? undefined : deletion}
          workspace={workspace}
          rows={rows}
          close={close}
          notify={notify}
          go={go}
          section={dlg.kind as 'Profile' | 'Connections' | 'Help'}
        />
      )}
      {dlg &&
        ![
          'detail',
          'Backup',
          'expenseImport',
          'categoryPicker',
          'resetDemo',
          'payment',
          'editor',
          'file',
          'share',
          'evidence',
          'import',
          'Filters',
          'Profile',
          'Connections',
          'Help',
        ].includes(dlg.kind) && (
          <Modal
            title={
              dlg.kind === 'collection'
                ? c
                  ? 'Manage collection'
                  : 'New collection'
                : dlg.kind === 'Collect'
                  ? 'Add to collection'
                  : dlg.kind === 'Trash'
                    ? 'Move to trash'
                    : dlg.kind
            }
            close={close}
          >
            {manager && dlg.kind === 'collection' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  const d = new FormData(e.currentTarget)
                  const name = cname.trim()
                  if (
                    !name ||
                    local.collections.some(
                      (a) => a.id !== c?.id && a.name.toLowerCase() === name.toLowerCase(),
                    )
                  )
                    return warn('Choose a unique collection name.')
                  const shared = d.has('shared'),
                    next: Collection = {
                      ...c,
                      id: c?.id || id(),
                      workspace,
                      name,
                      color,
                      shared,
                      shareId: shared ? c?.shareId || id() : undefined,
                    }
                  const entries = catalog.entries.map((x) =>
                    x.workspace !== workspace || x.deleted
                      ? x
                      : {
                          ...x,
                          collections: [
                            ...x.collections.filter((a) => a !== next.id),
                            ...(d.has('x-' + x.id) ? [next.id] : []),
                          ],
                        },
                  )
                  execute(
                    { ...catalog, entries, collections: upsert(catalog.collections, next) },
                    'Saved ' + name,
                    () => go('collection/' + next.id),
                  )
                }}
              >
                <label className="label">
                  Collection name
                  <input
                    value={cname}
                    className="input"
                    required
                    maxLength={60}
                    placeholder="e.g. Store operations"
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <div className="swatches">
                  {palette.map((k, i) => (
                    <button
                      type="button"
                      key={k}
                      aria-label={['Blue', 'Purple', 'Green', 'Orange', 'Rose', 'Slate'][i]}
                      aria-pressed={k === color}
                      onClick={() => paint(k)}
                    >
                      <Folder color={k} fill={k + '25'} size={20} />
                    </button>
                  ))}
                </div>
                <h3>Included items</h3>
                <div className="member-list">
                  {rows.map((x) => (
                    <label key={x.id}>
                      <input
                        name={'x-' + x.id}
                        type="checkbox"
                        defaultChecked={c && x.collections.includes(c.id)}
                      />
                      <span className="truncate">{x.name}</span>
                      <small className="push">{tag(x)}</small>
                    </label>
                  ))}
                </div>
                {enabled.sharing && (
                <>
                <label className="row share-toggle">
                  <input type="checkbox" name="shared" defaultChecked={c?.shared} />
                  {enabled.demo ? 'Enable local read-only link' : 'Enable read-only link'}
                </label>
                <small>
                  Only tool names and categories appear in the preview. Clearing this box revokes the
                  current link.
                </small>
                {c?.shared && (
                  <div className="share-links">
                    <a className="text-btn" href={'#/collection-preview/' + c.shareId}>
                      {enabled.demo ? 'Open local link' : 'Open link'}
                    </a>
                    <button
                      type="button"
                      className="text-btn"
                      onClick={() =>
                        navigator.clipboard
                          ?.writeText(new URL('#/collection-preview/' + c.shareId, location.href).href)
                          .then(() => notify(enabled.demo ? 'Local link copied' : 'Link copied'))
                          .catch(() => warn('Open the link and copy its address.'))
                      }
                    >
                      Copy link
                    </button>
                  </div>
                )}
                </>
                )}
                <footer>
                  {c && (
                    <Icon
                      type="button"
                      label="Delete collection"
                      className="danger"
                      onClick={() => modal('Delete collection', c.id)}
                    >
                      <Trash2 />
                    </Icon>
                  )}
                  <button type="button" className="btn" onClick={close}>
                    Cancel
                  </button>
                  <button className="btn primary" disabled={busy}>
                    Save collection
                  </button>
                </footer>
              </form>
            )}
            {manager && dlg.kind === 'Delete collection' && c && (
              <>
                <p>Remove {c.name} and revoke its {enabled.demo ? 'local ' : ''}link? All items will stay in your workspace.</p>
                <footer>
                  <button className="btn" onClick={close}>
                    Cancel
                  </button>
                  <button
                    className="btn danger primary"
                    onClick={() =>
                      execute(
                        {
                          ...catalog,
                          entries: catalog.entries.map((x) => ({
                            ...x,
                            collections: x.collections.filter((k) => k !== c.id),
                          })),
                          collections: catalog.collections.filter((a) => a.id !== c.id),
                        },
                        'Collection removed',
                        () => go('overview'),
                      )
                    }
                  >
                    Delete collection
                  </button>
                </footer>
              </>
            )}
            {['Trash', 'Restore', 'Remove permanently', 'Collect'].includes(dlg.kind) && (
              <>
                <strong>{(dlg.ids?.length || 0) > 1 ? dlg.ids!.length + ' items' : opened?.name}</strong>
                {dlg.kind === 'Collect' ? (
                  addable(dlg.ids ?? []).length ? (
                    <>
                      <p>Add the selection to this collection. Other memberships are preserved.</p>
                      <select
                        className="input"
                        aria-label="Collection"
                        value={target}
                        onChange={(e) => setTarget(e.target.value)}
                      >
                        {addable(dlg.ids ?? []).map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </>
                  ) : (
                    <button className="btn" onClick={() => startCollection()}>
                      New collection
                    </button>
                  )
                ) : (
                  <p>
                    {dlg.kind === 'Trash'
                      ? 'You can restore these items from Trash. Recorded payments stay in reports. Entries with payment history cannot be purged.'
                      : dlg.kind === 'Restore'
                        ? 'Return these items and their saved details to this workspace.'
                        : 'Item history will also be removed. Separate plans and files stay in place. This cannot be undone.'}
                  </p>
                )}
                <footer>
                  <button className="btn" onClick={close}>
                    Cancel
                  </button>
                  <button
                    disabled={busy || (dlg.kind === 'Collect' && !target)}
                    className={
                      'btn primary ' +
                      (['Trash', 'Remove permanently'].includes(dlg.kind) ? 'danger' : '')
                    }
                    onClick={apply}
                  >
                    {dlg.kind === 'Trash' ? 'Move to trash' : dlg.kind === 'Collect' ? 'Add' : dlg.kind}
                  </button>
                </footer>
              </>
            )}
            {dlg.kind === 'Settings' && (
              <>
                <div className="profile">
                  {person.id === 'alex' ? (
                    <img src={photo('alex')} alt="" />
                  ) : (
                    <b>{person.name.charAt(0)}</b>
                  )}
                  <div>
                    <b>{profileName}</b>
                    <small>
                      {enabled.demo ? 'Sample profile · ' : ''}
                      {spaces[workspace]}
                    </small>
                  </div>
                </div>
                <div className="metric">
                  Dashboard currency
                  <select
                    className="currency"
                    aria-label="Dashboard currency"
                    value={currency}
                    onChange={(e) => currencyChange(e.target.value as Money)}
                  >
                    {currencies.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </div>
                <small>
                  Totals include plans in the selected currency. No exchange rates are applied.
                </small>
                <button className="wide metric" onClick={() => modal('Profile')}>
                  Preferences <ChevronRight size={17} />
                </button>
                {enabled.connections && (
                  <button className="wide metric" onClick={() => modal('Connections')}>
                    Connections <ChevronRight size={17} />
                  </button>
                )}
                {enabled.files && (
                  <button className="wide metric" onClick={() => go('files')}>
                    DonLoft files · Local preview
                    <ChevronRight size={17} />
                  </button>
                )}
                {manager && enabled.backup && (
                  <button className="wide metric" onClick={() => modal('Backup')}>
                    Backup and restore <ArchiveRestore size={17} />
                  </button>
                )}
                {manager && workspace === 'team' && enabled.demo && (
                  <button className="wide metric" onClick={() => modal('resetDemo')}>
                    Reset Studio North demo <ResetIcon size={17} />
                  </button>
                )}
                {manager && (
                  <button className="wide metric" onClick={() => modal('Activity')}>
                    Activity
                    <ChevronRight size={17} />
                  </button>
                )}
                {enabled.demo && (
                  <>
                    <h3>Local review</h3>
                    <p>
                      Anyone using this browser profile can reopen your workspace. Clearing site data
                      deletes changes. Use test data only. AccessLobby and DonLoft are not connected.
                    </p>
                  </>
                )}
                <small>
                  {!enabled.demo
                    ? 'Use Install app or Add to Home Screen in your browser to open Tool Tracker like an app. You need a connection to see or change your items.'
                    : (offline ? 'Offline shell is ready.' : 'Offline shell is not confirmed yet.') +
                      ' Use Install app or Add to Home Screen if available.'}
                </small>
                <footer style={{ flexWrap: 'wrap' }}>
                  <button className="btn" onClick={leave}>
                    <LogOut />
                    Sign out
                  </button>
                  {everywhere && (
                    <button className="btn" onClick={leaveEverywhere}>
                      <LogOut />
                      Sign out of all connected apps
                    </button>
                  )}
                </footer>
              </>
            )}
            {dlg.kind === 'Notifications' && (
              <>
                {answers.map(({ row, answer }) => (
                  <button className="metric wide" key={row.id} onClick={() => open(row)}>
                    <span>
                      {row.name}
                      <small>
                        {answer.state} by {answer.by} on {moment(answer.at)}
                        {answer.note && ': ' + answer.note}
                      </small>
                    </span>
                    <b>{answer.state === 'Returned' ? 'Returned to you' : 'Approved'}</b>
                  </button>
                ))}
                <p>Due now and inside your reminder windows</p>
                {soon.map(({ entry: x, date, detail, event }) => (
                  <button className="metric wide" key={x.id + (event ?? '')} onClick={() => open(x)}>
                    <span>
                      {x.name}
                      <small>{event ? detail + ' · ' + calendar(date) : calendar(date)}</small>
                    </span>
                    <b>{relative(date)}</b>
                  </button>
                ))}
                {!soon.length && <p>No reminders due.</p>}
                <footer>
                  <button className="btn" onClick={() => go('calendar')}>
                    Open calendar
                  </button>
                </footer>
              </>
            )}
            {manager && dlg.kind === 'Activity' && (
              <div className="history">
                {!data.events.some((a) => a.workspace === workspace) && <p>No activity yet.</p>}
                {data.events
                  .filter((a) => a.workspace === workspace)
                  .map((a, i) => (
                    <div key={i}>
                      <Activity size={18} />
                      <div>
                        {a.action}
                        <small>{new Date(a.at).toLocaleString('en-GB')}</small>
                      </div>
                    </div>
                  ))}
              </div>
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
          </Modal>
        )}
    </div>
  )
}
