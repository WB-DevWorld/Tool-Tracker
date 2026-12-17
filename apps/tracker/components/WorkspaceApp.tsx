import { useActionFocus } from './Kit'
import { useEffect, useState, useRef, type ReactNode } from 'react'
import {
  FolderClosed,
  Folder,
  FolderPlus,
  Star,
  Clock3,
  Trash2,
  Users,
  Cloud,
  HardDrive,
  Settings,
  List,
  LayoutGrid,
  Search,
  Check,
  Upload,
  FileUp,
  FolderUp,
  X,
  Ellipsis,
  Bell,
  CircleHelp,
  ChevronsUpDown,
  ChevronDown,
  Menu,
  FileText,
  Download,
  Share2,
  Copy,
  FolderInput,
  Pencil,
  History,
  RotateCcw,
  ChevronRight,
  LogOut,
  Activity,
  CloudUpload,
  Info,
  ListFilter,
  ArrowUpDown,
  ArrowDown,
  ArrowUp,
  Building2,
  UserRound,
} from 'lucide-react'
import {
  type Workspace,
  type State,
  type Item,
  type Tint,
  ROOT,
  LIMIT,
  bytes,
  current,
  id,
  when,
} from '../lib/types'
import { unique, visible, change, total, importFiles, download } from '../lib/model'
import { colors, spaces, photo } from '../lib/seed'
import { TypeIcon, Brand, Icon, FolderArt, Thumb, Selection, Modal, Flags, kind, kinds } from './Kit'
import Detail from './Detail'
import SharePanel from './SharePanel'
import './workspace.css'
type Props = {
  data: State
  workspace: Workspace
  view: string
  folderId: string
  commit: (items: Item[], action: string) => Promise<void>
  switchSpace: (w: Workspace) => void
  notify: (m: string) => void
  message: string
}
type MenuState = { key: string; left: number; top: number }
type Dialog = { name: string; ids: string[] }
const nav = [
  ['files', 'My files', FolderClosed],
  ['recent', 'Recent', Clock3],
  ['starred', 'Starred', Star],
  ['shared', 'Shared', Users],
  ['trash', 'Trash', Trash2],
] as const
const modeKey = 'tt-layout'
const sizeOf = (x: Item) => current(x)?.size || 0
const shared = (x: Item) => Boolean(x.owner || x.grants.length || x.link)
const labelTime = (t: number) =>
  new Date(t).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
