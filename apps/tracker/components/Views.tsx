import { useEffect, useMemo, useState } from 'react'
import {
  Bookmark,
  BookmarkPlus,
  Check,
  Columns3,
  FileUp,
  LayoutGrid,
  List,
  ListTree,
  Table2,
  Trash2,
  X,
} from 'lucide-react'
import { Modal, Icon, Selection } from './Kit'
import { Logo, calendar } from './Overview'
import { Growing } from './Growing'
import { day, type Entry } from '../lib/tracker'
import { id, type Workspace, type Item } from '../lib/types'
import { reviewState } from '../lib/team'
import {
  applyQuery,
  autoMap,
  columnKeys,
  columns,
  columnValue,
  departments,
  emptyQuery,
  fieldsIn,
  importedTools,
  isNumberField,
  keyOf,
  modes,
  parseCSV,
  previewImport,
  unique,
  type Mode,
  type Query,
  type Predicate,
  type FieldKey,
  type Mapping,
} from '../lib/views'
import './views.css'

type Controls = {
  rows: Entry[]
  query: Query
  change: (q: Query) => void
  workspace: Workspace
  scope: string
}
const predicates: Record<Predicate, string> = {
  contains: 'Contains',
  equals: 'Equals',
  gte: 'At least',
  lte: 'At most',
  between: 'Between',
  next7: 'Today and next 7 days',
  overdue: 'Before today',
  present: 'Has a value',
  empty: 'Is empty',
}
const compareLabel = (op: Predicate, field: FieldKey) =>
  field.kind === 'date'
    ? op === 'gte'
      ? 'On or after'
      : op === 'lte'
        ? 'On or before'
        : predicates[op]
    : predicates[op]
const needsValue = (op: Predicate) => !['next7', 'overdue', 'empty', 'present'].includes(op)
function testsFor(k: FieldKey): Predicate[] {
  const numeric = isNumberField(k)
  const choose: Predicate[] =
    k.kind === 'date'
      ? ['next7', 'overdue', 'equals', 'gte', 'lte', 'between']
      : numeric
        ? ['equals', 'gte', 'lte', 'between']
        : k.kind === 'checkbox'
          ? ['equals']
          : ['link', 'file'].includes(k.kind)
            ? []
            : ['contains', 'equals']
  return [...choose, 'present', 'empty']
}