function folderPath(x: Item | undefined, items: Item[]): Item[] {
  return x
    ? [
        ...folderPath(
          items.find((a) => a.id === x.parent),
          items,
        ),
        x,
      ]
    : []
}
type Action = 'move' | 'copy' | 'trash' | 'restore' | 'delete'
export default function WorkspaceApp({
  data,
  workspace,
  folderId,
  view,
  commit,
  switchSpace,
  notify,
  message,
}: Props) {
  const all = data.items.filter((x) => x.workspace === workspace)
  const items = visible(all, false),
    deleted = visible(all, true)
  const active = items.find((x) => x.tint && x.id === folderId)
  const parent = active?.id || ROOT,
    trail = folderPath(active, items),
    storage = total(all)
  const [q, search] = useState(''),
    [filter, setFilter] = useState(''),
    [applied, setApplied] = useState(''),
    [order, sort] = useState('Last modified'),
    [asc, reverse] = useState(false)
  const [mode, setMode] = useState('grid'),
    [selected, select] = useState<string[]>([]),
    [sharedTab, sTab] = useState('All')
  const [menu, setMenu] = useState<MenuState | null>(null),
    [dlg, setDlg] = useState<Dialog | null>(null),
    [drawer, setDrawer] = useState(false)
  const [dragging, drag] = useState(false),
    [saving, working] = useState(false),
    [error, warn] = useState(''),
    [field, setField] = useState(''),
    [color, tint] = useState<Tint>('blue'),
    [dest, to] = useState(ROOT)
  const [pending, retry] = useState<File[]>([]),
    [compact, density] = useState(false),
    [offlineReady, cache] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null),
    folderInput = useRef<HTMLInputElement>(null),
    searchInput = useRef<HTMLInputElement>(null),
    popover = useRef<HTMLDivElement>(null)
  const title = nav.find(([key]) => key === view)?.[1] || 'My files'
  const trash = view === 'trash',
    term = q.trim().toLowerCase(),
    query = term.length > 0
  const matches = trash ? deleted : items
  const target = dlg?.ids[0] ? all.find((x) => x.id === dlg.ids[0]) : undefined
  const row = menu?.key.startsWith('item:') ? matches.find((x) => x.id === menu.key.slice(5)) : undefined
  const chosen = matches.filter((x) => selected.includes(x.id))
  const owned = chosen.every((x) => !x.owner)
  const selectionMode = chosen.length > 0
  const currentView = matches
    .filter((x) => {
      if (filter && kind(x) !== filter) return false
      if (
        (applied === 'Starred' && !x.favorite) ||
        (applied === 'Shared' && !shared(x)) ||
        (applied === 'Mine' && x.owner)
      )
        return false
      if (query)
        return [x.name, ...(x.tags || []), x.owner || '', ...x.grants.map((g) => g.email), kind(x)]
          .join(' ')
          .toLowerCase()
          .includes(term)
      if (trash) return true
      if (view === 'recent') return !!x.opened
      if (view === 'starred') return x.favorite
      if (view === 'shared')
        return sharedTab === 'Shared with me'
          ? x.owner
          : sharedTab === 'Shared by me'
            ? !x.owner && shared(x)
            : shared(x)
      return x.parent === parent
    })
    .sort((a, b) => {
      const stamp = (x: Item) =>
        view === 'recent' && !query ? x.opened || 0 : trash ? x.deleted || 0 : x.modified
      const result =
        order === 'Name'
          ? a.name.localeCompare(b.name, undefined, { numeric: true })
          : order === 'Size'
            ? sizeOf(a) - sizeOf(b)
            : stamp(a) - stamp(b)
      return asc ? result : -result
    })
  const folders = currentView.filter((x) => x.tint),
    files = currentView.filter((x) => !x.tint),
    pinned = items.filter((x) => x.tint && x.favorite)
  function reset() {
    search('')
    setFilter('')
    setApplied('')
    select([])
  }
  function navigate(viewName: string, folder = ROOT) {
    reset()
    setMenu(null)
    setDrawer(false)
    setDlg(null)
    location.hash = '/' + viewName + (folder !== ROOT ? '/' + folder : '')
    window.scrollTo(0, 0)
  }
  function dialog(name: string, ids: string[] = []) {
    warn('')
    setDlg({ name, ids })
    setMenu(null)
    setDrawer(false)
    setField(name === 'Rename' ? all.find((x) => x.id === ids[0])?.name || '' : '')
    tint(all.find((x) => x.id === ids[0])?.tint || 'blue')
    to(parent)
  }
  function close() {
    if (!saving) setDlg(null)
  }
  function pop(e: React.MouseEvent, key: string, h = 210, left = false, point = false) {
    e.preventDefault()
    e.stopPropagation()
    if (menu?.key === key) {
      setMenu(null)
      return
    }
    const r = e.currentTarget.getBoundingClientRect(),
      x = point ? e.clientX : left ? r.left : r.right - 238,
      y = point ? e.clientY : r.bottom + 6
    setMenu({
      key,
      left: Math.max(8, Math.min(innerWidth - 246, x)),
      top: Math.max(8, Math.min(y, innerHeight - h - 12)),
    })
  }
  useActionFocus(popover, menu?.key)
  useEffect(() => {
    setMode(localStorage.getItem(modeKey) || 'grid')
    density(localStorage.getItem('tt-compact') === '1')
    if (navigator.serviceWorker) navigator.serviceWorker.ready.then(() => cache(true))
  }, [])
  useEffect(() => {
    reset()
    setMenu(null)
    setDlg(null)
    setDrawer(false)
    sTab('All')
  }, [view, folderId])
  useEffect(() => {
    function click(e: Event) {
      if (!popover.current?.contains(e.target as Node)) setMenu(null)
    }
    function key(e: KeyboardEvent) {
      const editing = (e.target as HTMLElement)?.matches('input,textarea,select')
      if (dlg) return
      if (e.key === 'Escape') {
        if (menu) setMenu(null)
        else if (drawer) setDrawer(false)
        else if (selected.length) select([])
        else reset()
      }
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (!editing && e.key === '/')) {
        e.preventDefault()
        searchInput.current?.focus()
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && !editing && !menu) {
        e.preventDefault()
        select(currentView.map((x) => x.id))
      }
      if (!editing && e.key === 'Delete' && owned && chosen.length)
        dialog(
          trash ? 'Delete forever' : 'Move to trash',
          chosen.map((x) => x.id),
        )
    }
    function hide() {
      setMenu(null)
    }
    window.addEventListener('pointerdown', click)
    window.addEventListener('keydown', key)
    window.addEventListener('resize', hide)
    window.addEventListener('scroll', hide)
    return () => {
      window.removeEventListener('pointerdown', click)
      window.removeEventListener('keydown', key)
      window.removeEventListener('resize', hide)
      window.removeEventListener('scroll', hide)
    }
  })
  function selectItem(x: Item) {
    select(selected.includes(x.id) ? selected.filter((a) => a !== x.id) : [...selected, x.id])
  }
  function handle(e: unknown) {
    const msg = e instanceof Error ? e.message : 'Unable to complete that change. Try again.'
    warn(msg)
    if (!dlg) notify(msg)
  }
  async function save(build: () => Item[], action: string, done?: string) {
    working(true)
    warn('')
    try {
      const items = build()
      await commit(items, action)
      if (done) notify(done)
      return true
    } catch (e) {
      handle(e)
      return false
    } finally {
      working(false)
    }
  }
  function patch(x: Item, changes: Partial<Item>, action: string) {
    return save(() => data.items.map((a) => (a.id === x.id ? { ...a, ...changes } : a)), action)
  }
  function favorite(x: Item) {
    setMenu(null)
    patch(x, { favorite: !x.favorite }, (x.favorite ? 'Unstarred ' : 'Starred ') + x.name).then((ok) => {
      if (ok)
        notify(
          x.tint
            ? x.favorite
              ? 'Folder unpinned'
              : 'Folder pinned'
            : x.favorite
              ? 'Removed from Starred'
              : 'Added to Starred',
        )
    })
  }
  function open(x: Item) {
    if (trash) return dialog('Restore', [x.id])
    if (x.tint) {
      navigate('files', x.id)
      return
    }
    dialog('Details', [x.id])
    patch(x, { opened: Date.now() }, '')
  }
  async function transfer(files: File[]) {
    if (!files.length) return
    retry(files)
    dialog('Upload')
    try {
      working(true)
      const next = importFiles(data.items, workspace, parent, files)
      const msg =
        files.length === 1 ? 'Uploaded ' + files[0].name : 'Uploaded ' + files.length + ' files'
      await commit(next, msg)
      retry([])
      navigate('files', parent)
      notify(msg)
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Upload interrupted. Try again.')
    } finally {
      working(false)
    }
  }
  async function deliver(ids: string[]) {
    setMenu(null)
    try {
      await download(data.items, ids)
      notify('Download started')
    } catch (e) {
      handle(e)
    }
  }
  async function apply(action: Action, ids: string[]) {
    const label = {
      move: 'Moved',
      copy: 'Copied',
      trash: 'Sent to trash',
      delete: 'Permanently deleted',
      restore: 'Restored',
    }[action]
    const subject = ids.length === 1 ? all.find((x) => x.id === ids[0])?.name : ids.length + ' items'
    const msg = label + ' · ' + subject
    if (await save(() => change(data.items, ids, action, dest), msg, msg)) {
      select([])
      setDlg(null)
      if (action === 'move' || action === 'copy') navigate('files', dest)
    }
  }
  async function submitName() {
    const x = dlg?.name === 'Rename' ? target : undefined
    let actual = ''
    const ok = await save(
      () => {
        actual = unique(data.items, workspace, x?.parent || parent, field, x?.id)
        if (x && x.name !== field.trim() && actual !== field.trim().normalize('NFC'))
          throw Error('That name is already taken in this folder.')
        if (x)
          return data.items.map((a) =>
            a.id === x.id
              ? { ...a, name: actual, modified: Date.now(), tint: x.tint ? color : undefined }
              : a,
          )
        return [
          ...data.items,
          {
            id: id(),
            parent,
            name: actual,
            workspace,
            modified: Date.now(),
            tint: color,
            versions: [],
            grants: [],
          },
        ]
      },
      (x ? 'Renamed ' + x.name + ' to ' : 'Created folder ') + field.trim(),
    )
    if (ok) {
      notify((x ? 'Saved ' : 'Created ') + actual)
      setDlg(null)
      if (!x) navigate('files', parent)
    }
  }
  const toggleView = (name: string) => {
    localStorage.setItem(modeKey, name)
    setMode(name)
  }
  const menuItem = (label: string, icon: ReactNode, fn: () => void, danger = false, checked = false) => (
    <button
      key={label}
      className={danger ? 'danger' : ''}
      onClick={() => {
        setMenu(null)
        fn()
      }}
    >
      {icon}
      {label}
      {checked && <Check className="push" />}
    </button>
  )
  const chooseInput = (dir = false) => {
    setMenu(null)
    ;(dir ? folderInput : fileInput).current?.click()
  }
  const sectionTitle = query
    ? 'Search results'
    : active?.name || (view === 'files' ? 'DonLoft files' : title)
  const menuFor = (x: Item) =>
    trash ? (
      <>
        {menuItem('Restore', <RotateCcw />, () => dialog('Restore', [x.id]))}
        {menuItem('Delete forever', <Trash2 />, () => dialog('Delete forever', [x.id]), true)}
      </>
    ) : (
      <>
        {menuItem(x.tint ? 'Open folder' : 'Preview', x.tint ? <Folder /> : <FileText />, () => open(x))}
        {menuItem(x.favorite ? 'Remove from Starred' : 'Add to Starred', <Star />, () => favorite(x))}
        {!x.tint && !x.owner && menuItem('Share', <Share2 />, () => dialog('Share file', [x.id]))}
        {menuItem('Download', <Download />, () => deliver([x.id]))}
        {!x.tint && menuItem('Version history', <History />, () => dialog('Versions', [x.id]))}
        <hr />
        {!x.owner && menuItem('Rename', <Pencil />, () => dialog('Rename', [x.id]))}
        {!x.owner && menuItem('Move to', <FolderInput />, () => dialog('Move to', [x.id]))}
        {menuItem('Make a copy', <Copy />, () => dialog('Copy to', [x.id]))}
        {!x.owner && (
          <>
            <hr />
            {menuItem('Move to trash', <Trash2 />, () => dialog('Move to trash', [x.id]), true)}
          </>
        )}
      </>
    )
  const controls = (
    <div className="controls">
      <button
        className={'btn filter-btn ' + (filter || applied ? 'tinted' : '')}
        onClick={(e) => pop(e, 'filter', 450)}
        aria-label="Filter items"
      >
        <ListFilter />
        {filter || applied || 'Filter'}
      </button>
      <button className="btn sort" onClick={(e) => pop(e, 'sort', 204)} aria-label="Sort items">
        <ArrowUpDown />
        <span>
          {order === 'Last modified'
            ? trash
              ? 'Date deleted'
              : view === 'recent' && !query
                ? 'Last opened'
                : order
            : order}
        </span>
        <ChevronDown size={14} />
      </button>
      <div className="switch">
        <Icon label="Grid view" aria-pressed={mode === 'grid'} onClick={() => toggleView('grid')}>
          <LayoutGrid />
        </Icon>
        <Icon label="List view" aria-pressed={mode === 'list'} onClick={() => toggleView('list')}>
          <List />
        </Icon>
      </div>
    </div>
  )
  const left = (
    <>
      <a href="#/overview">
        <Brand />
      </a>
      <a
        className="btn"
        style={{ height: 40, color: 'var(--primary)', marginBottom: 6 }}
        href="#/overview"
      >
        Back to dashboard
      </a>
      <button className="workspace-switch" onClick={(e) => pop(e, 'workspace', 154, true)}>
        <span className={'space-mark ' + workspace}>
          {workspace === 'team' ? <Building2 /> : <UserRound />}
        </span>
        <span>
          <b>{spaces[workspace]}</b>
          <small>{workspace === 'team' ? 'Team workspace' : 'Private workspace'}</small>
        </span>
        <ChevronsUpDown size={17} />
      </button>
      <nav aria-label="Files">
        {nav.map(([key, label, Glyph]) => (
          <button
            key={key}
            aria-current={view === key && !query ? 'page' : undefined}
            onClick={() => navigate(key)}
          >
            <Glyph />
            {label}
            {key === 'trash' && deleted.length > 0 && <span className="navcount">{deleted.length}</span>}
          </button>
        ))}
      </nav>
      {!!pinned.length && (
        <nav className="pinned" aria-label="Pinned folders">
          <div className="navtitle">Pinned folders</div>
          {pinned.map((x) => (
            <button
              key={x.id}
              className={active?.id === x.id ? 'here' : ''}
              onClick={() => navigate('files', x.id)}
            >
              <FolderArt small tint={x.tint} />
              <span className="truncate">{x.name}</span>
            </button>
          ))}
        </nav>
      )}
      <div className="bottomside">
        <button className="capacity" onClick={() => dialog('Storage')}>
          <span className="row">
            <Cloud size={19} />
            Storage
            <ChevronRight size={16} className="push" />
          </span>
          <span className="meter">
            <i style={{ width: (100 * storage) / LIMIT + '%' }} />
          </span>
          <span className="caption">{bytes(storage)} of 128 MB used</span>
        </button>
        <button className="settings" onClick={() => dialog('Settings')}>
          <Settings size={19} />
          Settings
        </button>
      </div>
    </>
  )
  const card = (x: Item) => {
    const checked = selected.includes(x.id)
    const options = (
      <Icon
        label={'Actions for ' + x.name}
        className="more"
        onClick={(e) => pop(e, 'item:' + x.id, trash ? 108 : 410)}
      >
        <Ellipsis />
      </Icon>
    )
    const toggle = (
      <Selection checked={checked} label={'Select ' + x.name} onChange={() => selectItem(x)} />
    )
    const count = items.filter((a) => a.parent === x.id).length
    const subtitle = x.tint ? count + (count === 1 ? ' item' : ' items') : bytes(sizeOf(x))
    const stamp = trash ? x.deleted! : view === 'recent' && !query ? x.opened! : x.modified
    const click = (e: React.MouseEvent) => {
      if (selectionMode || e.metaKey || e.ctrlKey) selectItem(x)
      else open(x)
    }
    const path = items.find((a) => x.parent === a.id)?.name || 'My files'
    const attributes = {
      onContextMenu: (e: React.MouseEvent) => pop(e, 'item:' + x.id, trash ? 108 : 410, false, true),
      className:
        'asset ' +
        (x.tint ? 'folder-card' : 'file-card') +
        (checked ? ' selected' : '') +
        (selectionMode ? ' selecting' : ''),
    }
    if (mode === 'list')
      return (
        <div {...attributes} key={x.id}>
          {toggle}
          <button onClick={click} className="list-entry">
            <TypeIcon item={x} />
            <span className="truncate">{x.name}</span>
            <Flags x={x} />
          </button>
          <span className="list-owner truncate">{query ? path : x.owner || 'You'}</span>
          <span className="list-date">{when(stamp)}</span>
          <span className="list-size">{subtitle}</span>
          {options}
        </div>
      )
    return (
      <article key={x.id} {...attributes}>
        {toggle}
        {options}
        <button className="open" onClick={click} title={x.name}>
          <span className="sr">{x.tint ? 'Open folder ' : 'Preview '}</span>
          {x.tint ? <FolderArt tint={x.tint} /> : <Thumb item={x} />}
          <span className="asset-info">
            {!x.tint && <TypeIcon item={x} />}
            <span className="asset-text">
              <span className="row">
                <b className="truncate">{x.name}</b>
                {!x.tint && <Flags x={x} />}
              </span>
              <span className="meta truncate">
                {query ? path : x.tint ? subtitle : subtitle + '  ·  ' + when(stamp)}
              </span>
            </span>
          </span>
        </button>
      </article>
    )
  }
  const empty = (
    <div className="empty">
      <FolderArt tint="blue" />
      <h2>
        {query || filter || applied
          ? 'No matching items'
          : trash
            ? 'Trash is empty'
            : view === 'shared'
              ? 'No shared files'
              : view === 'starred'
                ? 'No starred items'
                : view === 'recent'
                  ? 'Nothing opened yet'
                  : 'This folder is empty'}
      </h2>
      <p>
        {query || filter || applied
          ? 'Try another name or clear your filters.'
          : trash
            ? 'Items you remove will appear here.'
            : view === 'starred'
              ? 'Use the item menu to star a file or folder.'
              : view === 'shared'
                ? 'Files shared with you or by you appear here.'
                : view === 'recent'
                  ? 'Open a file to see it here.'
                  : 'Drop files here or select them from your device.'}
      </p>
      {query || filter || applied ? (
        <button className="btn" onClick={reset}>
          Clear search and filters
        </button>
      ) : (
        view === 'files' && (
          <button className="btn" onClick={() => chooseInput()}>
            Upload files
          </button>
        )
      )}
    </div>
  )
  const modeTitle = dlg?.name
  const bulk = dlg && dlg.ids.length > 1 ? dlg.ids.length + ' items' : target?.name
  const canUpload = view === 'files' && !query
  const btns = chosen.map((x) => x.id)
  const listArea =
    mode === 'list' ? (
      <div className="list-view">
        <div className="list-head">
          <Selection
            label="Select all items"
            checked={chosen.length === currentView.length}
            onChange={() =>
              select(chosen.length === currentView.length ? [] : currentView.map((x) => x.id))
            }
          />
          <span>Name</span>
          <span className="list-owner">{query ? 'Location' : 'Owner'}</span>
          <span className="list-date">
            {trash ? 'Deleted' : view === 'recent' ? 'Opened' : 'Modified'}
          </span>
          <span className="list-size">Size</span>
        </div>
        {[...folders, ...files].map(card)}
      </div>
    ) : null
  return (
    <div
      className={'shell' + (compact ? ' compact' : '')}
      onDragOver={(e) => {
        e.preventDefault()
        if (canUpload && !dlg && e.dataTransfer.types.includes('Files')) drag(true)
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget) drag(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        drag(false)
        if (canUpload && !dlg) {
          if ([...e.dataTransfer.items].some((i) => i.webkitGetAsEntry?.()?.isDirectory))
            return notify('For folders, use Upload and choose Upload folder.')
          transfer([...e.dataTransfer.files])
        }
      }}
    >
      <input
        type="file"
        ref={fileInput}
        hidden
        multiple
        aria-label="Upload files"
        onChange={(e) => {
          transfer([...(e.target.files || [])])
          e.target.value = ''
        }}
      />
      <input
        type="file"
        ref={folderInput}
        hidden
        multiple
        aria-label="Upload folder"
        {...{ webkitdirectory: '' }}
        onChange={(e) => {
          transfer([...(e.target.files || [])])
          e.target.value = ''
        }}
      />
      {drawer && (
        <button className="scrim" onClick={() => setDrawer(false)} aria-label="Close navigation" />
      )}
      <aside className={'sidebar ' + (drawer ? 'drawer' : '')}>{left}</aside>
      <div className="content">
        <header className="top">
          <Icon label="Open navigation" className="mobile" onClick={() => setDrawer(true)}>
            <Menu />
          </Icon>
          <a className="mobile text-btn" href="#/overview">
            Dashboard
          </a>
          <div className="search">
            <Search size={20} />
            <input
              ref={searchInput}
              value={q}
              placeholder={trash ? 'Search trash' : 'Search files and folders'}
              aria-label="Search files and folders"
              onChange={(e) => {
                search(e.target.value)
                select([])
              }}
            />
            {q ? (
              <Icon label="Clear search" onClick={() => search('')}>
                <X />
              </Icon>
            ) : (
              <kbd>Ctrl K</kbd>
            )}
          </div>
          <div className="top-tools">
            <Icon className="help" label="Help" onClick={() => dialog('Help')}>
              <CircleHelp />
            </Icon>
            <Icon label="Activity" className="bell" onClick={() => dialog('Activity')}>
              <Bell />
            </Icon>
            <button className="avatar" onClick={(e) => pop(e, 'profile', 280)} aria-label="Profile menu">
              <img src={photo('alex')} alt="" />
            </button>
          </div>
        </header>
        <main className="main">
          {trail.length > 0 && !query && (
            <div className="crumbs">
              <button onClick={() => navigate('files')}>My files</button>
              {trail.slice(0, -1).map((a) => (
                <span key={a.id}>
                  <ChevronRight />
                  <button onClick={() => navigate('files', a.id)}>{a.name}</button>
                </span>
              ))}
              <ChevronRight />
            </div>
          )}
          <div className="page-head">
            <div>
              <h1>{sectionTitle}</h1>
              <small>DonLoft preview · Browser storage only</small>
            </div>
            {canUpload ? (
              <div className="actions">
                <button className="btn create" onClick={() => dialog('New folder')}>
                  <FolderPlus />
                  <span>New folder</span>
                </button>
                <button className="btn primary" onClick={(e) => pop(e, 'upload', 118)}>
                  <Upload />
                  Upload
                  <ChevronDown size={15} />
                </button>
              </div>
            ) : trash && !!deleted.length && !query ? (
              <button
                className="btn danger"
                onClick={() =>
                  dialog(
                    'Delete forever',
                    deleted.map((x) => x.id),
                  )
                }
              >
                Empty trash
              </button>
            ) : null}
          </div>
          {view === 'shared' && !query && (
            <div className="tabs">
              {['All', 'Shared with me', 'Shared by me'].map((t) => (
                <button
                  key={t}
                  aria-pressed={t === sharedTab}
                  onClick={() => {
                    sTab(t)
                    select([])
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
          )}
          {query && (
            <p className="sub">
              {currentView.length} {currentView.length === 1 ? 'match' : 'matches'} in{' '}
              {trash ? 'Trash' : spaces[workspace]}
            </p>
          )}
          {selectionMode && (
            <div className="bulk">
              <Icon label="Clear selection" onClick={() => select([])}>
                <X />
              </Icon>
              <b>{chosen.length} selected</b>
              <button className="text-btn" onClick={() => select(currentView.map((x) => x.id))}>
                Select all
              </button>
              <div className="row push">
                {trash ? (
                  <>
                    <Icon label="Restore selected" onClick={() => dialog('Restore', btns)}>
                      <RotateCcw />
                    </Icon>
                    <Icon label="Delete selected forever" onClick={() => dialog('Delete forever', btns)}>
                      <Trash2 />
                    </Icon>
                  </>
                ) : (
                  <>
                    {chosen.length === 1 && !chosen[0].tint && owned && (
                      <Icon label="Share selected" onClick={() => dialog('Share file', btns)}>
                        <Share2 />
                      </Icon>
                    )}
                    <Icon label="Download selected" onClick={() => deliver(btns)}>
                      <Download />
                    </Icon>
                    <Icon label="Copy selected" onClick={() => dialog('Copy to', btns)}>
                      <Copy />
                    </Icon>
                    {owned && (
                      <>
                        <Icon label="Move selected" onClick={() => dialog('Move to', btns)}>
                          <FolderInput />
                        </Icon>
                        <Icon label="Trash selected" onClick={() => dialog('Move to trash', btns)}>
                          <Trash2 />
                        </Icon>
                      </>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
          {mode === 'grid' && folders.length > 0 && (
            <section className="folder-area">
              <div className="section-head">
                <h2>Folders</h2>
                {!files.length && controls}
              </div>
              <div className="grid folder-grid">{folders.map(card)}</div>
            </section>
          )}
          {(files.length > 0 || !folders.length || mode === 'list') && (
            <section className="file-area">
              <div className="section-head">
                <h2>{mode === 'list' || query ? 'Items' : 'Files'}</h2>
                {controls}
              </div>
              {(filter || applied) && (
                <button
                  className="clear-filter"
                  onClick={() => {
                    setFilter('')
                    setApplied('')
                  }}
                >
                  {[filter, applied].filter(Boolean).join(' · ')}
                  <X size={15} />
                </button>
              )}
              {!currentView.length ? (
                empty
              ) : mode === 'grid' ? (
                <div className="grid">{files.map(card)}</div>
              ) : (
                listArea
              )}
            </section>
          )}
        </main>
      </div>
      {dragging && (
        <div className="drop">
          <CloudUpload size={60} />
          <h2>Drop files into {active?.name || 'My files'}</h2>
          <p>Saved in this browser only · Up to 32 MB per file</p>
        </div>
      )}
      {menu && (
        <div
          ref={popover}
          className="popover"
          style={{
            left: menu.left,
            top: menu.top,
            maxHeight: 'calc(100dvh - ' + (menu.top + 8) + 'px)',
          }}
        >
          {row && menuFor(row)}
          {menu.key === 'workspace' && (
            <>
              <small>Switch workspace</small>
              {(['team', 'personal'] as const).map((w) =>
                menuItem(
                  spaces[w],
                  w === 'team' ? <Building2 /> : <UserRound />,
                  () => {
                    setDrawer(false)
                    switchSpace(w)
                  },
                  false,
                  workspace === w,
                ),
              )}
            </>
          )}
          {menu.key === 'upload' && (
            <>
              {menuItem('Upload files', <FileUp />, () => chooseInput())}
              {menuItem('Upload folder', <FolderUp />, () => chooseInput(true))}
              <small>Local only · 32 MB per file</small>
            </>
          )}
          {menu.key === 'profile' && (
            <>
              <b className="pop-name">Alex Morgan</b>
              <small>Sample profile · Local review</small>
              <hr />
              {menuItem('Settings', <Settings />, () => dialog('Settings'))}
              {menuItem('Help', <CircleHelp />, () => dialog('Help'))}
              {menuItem('About Tool Tracker', <Info />, () => {
                location.hash = '/welcome'
              })}
              <hr />
              {menuItem('Sign out', <LogOut />, () => {
                location.hash = '/welcome'
              })}
            </>
          )}
          {menu.key === 'sort' && (
            <>
              {['Last modified', 'Name', 'Size'].map((o, i) =>
                menuItem(
                  i === 0 ? (trash ? 'Date deleted' : view === 'recent' ? 'Last opened' : o) : o,
                  null,
                  () => {
                    sort(o)
                    reverse(o === 'Name')
                  },
                  false,
                  order === o,
                ),
              )}
              <hr />
              {menuItem(
                asc ? 'Sort descending' : 'Sort ascending',
                asc ? <ArrowDown /> : <ArrowUp />,
                () => reverse(!asc),
              )}
            </>
          )}
          {menu.key === 'filter' && (
            <>
              <small>Type</small>
              {['All types', 'Folders', ...kinds].map((f, i) =>
                menuItem(
                  f,
                  null,
                  () => {
                    setFilter(i ? f : '')
                    select([])
                  },
                  false,
                  i ? filter === f : !filter,
                ),
              )}
              <hr />
              <small>Show only</small>
              {['Mine', 'Starred', 'Shared'].map((f) =>
                menuItem(
                  f,
                  null,
                  () => {
                    setApplied(applied === f ? '' : f)
                    select([])
                  },
                  false,
                  applied === f,
                ),
              )}
            </>
          )}
        </div>
      )}
      {dlg &&
      (modeTitle === 'Details' || modeTitle === 'Versions') &&
      target &&
      !target.tint &&
      !target.deleted ? (
        <Detail
          item={target}
          path={[
            'My files',
            ...folderPath(
              items.find((x) => x.id === target.parent),
              items,
            ).map((x) => x.name),
          ].join(' / ')}
          initial={modeTitle}
          update={(changes, action) => patch(target, changes, action)}
          close={close}
          notify={notify}
          share={() => dialog('Share file', [target.id])}
        />
      ) : (
        dlg && (
          <Modal title={dlg.name} close={close}>
            {modeTitle === 'Share file' && target && (
              <SharePanel
                item={target}
                update={(changes, action) => patch(target, changes, action)}
                notify={notify}
              />
            )}
            {(modeTitle === 'Rename' || modeTitle === 'New folder') && (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  submitName()
                }}
              >
                <label className="label">
                  Name
                  <input
                    autoFocus
                    required
                    className="input"
                    value={field}
                    onChange={(e) => setField(e.target.value)}
                    placeholder="Folder name"
                    maxLength={255}
                  />
                </label>
                {(!target || target.tint) && (
                  <div className="swatches">
                    {(Object.keys(colors) as Tint[]).map((c) => (
                      <button
                        type="button"
                        key={c}
                        aria-pressed={color === c}
                        onClick={() => tint(c)}
                        aria-label={c}
                      >
                        <FolderArt tint={c} small />
                      </button>
                    ))}
                  </div>
                )}
                <footer>
                  <button type="button" className="btn" onClick={close}>
                    Cancel
                  </button>
                  <button className="btn primary" disabled={saving || !field.trim()}>
                    {target ? 'Save changes' : 'Create folder'}
                  </button>
                </footer>
              </form>
            )}
            {['Move to', 'Copy to'].includes(dlg.name) && (
              <>
                <p className="truncate">{bulk}</p>
                <div className="destinations">
                  {[
                    undefined,
                    ...items.filter(
                      (x) =>
                        x.tint && !x.owner && !folderPath(x, items).some((a) => dlg.ids.includes(a.id)),
                    ),
                  ].map((x) => (
                    <button
                      key={x?.id || ROOT}
                      onClick={() => to(x?.id || ROOT)}
                      aria-pressed={dest === (x?.id || ROOT)}
                    >
                      {x ? <FolderArt tint={x.tint} small /> : <HardDrive size={20} />}
                      <span>
                        {x
                          ? folderPath(x, items)
                              .map((a) => a.name)
                              .join(' / ')
                          : 'My files'}
                      </span>
                      {dest === (x?.id || ROOT) && <Check className="push" size={18} />}
                    </button>
                  ))}
                </div>
                <p className="muted">
                  {dlg.name === 'Copy to'
                    ? 'Copies include versions and start private.'
                    : 'Direct access stays the same. Conflicting names get a number.'}
                </p>
                <footer>
                  <button className="btn" onClick={close}>
                    Cancel
                  </button>
                  <button
                    className="btn primary"
                    disabled={saving}
                    onClick={() => apply(dlg.name === 'Copy to' ? 'copy' : 'move', dlg.ids)}
                  >
                    {dlg.name === 'Copy to' ? 'Copy here' : 'Move here'}
                  </button>
                </footer>
              </>
            )}
            {['Move to trash', 'Delete forever', 'Restore'].includes(dlg.name) && (
              <>
                <strong>{bulk}</strong>
                <p>
                  {dlg.name === 'Restore'
                    ? 'Return to the original folder when available, or My files. Previous sharing stays off.'
                    : dlg.name === 'Move to trash'
                      ? 'Files and folders can be restored. Any shared links and direct access will be revoked.'
                      : 'All included files and versions will be permanently removed from this browser. This cannot be undone.'}
                </p>
                <footer>
                  <button className="btn" onClick={close}>
                    Cancel
                  </button>
                  <button
                    disabled={saving}
                    className={'btn primary ' + (dlg.name === 'Restore' ? '' : 'danger')}
                    onClick={() =>
                      apply(
                        dlg.name === 'Restore'
                          ? 'restore'
                          : dlg.name === 'Move to trash'
                            ? 'trash'
                            : 'delete',
                        dlg.ids,
                      )
                    }
                  >
                    {dlg.name}
                  </button>
                </footer>
              </>
            )}
            {modeTitle === 'Activity' && (
              <div className="history">
                {data.events.filter((a) => a.workspace === workspace).length === 0 && (
                  <p>No activity in this workspace yet.</p>
                )}
                {data.events
                  .filter((a) => a.workspace === workspace)
                  .map((a, i) => (
                    <div key={i}>
                      <Activity size={18} />
                      <div>
                        {a.action}
                        <small>{labelTime(a.at)}</small>
                      </div>
                    </div>
                  ))}
              </div>
            )}
            {modeTitle === 'Upload' && (
              <>
                <p>
                  {pending.length === 1 ? pending[0].name : pending.length + ' files'} ·{' '}
                  {bytes(pending.reduce((n, f) => n + f.size, 0))}
                </p>
                {saving ? (
                  <>
                    <progress aria-label="Saving files" />
                    <p>Saving to your browser…</p>
                  </>
                ) : (
                  <div className="row">
                    <button
                      className="btn"
                      onClick={() => {
                        close()
                        chooseInput()
                      }}
                    >
                      Choose again
                    </button>
                    <button className="btn" onClick={() => transfer(pending)}>
                      Retry
                    </button>
                  </div>
                )}
              </>
            )}
            {modeTitle === 'Storage' && (
              <>
                <h3>{bytes(storage)} of 128 MB used</h3>
                <span className="meter large">
                  <i style={{ width: (storage / LIMIT) * 100 + '%' }} />
                </span>
                <p className="muted">
                  {spaces[workspace]} · Includes versions and trash. This is a review limit. Your browser
                  may allow less.
                </p>
                {kinds.map((k) => {
                  const n = total(all.filter((x) => kind(x) === k))
                  return n ? (
                    <div className="metric" key={k}>
                      {k}
                      <b>{bytes(n)}</b>
                    </div>
                  ) : null
                })}
                <footer>
                  <button className="btn" onClick={() => navigate('trash')}>
                    <Trash2 />
                    Review trash
                  </button>
                </footer>
              </>
            )}
            {modeTitle === 'Settings' && (
              <>
                <div className="profile">
                  <img src={photo('alex')} alt="" />
                  <div>
                    <b>Alex Morgan</b>
                    <small>Sample profile · {spaces[workspace]}</small>
                  </div>
                </div>
                <div className="metric">
                  Compact file rows
                  <input
                    type="checkbox"
                    aria-label="Compact file rows"
                    checked={compact}
                    onChange={() => {
                      localStorage.setItem('tt-compact', compact ? '0' : '1')
                      density(!compact)
                      toggleView('list')
                    }}
                  />
                </div>
                <button className="metric wide" onClick={() => dialog('Storage')}>
                  Manage storage
                  <ChevronRight size={18} />
                </button>
                <h3>Data and privacy</h3>
                <p>
                  Files, preferences and sharing changes stay in this browser. Anyone using this browser
                  profile can reopen them. Sign-out returns to the welcome page. Clearing site data
                  removes your changes.
                </p>
                <p className="muted">
                  {offlineReady ? 'Offline shell is ready.' : 'Offline shell not confirmed yet.'} No live
                  AccessLobby account, cloud backup or peer connection. Use test data only.
                </p>
                <footer>
                  <button
                    className="btn"
                    onClick={() => {
                      location.hash = '/welcome'
                    }}
                  >
                    <LogOut />
                    Sign out
                  </button>
                </footer>
              </>
            )}
            {modeTitle === 'Help' && (
              <>
                <h3>Working with files</h3>
                <p>
                  Use Upload to add files or a folder. Drag individual files into My files. The preview
                  keeps everything in this browser. Use test data only.
                </p>
                <p>
                  Choose a thumbnail to preview a file. Use the three dots for sharing, versions and move
                  actions. Tick a corner box to select several files.
                </p>
                <h3>Shortcuts</h3>
                <div className="metric">
                  Search<kbd>Ctrl / ⌘ K</kbd>
                </div>
                <div className="metric">
                  Select all<kbd>Ctrl / ⌘ A</kbd>
                </div>
                <div className="metric">
                  Close or clear selection<kbd>Esc</kbd>
                </div>
                <h3>Offline use</h3>
                <p>
                  After the first successful online load, use your browser’s Install app or Add to Home
                  Screen option where available. Check Settings for offline status. Keep a separate copy
                  of important files.
                </p>
              </>
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
          </Modal>
        )
      )}
      {dlg && message && (
        <span className="sr" role="status">
          {message}
        </span>
      )}
    </div>
  )
}