export function Filters({ rows, query, change, close }: Controls & { close: () => void }) {
  const [q, set] = useState(query)
  const patch = (values: Partial<Query>) => set({ ...q, ...values })
  const fields = useMemo(() => fieldsIn(rows, q.template), [rows, q.template])
  const templates = new Map(
    rows.flatMap((x) => (x.kind === 'record' ? [[x.template.id, x.template.name] as const] : [])),
  )
  const tags = unique([...rows.flatMap(departments), ...(q.departments ?? [])])
  const c = q.condition
  const choices = (
    label: string,
    key: 'status' | 'access' | 'category' | 'branch' | 'assignee' | 'currency',
    raw: string[],
  ) => {
    const values = unique([...raw, q[key] || ''])
    if (!values.length) return null
    return (
      <label className="label">
        {label}
        <select
          className="input"
          value={q[key] || ''}
          onChange={(e) => patch({ [key]: e.target.value || undefined })}
        >
          <option value="">All</option>
          {values.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
    )
  }
  function fieldSelect(
    label: string,
    current: FieldKey | undefined,
    action: (k: FieldKey | undefined) => void,
  ) {
    const available =
      current && !fields.some((k) => keyOf(k) === keyOf(current)) ? [current, ...fields] : fields
    return (
      <label className="label">
        {label}
        <select
          className="input"
          value={current ? keyOf(current) : ''}
          onChange={(e) => action(available.find((f) => keyOf(f) === e.target.value))}
        >
          <option value="">None</option>
          {available.map((k) => (
            <option key={keyOf(k)} value={keyOf(k)}>
              {k.label}
            </option>
          ))}
        </select>
      </label>
    )
  }
  const updateCondition = (key: 'value' | 'end', value: string) =>
    c && patch({ condition: { ...c, [key]: value } })
  function operand(key: 'value' | 'end') {
    if (!c) return null
    const title = c.op === 'between' ? (key === 'value' ? 'From' : 'To') : 'Value'
    const props = { className: 'input', value: c[key] || '', required: true }
    return (
      <label className="label">
        {title}
        {c.field.kind === 'checkbox' ? (
          <select {...props} onChange={(e) => updateCondition(key, e.target.value)}>
            <option value="">Choose</option>
            <option>Yes</option>
            <option>No</option>
          </select>
        ) : (
          <input
            {...props}
            type={c.field.kind === 'date' ? 'date' : isNumberField(c.field) ? 'number' : 'text'}
            maxLength={160}
            step="any"
            onChange={(e) => updateCondition(key, e.target.value)}
          />
        )}
      </label>
    )
  }
  const inverted =
    c?.op === 'between' &&
    c.value &&
    c.end &&
    (c.field.kind === 'date' ? c.value > c.end : Number(c.value) > Number(c.end))
  return (
    <Modal title="Filters" close={close} styleName="vx-wide">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (inverted) return
          change(q)
          close()
        }}
      >
        <div className="vx-grid">
          {choices(
            'Status',
            'status',
            rows.map((x) => x.status),
          )}
          {choices(
            'Category',
            'category',
            rows.map((x) => x.category),
          )}
          {choices(
            'Access type',
            'access',
            rows.some((x) => x.kind === 'tool') ? ['Free', 'Subscription', 'Licensed'] : [],
          )}
          {choices(
            'Currency',
            'currency',
            rows.map((x) =>
              x.kind === 'subscription'
                ? x.currency
                : x.kind === 'record' && typeof x.values.currency === 'string'
                  ? x.values.currency
                  : '',
            ),
          )}
          {choices(
            'Branch',
            'branch',
            rows.map((x) => x.branch || ''),
          )}
          {choices(
            'Assigned to',
            'assignee',
            rows.map((x) => x.assignee || ''),
          )}
        </div>
        {!!tags.length && (
          <fieldset className="vx-tags">
            <legend>
              Departments <span className="muted">· Match any</span>
            </legend>
            {tags.map((tag) => {
              const active = q.departments?.includes(tag) ?? false
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    patch({
                      departments: active
                        ? q.departments?.filter((d) => d !== tag)
                        : [...(q.departments || []), tag],
                    })
                  }
                >
                  {active && <Check size={15} />}
                  {tag}
                </button>
              )
            })}
          </fieldset>
        )}
        {(!!templates.size || q.template || c || q.sortField) && (
          <>
            <h3>Record fields</h3>
            <div className="vx-grid">
              <label className="label">
                Template
                <select
                  className="input"
                  value={q.template || ''}
                  onChange={(e) =>
                    patch({
                      template: e.target.value || undefined,
                      condition: undefined,
                      sortField: undefined,
                      columns: undefined,
                      descending: false,
                    })
                  }
                >
                  <option value="">All</option>
                  {[...templates].map(([key, name]) => (
                    <option key={key} value={key}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              {fieldSelect('Filter field', c?.field, (field) =>
                patch({ condition: field ? { field, op: testsFor(field)[0] } : undefined }),
              )}
              {c && (
                <>
                  <label className="label">
                    Condition
                    <select
                      className="input"
                      value={c.op}
                      onChange={(e) =>
                        patch({ condition: { field: c.field, op: e.target.value as Predicate } })
                      }
                    >
                      {testsFor(c.field).map((k) => (
                        <option value={k} key={k}>
                          {compareLabel(k, c.field)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {needsValue(c.op) && operand('value')}
                  {c.op === 'between' && operand('end')}
                </>
              )}
              {fieldSelect('Sort by field', q.sortField, (field) =>
                patch({ sortField: field, descending: false }),
              )}
              {q.sortField && (
                <label className="label">
                  Direction
                  <select
                    className="input"
                    value={q.descending ? 'desc' : 'asc'}
                    onChange={(e) => patch({ descending: e.target.value === 'desc' })}
                  >
                    <option value="asc">Ascending</option>
                    <option value="desc">Descending</option>
                  </select>
                </label>
              )}
            </div>
            {!!fields.length && (
              <details className="vx-columns" open={q.columns?.length ? true : undefined}>
                <summary>Table columns {q.columns?.length ? '(' + q.columns.length + ')' : ''}</summary>
                <small>
                  Choose up to six columns in display order. Switch to Table to see your selection.
                </small>
                <div>
                  {fields.map((k) => {
                    const current = q.columns || [],
                      index = current.findIndex((f) => keyOf(f) === keyOf(k))
                    return (
                      <label key={keyOf(k)}>
                        <input
                          type="checkbox"
                          checked={index !== -1}
                          disabled={index === -1 && current.length >= 6}
                          onChange={() =>
                            patch({
                              columns:
                                index !== -1 ? current.filter((_, i) => index !== i) : [...current, k],
                            })
                          }
                        />
                        {k.label}
                        {index !== -1 ? ' (' + (index + 1) + ')' : ''}
                      </label>
                    )
                  })}
                </div>
              </details>
            )}
            {(q.sortField?.parent || c?.field.parent) && (
              <small>Any matching row qualifies. Sorting uses the first filled row.</small>
            )}
          </>
        )}
        {inverted && (
          <p className="error" role="alert">
            The end of the range must follow its start.
          </p>
        )}
        <footer className="vx-actions">
          {JSON.stringify(q) !== JSON.stringify(emptyQuery()) && (
            <button type="button" className="text-btn" onClick={() => set(emptyQuery())}>
              Reset all
            </button>
          )}
          <button className="btn primary" disabled={!!inverted}>
            Show results ({applyQuery(rows, q).length})
          </button>
        </footer>
      </form>
    </Modal>
  )
}

const layouts = {
  table: ['Table', Table2],
  cards: ['Cards', LayoutGrid],
  compact: ['Compact', List],
  timeline: ['Timeline', ListTree],
  board: ['Board', Columns3],
} as const
type Preset = {
  id: string
  name: string
  query: Query
  mode: Mode
  search?: string
  order?: string
}
type ViewProps = Controls & {
  mode: Mode
  setMode: (m: Mode) => void
  search?: string
  setSearch?: (s: string) => void
  order?: string
  setOrder?: (s: string) => void
}
function selectedLabels(rows: Entry[], q: Query) {
  const labels: [string, Partial<Query>][] = []
  for (const k of ['status', 'category', 'currency', 'access', 'branch', 'assignee'] as const) {
    if (q[k]) labels.push([q[k], { [k]: undefined }])
  }
  q.departments?.forEach((d) => labels.push([d, { departments: q.departments?.filter((x) => x !== d) }]))
  if (q.template) {
    const t = rows.find((x) => x.kind === 'record' && x.template.id === q.template)
    labels.push([t?.kind === 'record' ? t.template.name : 'Template', { template: undefined }])
  }
  const c = q.condition
  if (c)
    labels.push([
      [c.field.label, compareLabel(c.op, c.field).toLowerCase(), c.value, c.end ? 'to ' + c.end : '']
        .filter(Boolean)
        .join(' '),
      { condition: undefined },
    ])
  if (q.sortField)
    labels.push([
      q.sortField.label + ' · ' + (q.descending ? 'Descending' : 'Ascending'),
      { sortField: undefined, descending: false },
    ])
  if (q.columns?.length)
    labels.push(['Columns · ' + q.columns.map((k) => k.label).join(', '), { columns: undefined }])
  return labels
}

export function SavedViews(props: ViewProps) {
  const storage = 'tt-views-v3-' + props.workspace + '-' + props.scope
  return <Presets {...props} storage={storage} key={storage} />
}
function Presets({
  storage,
  workspace,
  query,
  rows,
  mode,
  change,
  setMode,
  order,
  setOrder,
  search,
  setSearch,
}: ViewProps & { storage: string }) {
  const [views, set] = useState<Preset[]>([])
  const [modal, show] = useState(false)
  const [removing, confirm] = useState('')
  const [name, title] = useState(''),
    [error, warn] = useState('')
  useEffect(() => {
    function reload(event?: StorageEvent) {
      if (event?.key && event.key !== storage) return
      try {
        const data = JSON.parse(localStorage.getItem(storage) || '[]')
        if (Array.isArray(data))
          set(data.filter((v) => v && typeof v.name === 'string' && modes.includes(v.mode) && v.query))
      } catch {
        warn('Saved views are unavailable in this browser.')
      }
    }
    reload()
    window.addEventListener('storage', reload)
    return () => window.removeEventListener('storage', reload)
  }, [storage])
  function persist(next: Preset[]) {
    try {
      localStorage.setItem(storage, JSON.stringify(next))
      set(next)
      warn('')
      return true
    } catch {
      warn('Could not save this view. Check browser storage.')
      return false
    }
  }
  function restore(view: Preset) {
    change(view.query)
    setMode(view.mode)
    setSearch?.(view.search || '')
    if (view.order) setOrder?.(view.order)
    show(false)
  }
  const chips = selectedLabels(rows, query)
  return (
    <div className="vx-strip">
      <div className="vx-layout" role="group" aria-label="Layout">
        {modes.map((m) => {
          const [label, Glyph] = layouts[m]
          return (
            <button
              type="button"
              key={m}
              aria-label={label + ' view'}
              title={label + ' view'}
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
            >
              <Glyph size={17} />
              <span>{label}</span>
            </button>
          )
        })}
      </div>
      <button
        className="vx-bookmark"
        onClick={() => {
          title('')
          confirm('')
          show(true)
        }}
        title="Save or open a view"
      >
        {views.length ? <Bookmark size={17} /> : <BookmarkPlus size={17} />}
        <span>{views.length ? 'Saved views (' + views.length + ')' : 'Save view'}</span>
      </button>
      {!!chips.length && (
        <div className="vx-chips">
          {chips.map(([label, patch], i) => (
            <button
              key={i}
              aria-label={'Remove ' + label}
              title={'Remove ' + label}
              onClick={() => change({ ...query, ...patch })}
            >
              <span className="truncate">{label}</span>
              <X size={14} />
            </button>
          ))}
          {chips.length > 1 && (
            <button className="text-btn" onClick={() => change(emptyQuery())}>
              Clear filters
            </button>
          )}
        </div>
      )}
      {modal && (
        <Modal title="Saved views" close={() => show(false)}>
          <p>
            Keep this layout and filters in your {workspace} workspace on this browser.
            {setSearch && search ? ' The current search is included.' : ''}
          </p>
          {views.map((v) => (
            <div className="vx-saved" key={v.id}>
              <button onClick={() => restore(v)}>
                <strong>{v.name}</strong>
                <small>
                  {[layouts[v.mode][0], v.search, ...selectedLabels(rows, v.query).map((c) => c[0])]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </button>
              {removing === v.id ? (
                <div className="vx-confirm">
                  <button
                    type="button"
                    className="text-btn danger"
                    onClick={() => {
                      persist(views.filter((x) => x.id !== v.id))
                      confirm('')
                    }}
                  >
                    Delete view
                  </button>
                  <button className="text-btn" type="button" onClick={() => confirm('')}>
                    Cancel
                  </button>
                </div>
              ) : (
                <Icon label={'Delete saved view ' + v.name} onClick={() => confirm(v.id)}>
                  <Trash2 />
                </Icon>
              )}
            </div>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (!name.trim()) return warn('Enter a name for this view.')
              if (views.some((x) => x.name.toLowerCase() === name.trim().toLowerCase()))
                return warn('Choose a different name.')
              if (persist([{ id: id(), name: name.trim(), query, mode, search, order }, ...views]))
                show(false)
            }}
          >
            <label className="label vx-name">
              Save current view
              <input
                className="input"
                required
                maxLength={70}
                placeholder="Name this view"
                value={name}
                onChange={(e) => title(e.target.value)}
              />
            </label>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <footer>
              <button className="btn" type="button" onClick={() => show(false)}>
                Cancel
              </button>
              <button className="btn primary">Save view</button>
            </footer>
          </form>
        </Modal>
      )}
    </div>
  )
}

export function ColumnTable({
  query,
  rows,
  files,
  open,
  checked,
  select,
}: {
  query: Query
  rows: Entry[]
  files?: Item[]
  open: (entry: Entry) => void
  checked?: string[]
  select?: (ids: string[]) => void
}) {
  const columns = query.columns || []
  const selection = !!checked && !!select
  return (
    <div className="vx-table" role="region" aria-label="Record fields" tabIndex={0}>
      <table>
        <thead>
          <tr>
            {selection && (
              <th scope="col">
                <Selection
                  checked={rows.every((x) => checked.includes(x.id))}
                  label="Select all"
                  onChange={() =>
                    select(rows.every((x) => checked.includes(x.id)) ? [] : rows.map((x) => x.id))
                  }
                />
              </th>
            )}
            <th scope="col">Name</th>
            {columns.map((f) => (
              <th scope="col" key={keyOf(f)}>
                {f.label}
              </th>
            ))}
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          <Growing
            rows={rows}
            list={JSON.stringify(query)}
            wrap={(more) => (
              <tr>
                <td colSpan={columns.length + (selection ? 3 : 2)}>{more}</td>
              </tr>
            )}
          >
            {(x) => (
              <tr key={x.id}>
                {selection && (
                  <td>
                    <Selection
                      checked={checked.includes(x.id)}
                      label={'Select ' + x.name}
                      onChange={() =>
                        select(
                          checked.includes(x.id)
                            ? checked.filter((s) => s !== x.id)
                            : [...checked, x.id],
                        )
                      }
                    />
                  </td>
                )}
                <th scope="row">
                  <button onClick={() => open(x)}>
                    <Logo row={x} />
                    {x.name}
                  </button>
                </th>
                {columns.map((f) => (
                  <td key={keyOf(f)}>{columnValue(x, f, rows, files)}</td>
                ))}
                <td>
                  <span className={'status ' + x.status}>{x.status}</span>
                </td>
              </tr>
            )}
          </Growing>
        </tbody>
      </table>
    </div>
  )
}

function line(row: Entry) {
  return row.kind === 'record'
    ? row.template.name
    : row.kind === 'subscription'
      ? row.plan + ' · ' + calendar(row.renewal)
      : row.category || row.access
}
export function OtherView({
  mode,
  rows,
  open,
}: {
  mode: Mode
  rows: Entry[]
  open: (entry: Entry) => void
}) {
  const compact = (x: Entry) => (
    <button className="vx-line" key={x.id} onClick={() => open(x)}>
      <Logo row={x} />
      <span className="truncate">{x.name}</span>
      <small className="truncate">{line(x)}</small>
      <span className={'status ' + x.status}>{x.status}</span>
    </button>
  )
  if (mode === 'compact')
    return (
      <div className="vx-compact">
        <Growing rows={rows} list={mode}>
          {compact}
        </Growing>
      </div>
    )
  const timeline = mode === 'timeline'
  const sections = new Map<string, Entry[]>()
  for (const x of timeline ? [...rows].sort((a, b) => b.modified - a.modified) : rows) {
    const state = x.kind === 'record' ? reviewState(x) : 'Open'
    const key = timeline ? day(new Date(x.modified)) : state === 'Open' ? x.status : state
    const list = sections.get(key) ?? []
    list.push(x)
    sections.set(key, list)
  }
  return (
    <div
      className={timeline ? 'vx-timeline' : 'vx-board'}
      aria-label={timeline ? 'Last modified by date' : 'Grouped by status'}
    >
      {timeline && <small>Grouped by last update</small>}
      {[...sections].map(([k, items]) => (
        <section key={k}>
          <h3>
            {timeline ? calendar(k) : k}
            <span>{items.length}</span>
          </h3>
          {timeline ? (
            <Growing rows={items} list={mode}>
              {compact}
            </Growing>
          ) : (
            <Growing rows={items} list={mode}>
              {(x) => (
                <button className="vx-tile" key={x.id} onClick={() => open(x)}>
                  <Logo row={x} />
                  <span>
                    {x.name}
                    <small>{line(x)}</small>
                    {x.assignee && <small>{x.assignee}</small>}
                  </span>
                </button>
              )}
            </Growing>
          )}
        </section>
      ))}
    </div>
  )
}

const sampleCSV =
  'Name,Website,Category,Departments,Access,Status,Notes\nHarbor,https://example.org,Development,Engineering;Operations,Licensed,Active,Team service\nHarbor,https://example.org,Development,Operations,Free,Inactive,Duplicate\nCompass,,Travel,Operations,Subscription,Active,Add a billing plan separately'
export function ImportCSV({
  workspace,
  rows,
  save,
  close,
}: {
  workspace: Workspace
  rows: Entry[]
  save: (entries: Entry[]) => Promise<void>
  close: () => void
}) {
  const [table, set] = useState<string[][]>([])
  const [file, name] = useState('')
  const [map, assign] = useState<Mapping>(() => autoMap([]))
  const [error, warn] = useState(''),
    [busy, wait] = useState(false)
  const [show, setShow] = useState('all'),
    [page, goto] = useState(0)
  const preview = useMemo(
    () => previewImport(table, map, rows, workspace),
    [table, map, rows, workspace],
  )
  const ready = preview.filter((x) => x.tool).length,
    duplicates = preview.filter((x) => x.duplicate).length
  const errors = preview.length - ready - duplicates
  const filtered = preview.filter((x) => show === 'all' || (show === 'issues' ? !!x.issue : !!x.tool))
  const pageSize = 10
  const mapped = Object.values(map).filter((n) => n >= 0)
  const conflict = mapped.length !== new Set(mapped).size
  const issue =
    map.name === -1 ? 'Map a name column to continue.' : conflict ? 'Map each column once.' : ''
  const reset = () => {
    warn('')
    setShow('all')
    goto(0)
  }
  function load(csv: string, label: string) {
    const data = parseCSV(csv)
    reset()
    set(data)
    name(label)
    assign(autoMap(data[0]))
  }
  async function upload(f: File) {
    reset()
    wait(true)
    set([])
    try {
      if (f.size > 2_097_152) throw Error('Choose a CSV smaller than 2 MB.')
      const input = await f.text()
      if (input.includes('\0') || input.includes('\uFFFD'))
        throw Error('Save as a UTF-8 CSV and try again.')
      load(input, f.name)
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Could not read this file.')
    } finally {
      wait(false)
    }
  }
  const quit = () => {
    if (!busy) close()
  }
  return (
    <Modal title="Import tools" close={quit} styleName="vx-wide">
      {!table.length ? (
        <>
          <p>
            Choose a comma-separated CSV with column names in the first row. Review duplicates and errors
            before adding anything.
          </p>
          <div className="vx-pick">
            <FileUp size={26} />
            <label className="label">
              Tool list · UTF-8 CSV
              <input
                className="input"
                type="file"
                disabled={busy}
                accept=".csv,text/csv"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (f) void upload(f)
                }}
              />
            </label>
            <small>Up to 2 MB and 5,000 tools</small>
          </div>
          <button
            type="button"
            className="text-btn"
            disabled={busy}
            onClick={() => load(sampleCSV, 'Sample tools.csv')}
          >
            Try a sample CSV
          </button>
        </>
      ) : (
        <>
          <div className="vx-filename">
            <strong className="truncate">{file}</strong>
            <button
              type="button"
              className="text-btn"
              disabled={busy}
              onClick={() => {
                set([])
                reset()
              }}
            >
              Change file
            </button>
          </div>
          <p>
            Importing to {workspace === 'team' ? 'the team' : 'your personal'} workspace. Missing access
            and status default to Free and Active. Separate departments with semicolons.
          </p>
          <h3>Map columns</h3>
          <div className="vx-grid">
            {columnKeys.map((k) => (
              <label className="label" key={k}>
                {k === 'kind' ? 'Item type' : columns[k][0]}
                {k === 'name' ? ' (required)' : ''}
                <select
                  className="input"
                  disabled={busy}
                  value={map[k]}
                  onChange={(e) => {
                    reset()
                    assign({ ...map, [k]: Number(e.target.value) })
                  }}
                >
                  <option value={-1}>{k === 'name' ? 'Choose a column' : 'Skip'}</option>
                  {table[0].map((title, i) => (
                    <option value={i} key={i}>
                      {i + 1}. {title || 'No heading'}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          {issue ? (
            <p className="error" role="alert">
              {issue}
            </p>
          ) : (
            <>
              <h3>Review rows</h3>
              <p aria-live="polite">
                {ready} ready · {duplicates} duplicate{duplicates !== 1 ? 's' : ''} · {errors} error
                {errors !== 1 ? 's' : ''}
              </p>
              <small>
                Only ready rows will be imported. Name matches are skipped. Plans and billing details
                must be entered separately.
              </small>
              <select
                className="input vx-filter"
                aria-label="Preview rows"
                value={show}
                onChange={(e) => {
                  goto(0)
                  setShow(e.target.value)
                }}
              >
                <option value="all">All rows</option>
                <option value="issues">Skipped rows</option>
                <option value="ready">Ready rows</option>
              </select>
              <div className="vx-preview">
                {filtered.slice(page * pageSize, (page + 1) * pageSize).map((x) => (
                  <div className="vx-check" key={x.line}>
                    <small>{x.line}</small>
                    <div>
                      {x.name || 'Unnamed'}
                      {x.tool && (
                        <small>
                          {[
                            x.tool.website,
                            x.tool.category,
                            x.tool.departments?.join(', '),
                            x.tool.access,
                            x.tool.status,
                            x.tool.description,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </small>
                      )}
                    </div>
                    <small className={x.issue ? 'danger' : 'accent'}>{x.issue || 'Ready'}</small>
                  </div>
                ))}
                {!filtered.length && <small>No rows in this group.</small>}
              </div>
              {filtered.length > pageSize && (
                <div className="vx-pages">
                  <button
                    type="button"
                    className="text-btn"
                    disabled={page === 0}
                    onClick={() => goto(page - 1)}
                  >
                    Previous
                  </button>
                  <small>
                    Page {page + 1} of {Math.ceil(filtered.length / pageSize)}
                  </small>
                  <button
                    type="button"
                    className="text-btn"
                    disabled={(page + 1) * pageSize >= filtered.length}
                    onClick={() => goto(page + 1)}
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <footer className="vx-actions">
        <button type="button" className="btn" onClick={quit} disabled={busy}>
          Cancel
        </button>
        {!!table.length && (
          <button
            type="button"
            className="btn primary"
            disabled={busy || !ready || !!issue}
            onClick={async () => {
              wait(true)
              warn('')
              try {
                await save(importedTools(preview))
                close()
              } catch (e) {
                warn(e instanceof Error ? e.message : 'Import failed. Try again.')
              } finally {
                wait(false)
              }
            }}
          >
            {busy ? 'Adding tools…' : 'Import ' + ready + ' tool' + (ready === 1 ? '' : 's')}
          </button>
        )}
      </footer>
    </Modal>
  )
}
