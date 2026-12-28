'use client'
import { enabled } from '../lib/features'
import { useUnsavedGuard } from './useUnsavedGuard'

import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { Check, FilePlus2, Paperclip, X } from 'lucide-react'
import { bytes, current, id, MAX_FILE, type Item, type Workspace } from '../lib/types'
import {
  currencies,
  type Catalog,
  type Entry,
  type Money,
  type RecordItem,
  type Subscription,
  type Template,
  type Tool,
  type Values,
  type Collection,
  webAddress,
} from '../lib/tracker'
import { Modal, Icon } from './Kit'
import { RecordFields, starterTemplates, validateRecord } from './RecordFields'
import './editor.css'
import { AmountType, PlanTerms } from './Finance'
import { DeadlineFields } from './DeadlineFields'
import { readDeadlines } from '../lib/deadlines'
import { startingValues, validateExpenseEdit } from '../lib/obligations'
import { readTerms, type AmountBasis } from '../lib/finance'
import { ScheduleEditor } from './Calendar'
import { intervalOf, intervals, readSchedule, scheduleOf, type Schedule } from '../lib/schedule'
import { TeamFields } from './Team'
import { departments } from '../lib/views'
import { checkConflict, conflictCopy } from '../lib/workspace'
import { canAddTo, canEdit, ownsCollection, roleOf } from '../lib/team'
import { fill, type Draft, type DraftFields } from '../lib/drafts'
import { FillFromText } from './FillFromText'

type Props = {
  kind: Entry['kind']
  entry?: Entry
  linkTool?: Tool
  workspace: Workspace
  catalog: Catalog
  files: Item[]
  save: (entry: Entry, uploads: File[]) => Promise<void>
  close: () => void
  collection?: string
  initialAccess?: string
  initialCategory?: string
  useTemplate?: Template
  parent?: Entry
  // The currency a new expense starts in.
  currency?: Money
  // What the person already typed on the first screen.
  initialName?: string
}

// The fields of an expense that are asked first.
const COST = ['currency', 'amount', 'upper']

// The rest of a form that asks a few things first. The fields stay in the form
// while it is closed, so they are saved either way.
function Rest({
  folded,
  open,
  box,
  children,
}: {
  folded: boolean
  open: boolean
  box: RefObject<HTMLDetailsElement | null>
  children: ReactNode
}) {
  if (!folded) return children
  return (
    <details className="ed-full ed-more" open={open} ref={box}>
      <summary>More details</summary>
      <div className="ed-grid">{children}</div>
    </details>
  )
}

function SuggestedText({
  label,
  value,
  options,
  change,
}: {
  label: string
  value: string
  options: string[]
  change: (value: string) => void
}) {
  const list = useId()
  const choices = [...new Set(options.filter(Boolean))].sort((a, b) => a.localeCompare(b))
  return (
    <label className="label">
      {label}
      <input
        className="input"
        value={value}
        list={list}
        maxLength={100}
        placeholder="Choose or type"
        onChange={(e) => change(e.target.value)}
      />
      <datalist id={list}>
        {choices.map((x) => (
          <option key={x} value={x} />
        ))}
      </datalist>
    </label>
  )
}

function websiteValid(value: string) {
  try {
    const url = new URL(value)
    return /^https?:\/\//i.test(value) && !!url.hostname && !url.username && !url.password
  } catch {
    return false
  }
}

function AttachmentPicker({
  files,
  selected,
  uploads,
  attach,
  remove,
  upload,
  unload,
  report,
}: {
  files: Item[]
  selected: string[]
  uploads: File[]
  attach: (id: string) => void
  remove: (id: string) => void
  upload: (files: File[]) => void
  unload: (index: number) => void
  report: (error: string) => void
}) {
  const picker = useRef<HTMLInputElement>(null)
  const available = files.filter((x) => !selected.includes(x.id))
  function choose(picked: File[]) {
    if (!picked.length) return
    const large = picked.find((f) => f.size > MAX_FILE)
    if (large) {
      report('No new files added. ' + large.name + ' exceeds the ' + bytes(MAX_FILE) + ' file limit.')
      return
    }
    report('')
    upload(picked)
  }
  const attachments = selected.map((key) => {
    const file = files.find((f) => f.id === key)
    return {
      key,
      name: file?.name || 'Unavailable file',
      size: file ? current(file)?.size : undefined,
      detach: () => remove(key),
    }
  })
  const pending = uploads.map((file, i) => ({
    key: 'upload-' + i,
    name: file.name,
    size: file.size,
    detach: () => unload(i),
  }))
  return (
    <fieldset className="ed-section">
      <legend>Attachments</legend>
      <div className="ed-pick">
        {files.length > 0 && (
          <select
            className="input"
            aria-label="Choose existing file"
            disabled={!available.length}
            value=""
            onChange={(e) => {
              if (e.target.value) attach(e.target.value)
            }}
          >
            <option value="">{available.length ? 'Choose existing file' : 'All files attached'}</option>
            {available.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name} · {bytes(current(f)?.size ?? 0)}
              </option>
            ))}
          </select>
        )}
        <button type="button" className="btn" onClick={() => picker.current?.click()}>
          <FilePlus2 />
          Add files
        </button>
        <input
          hidden
          ref={picker}
          type="file"
          multiple
          aria-label="Add files from device"
          onChange={(e) => {
            choose(Array.from(e.target.files ?? []))
            e.target.value = ''
          }}
        />
      </div>
      <small>DonLoft preview · Stored in this browser only · {bytes(MAX_FILE)} per file</small>
      <div aria-live="polite">
        {[...attachments, ...pending].map((file) => (
          <div key={file.key} className="ed-attachment">
            <Paperclip aria-hidden size={15} />
            <span className="truncate" title={file.name}>
              {file.name}
            </span>
            {file.size !== undefined && <small>{bytes(file.size)}</small>}
            <Icon type="button" label={'Remove ' + file.name} onClick={file.detach}>
              <X />
            </Icon>
          </div>
        ))}
      </div>
    </fieldset>
  )
}

export default function Editor({
  kind,
  entry: incoming,
  initialAccess,
  initialCategory,
  useTemplate,
  parent,
  linkTool,
  workspace,
  catalog,
  files,
  save,
  close,
  collection,
  currency = 'GHS',
  initialName = '',
}: Props) {
  const [entry] = useState(incoming)
  const [conflict, setConflict] = useState(false)
  const [unsaved, mark] = useState(false)
  const [discard, ask] = useState(false)
  const [copy, keepCopy] = useState(false)
  const [rebind, bindCurrent] = useState<string[]>([])
  const changed = checkConflict(entry, incoming)
  function requestClose() {
    if (!busy) {
      if (unsaved) ask(true)
      else close()
    }
  }
  useUnsavedGuard(unsaved)
  const tool = entry?.kind === 'tool' ? entry : undefined
  const subscription = entry?.kind === 'subscription' ? entry : undefined
  const record = entry?.kind === 'record' ? entry : undefined
  const initial = entry ?? linkTool
  const nameInput = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [name, setName] = useState(initial?.name ?? initialName)
  const [category, setCategory] = useState(
    initial?.category ?? useTemplate?.name ?? initialCategory ?? '',
  )
  const [department, setDepartment] = useState(
    initial ? departments(initial).join(', ') : parent?.department || '',
  )
  const [collections, setCollections] = useState<string[]>(
    entry?.collections ?? (collection ? [collection] : []),
  )
  const [attachments, setAttachments] = useState<string[]>(entry?.attachments ?? [])
  const [uploads, setUploads] = useState<File[]>([])
  const [toolId, setToolId] = useState(subscription?.toolId ?? linkTool?.id ?? '')
  const [template, setTemplate] = useState<Template | undefined>(record?.template ?? useTemplate)
  const expense = kind === 'record' && !!Object.keys(startingValues(template, currency)).length
  // A form asks a few things first and folds the rest, except for records made
  // from a person's own template. Decided once, so nothing moves while typing.
  const [folded] = useState(kind !== 'record' || expense)
  const rest = useRef<HTMLDetailsElement>(null)
  const unfold = () => {
    if (rest.current) rest.current.open = true
  }
  const [basis, setBasis] = useState<AmountBasis>(subscription?.basis ?? 'Exact')
  // How often an expense comes back is asked beside its due date, once it has one.
  const [chosenRepeat, setRepeat] = useState<Schedule['repeat']>()
  const asksFirst =
    folded &&
    expense &&
    !!template?.fields.some((f) => f.id === 'due' && f.kind === 'date') &&
    !template.fields.some((f) => f.id === 'interval')
  const repeat =
    chosenRepeat ??
    (record && record.template.id === template?.id
      ? scheduleOf(record).repeat
      : intervalOf({}, template))
  const noun = expense ? 'expense' : kind
  const heading = (entry ? 'Edit ' : kind === 'record' ? 'New ' : 'Add ') + noun
  const [values, setValues] = useState<Values>(
    (record?.progress?.date &&
    record.progress.source !== 'manual' &&
    record.template.fields.some((f) => f.id === record.progress?.source)
      ? { ...record.values, [record.progress.source]: record.progress.date }
      : record?.values) ??
      (parent && parent.kind === 'record' && useTemplate?.id === workspace + '-service'
        ? {
            asset: String(parent.values.asset || parent.name),
            equipment: parent.id,
            date: new Date().toLocaleDateString('sv-SE'),
          }
        : startingValues(useTemplate, currency)),
  )
  const asksRepeat = asksFirst && !!values.due
  // A new expense counts at once: a draft has no reminder and can't be paid.
  const [chosenStatus, setStatus] = useState<Entry['status'] | undefined>(entry?.status)
  const status = chosenStatus ?? (kind !== 'record' ? 'Active' : expense ? 'Complete' : 'Draft')
  const tools = catalog.entries.filter(
    (x): x is Tool => x.kind === 'tool' && !x.deleted && x.workspace === workspace,
  )
  const templates = catalog.templates.filter((t) => t.workspace === workspace)
  // Collections this person may add to, and those the item is already in.
  const groups = catalog.collections.filter(
    (c) => c.workspace === workspace && (canAddTo(catalog, c, [kind]) || collections.includes(c.id)),
  )
  // Only a collection's owner takes an item out of it.
  const fixed = (c: Collection) => !ownsCollection(catalog, c) && !!entry?.collections.includes(c.id)
  const hasPayments = !!subscription?.payments.length
  // Fill from text: `fields` is what the untracked inputs start from. A new
  // round remounts them, so each keeps what the person typed or takes the
  // draft's value. `drafted` is what drafts put there, to tell the two apart.
  const form = useRef<HTMLFormElement>(null)
  const [prefill, setPrefill] = useState<{
    round: number
    terms: number
    fields: DraftFields
    drafted: DraftFields
  }>({ round: 0, terms: 0, fields: {}, drafted: {} })
  function applyDraft(draft: Draft) {
    if (kind === 'record') return { filled: [], missing: [] }
    const data = new FormData(form.current!)
    const text = (key: string) => String(data.get(key) ?? '')
    const typed: DraftFields = {
      website: text('website'),
      access: text('access'),
      plan: text('plan'),
      seats: text('seats'),
      cycle: text('cycle'),
      renewal: text('renewal'),
    }
    // A variable, range or percentage amount is the person's own choice.
    const exact = text('basis') === 'Exact'
    const now: DraftFields = {
      ...typed,
      name,
      category,
      amount: exact ? text('cost') : 'set',
      currency: text('currency'),
    }
    const result = fill(kind, draft, now, {
      access: initialAccess ?? 'Free',
      seats: '1',
      currency: 'GHS',
      cycle: 'Monthly',
      ...prefill.drafted,
    })
    const { fields } = result
    if (fields.name) setName(fields.name)
    if (fields.category) setCategory(fields.category)
    setPrefill({
      round: prefill.round + 1,
      terms: prefill.terms + (fields.amount ? 1 : 0),
      fields: { ...now, ...fields },
      drafted: { ...prefill.drafted, ...fields },
    })
    // What was filled in is there to be checked, so show it.
    if (['plan', 'seats', 'category'].some((key) => key in fields)) unfold()
    mark(true)
    return result
  }

  useEffect(() => {
    // Someone who has typed the name goes on with the cost.
    const cost = initialName && form.current?.querySelector<HTMLElement>('[name="cost"]')
    ;(cost || nameInput.current)?.focus()
  }, [initialName])

  function link(key: string) {
    const old = tools.find((x) => x.id === toolId)
    const next = tools.find((x) => x.id === key)
    setToolId(key)
    if (!next) return
    if (!name.trim() || name === old?.name) setName(next.name)
    if (!category.trim() || category === old?.category) setCategory(next.category)
    if (!department.trim() || department === old?.department) setDepartment(next.department)
  }

  // The questions about an expense that come first.
  const first = {
    previewOnly: true,
    workspace,
    templates,
    template,
    values,
    onChange: (_: Template, v: Values) => setValues(v),
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setError('')
    if (!name.trim()) {
      setError('Enter a name before saving.')
      nameInput.current?.focus()
      return
    }
    if (entry && changed && !copy) {
      setConflict(true)
      return
    }
    if (entry && !copy && !canEdit(catalog, incoming))
      return setError('Your access changed. Close and reopen this entry.')
    let saving = false
    const data = new FormData(event.currentTarget)
    const field = (key: string) => String(data.get(key) ?? '').trim()
    try {
      const common = {
        id: entry?.id ?? id(),
        workspace,
        name: name.trim(),
        category: category.trim(),
        department:
          department
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)[0] || '',
        departments: [
          ...new Set(
            department
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
          ),
        ],
        assignee:
          field('assignee') ||
          (initial?.assignee && !data.has('assignee') && initial.assignee) ||
          undefined,
        branch:
          field('branch') || (initial?.branch && !data.has('branch') && initial.branch) || undefined,
        relatedId: parent?.id ?? entry?.relatedId,
        pins: {
          ...entry?.pins,
          ...Object.fromEntries(
            rebind.map((k) => [k, files.find((f) => f.id === k)?.versions[0]?.id || '']),
          ),
        },
        description: field('description'),
        collections,
        attachments,
        created: entry?.created ?? entry?.modified ?? Date.now(),
        favorite: entry?.favorite,
        modified: Date.now(),
      }
      let next: Entry
      if (kind === 'tool') {
        const website = webAddress(field('website'))
        if (website && !websiteValid(website)) {
          setError('Enter a website such as example.com, without a username or password.')
          event.currentTarget.querySelector<HTMLInputElement>('[name="website"]')?.focus()
          return
        }
        next = {
          ...common,
          kind,
          website,
          access: field('access') as Tool['access'],
          status: status as Tool['status'],
        }
      } else if (kind === 'subscription') {
        const renewal = field('renewal')
        const seats = Number(field('seats'))
        const cost = Number(field('cost'))
        if (!Number.isSafeInteger(seats) || seats < 1)
          throw new Error('Enter a whole number of seats, starting at 1.')
        if (
          !field('cost') ||
          !Number.isFinite(cost) ||
          cost < 0 ||
          !Number.isSafeInteger(Math.round(cost * 100))
        )
          return setError('Enter a valid amount for this billing cycle.')
        if (!/^\d{4}-\d{2}-\d{2}$/.test(renewal)) return setError('Choose a valid renewal date.')
        next = {
          ...common,
          kind,
          toolId: toolId || undefined,
          status: status as Subscription['status'],
          plan: field('plan'),
          seats,
          cost,
          currency: hasPayments ? subscription!.currency : (field('currency') as Money),
          cycle: field('cycle') as Subscription['cycle'],
          renewal,
          anchorDay:
            subscription?.renewal === renewal && subscription.anchorDay
              ? subscription.anchorDay
              : Number(renewal.slice(-2)),
          payments: subscription?.payments ?? [],
          ...readTerms(data, cost, subscription),
          ...readDeadlines(data, renewal),
        }
      } else {
        const problem = validateRecord(template, values, status === 'Complete')
        if (folded && problem === 'Amount is required.')
          return setError(
            'Enter the amount. If you don’t know it yet, open More details and choose Unknown as the amount type.',
          )
        if (problem || !template) throw new Error(problem || 'Choose a template or create one.')
        const followup = readSchedule(data, template, values, record)
        const schedule = followup.schedule
        if (
          status === 'Complete' &&
          schedule &&
          !['off', 'event'].includes(schedule.source) &&
          schedule.repeat !== 'Once' &&
          !schedule.date
        )
          throw new Error('Choose a due date for this recurring record or turn off its follow-up.')
        next = {
          ...common,
          kind,
          template,
          values,
          status: status as RecordItem['status'],
          reviews: record?.reviews,
          expenseLedger: record?.expenseLedger,
          ...followup,
        }
        if (record && !copy) validateExpenseEdit(record, next)
      }
      setBusy(true)
      saving = true
      await save(copy ? conflictCopy(next) : next, uploads)
    } catch (reason) {
      setBusy(false)
      // What needs attention may be in the folded part.
      if (!saving) unfold()
      setError(reason instanceof Error ? reason.message : 'Could not save this item. Try again.')
    }
  }

  return (
    <Modal title={heading} styleName="entry-editor" close={requestClose}>
      <form
        ref={form}
        onSubmit={submit}
        aria-busy={busy}
        onChangeCapture={() => mark(true)}
        // A browser can't point at a field that is folded away.
        onInvalidCapture={(e) => {
          if (rest.current?.contains(e.target as Node)) unfold()
        }}
        onClickCapture={(e) => {
          if (
            (e.target as Element).closest('button[type="button"]') &&
            !(e.target as Element).closest('.ed-actions')
          )
            mark(true)
        }}
      >
        <div className="ed-scroll">
          {!entry && kind !== 'record' && (
            <FillFromText kind={kind} workspace={workspace} apply={applyDraft} />
          )}
          <fieldset disabled={busy} className="ed-grid">
            <label className={'label' + (folded ? ' ed-full' : '')}>
              {kind === 'tool'
                ? 'Tool name'
                : kind === 'subscription'
                  ? 'Subscription name'
                  : expense
                    ? 'Expense name'
                    : 'Record name'}
              <input
                ref={nameInput}
                className="input"
                required
                maxLength={160}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={
                  expense
                    ? 'e.g. Office rent'
                    : kind === 'record'
                      ? 'e.g. Laptop inspection'
                      : 'e.g. Figma'
                }
              />
            </label>
            {kind === 'tool' && (
              <>
                <label className="label">
                  Website
                  <input
                    className="input"
                    name="website"
                    key={prefill.round}
                    type="text"
                    inputMode="url"
                    autoCapitalize="none"
                    maxLength={2048}
                    defaultValue={prefill.fields.website ?? tool?.website}
                    placeholder="example.com"
                  />
                </label>
                <label className="label">
                  Access type
                  <select
                    className="input"
                    name="access"
                    key={prefill.round}
                    defaultValue={prefill.fields.access ?? tool?.access ?? initialAccess ?? 'Free'}
                  >
                    <option>Free</option>
                    <option>Licensed</option>
                    <option>Subscription</option>
                  </select>
                </label>
              </>
            )}
            {kind === 'subscription' && (
              <>
                <PlanTerms
                  key={prefill.terms}
                  basis={basis}
                  initial={subscription}
                  amount={prefill.terms ? prefill.fields.amount : undefined}
                  money={prefill.terms ? (prefill.fields.currency as Money) : undefined}
                />
                <label className="label">
                  Billing cycle
                  <select
                    className="input"
                    name="cycle"
                    key={prefill.round}
                    defaultValue={prefill.fields.cycle ?? subscription?.cycle ?? 'Monthly'}
                  >
                    <option>Weekly</option>
                    <option>Monthly</option>
                    <option>Quarterly</option>
                    <option>Yearly</option>
                  </select>
                </label>
                {hasPayments && (
                  <small className="ed-full ed-hint">
                    Currency stays fixed once a payment is recorded.
                  </small>
                )}
                <label className="label ed-full">
                  Next renewal
                  <input
                    className="input"
                    name="renewal"
                    key={prefill.round}
                    type="date"
                    max="9999-12-31"
                    required
                    defaultValue={prefill.fields.renewal ?? subscription?.renewal}
                  />
                </label>
              </>
            )}
            {linkTool && !entry && <p className="ed-full ed-hint">Linked to {linkTool.name}</p>}
            {asksFirst && (
              <>
                <div className="ed-full ed-cost">
                  <RecordFields {...first} shows={(field) => COST.includes(field)} />
                </div>
                <div className="ed-due">
                  <RecordFields {...first} shows={(field) => field === 'due'} />
                </div>
                {asksRepeat ? (
                  <label className="label">
                    Repeat
                    <select
                      className="input"
                      name="scRepeat"
                      value={repeat}
                      onChange={(e) => setRepeat(e.target.value as Schedule['repeat'])}
                    >
                      {intervals.map((x) => (
                        <option value={x} key={x}>
                          {x === 'Month end' ? 'Last day of every month' : x}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <p className="ed-aside">Add a due date to be reminded before it.</p>
                )}
              </>
            )}
            <Rest folded={folded} open={!!entry} box={rest}>
              {kind === 'subscription' && (
                <>
                  <DeadlineFields initial={subscription} />
                  <label className="label">
                    Plan
                    <input
                      className="input"
                      name="plan"
                      key={prefill.round}
                      maxLength={100}
                      defaultValue={prefill.fields.plan ?? subscription?.plan}
                      placeholder="e.g. Professional"
                    />
                  </label>
                  <label className="label">
                    Seats
                    <input
                      className="input"
                      name="seats"
                      key={prefill.round}
                      type="number"
                      inputMode="numeric"
                      required
                      min={1}
                      step={1}
                      defaultValue={prefill.fields.seats ?? subscription?.seats ?? 1}
                    />
                  </label>
                  <AmountType value={basis} change={setBasis} />
                </>
              )}
              {kind === 'subscription' && (
                <label className="label ed-full">
                  Linked tool
                  <select className="input" value={toolId} onChange={(e) => link(e.target.value)}>
                    <option value="">No linked tool</option>
                    {toolId && !tools.some((t) => t.id === toolId) && (
                      <option value={toolId}>Unavailable tool</option>
                    )}
                    {tools.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="label">
                Status
                <select
                  className="input"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as Entry['status'])}
                >
                  {(kind === 'tool'
                    ? ['Active', 'Inactive']
                    : kind === 'subscription'
                      ? ['Active', 'Paused', 'Cancelled']
                      : ['Draft', 'Complete']
                  ).map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <SuggestedText
                label="Category"
                value={category}
                change={setCategory}
                options={[
                  ...catalog.entries.map((x) => x.category),
                  'AI',
                  'Business',
                  'E-commerce',
                  'Other',
                  'Design',
                  'Development',
                  'Communication',
                  'Productivity',
                  'Finance',
                  'Operations',
                ]}
              />
              <SuggestedText
                label="Departments · comma separated"
                value={department}
                change={setDepartment}
                options={[
                  ...catalog.entries.flatMap((x) => departments(x)),
                  'Design',
                  'Engineering',
                  'Marketing',
                  'Operations',
                  'Finance',
                  'Sales',
                ]}
              />
              <TeamFields initial={initial} catalog={catalog} />
              {kind === 'record' && (
                <div className="ed-full">
                  {parent && <p className="ed-hint">Linked to {parent.name}</p>}
                  <RecordFields
                    shows={asksFirst ? (field) => field !== 'due' && !COST.includes(field) : undefined}
                    allowPublish={roleOf(catalog) === 'Supervisor'}
                    workspace={workspace}
                    entries={catalog.entries.filter((x) => !x.deleted && x.id !== entry?.id)}
                    files={files}
                    templates={templates.length ? templates : starterTemplates(workspace)}
                    template={template}
                    values={values}
                    onChange={(t: Template, v: Values) => {
                      if (t.name !== template?.name && (!category.trim() || category === template?.name))
                        setCategory(t.name)
                      const chosen = !entry && t.id !== template?.id && !Object.keys(v).length
                      setTemplate(t)
                      setValues(chosen ? startingValues(t, currency) : v)
                    }}
                  />
                  {template && (
                    <ScheduleEditor
                      key={template.id}
                      template={template}
                      values={values}
                      initial={record}
                      start={asksFirst && !record ? 'Once' : undefined}
                      asked={asksRepeat ? repeat : undefined}
                    />
                  )}
                </div>
              )}
              <label className="label ed-full">
                {kind === 'record' ? 'Additional notes' : 'Notes'}
                <textarea
                  className="input"
                  name="description"
                  rows={2}
                  maxLength={2000}
                  defaultValue={entry?.description}
                  placeholder="Add a short note"
                />
              </label>
              {roleOf(catalog) === 'Supervisor' && groups.length > 0 && (
                <fieldset className="ed-full ed-section">
                  <legend>Collections</legend>
                  <div className="ed-groups">
                    {groups.map((group) => {
                      const checked = collections.includes(group.id)
                      return (
                        <button
                          key={group.id}
                          type="button"
                          aria-pressed={checked}
                          disabled={fixed(group)}
                          title={
                            fixed(group) ? 'Only the collection’s owner can remove items' : undefined
                          }
                          onClick={() =>
                            setCollections(
                              checked
                                ? collections.filter((k) => k !== group.id)
                                : [...collections, group.id],
                            )
                          }
                        >
                          {checked ? (
                            <Check size={15} />
                          ) : (
                            <span aria-hidden style={{ backgroundColor: group.color }} />
                          )}
                          {group.name}
                          {group.shared && kind === 'tool' ? ' · Shared' : ''}
                        </button>
                      )
                    })}
                  </div>
                  {kind === 'tool' &&
                    groups.some((group) => group.shared && collections.includes(group.id)) && (
                      <small className="ed-share-note">
                        Shared collections show the tool’s name and category in the link preview.
                      </small>
                    )}
                </fieldset>
              )}
              <div className="ed-full" hidden={!enabled.files}>
                <AttachmentPicker
                  files={files.filter((f) => f.workspace === workspace && !f.tint && !f.deleted)}
                  selected={attachments}
                  uploads={uploads}
                  attach={(key) => setAttachments((prev) => [...prev, key])}
                  remove={(key) => setAttachments((prev) => prev.filter((item) => item !== key))}
                  upload={(added) => setUploads((prev) => [...prev, ...added])}
                  unload={(n) => setUploads((prev) => prev.filter((_, i) => n !== i))}
                  report={setError}
                />
                {attachments.map((key) => {
                  const file = files.find((f) => f.id === key)
                  if (!file || !entry?.pins?.[key] || file.versions[0].id === entry.pins[key])
                    return null
                  return (
                    <label className="row ed-hint" key={key}>
                      <input
                        type="checkbox"
                        checked={rebind.includes(key)}
                        onChange={(e) =>
                          bindCurrent(
                            e.target.checked ? [...rebind, key] : rebind.filter((k) => k !== key),
                          )
                        }
                      />
                      Replace pinned evidence with latest version of {file.name}
                    </label>
                  )
                })}
              </div>
            </Rest>
          </fieldset>
        </div>
        <div className="ed-actions">
          {discard && (
            <div className="confirm-line" role="alert">
              <b>Discard unsaved edits?</b>
              <button type="button" className="btn" onClick={() => ask(false)}>
                Keep editing
              </button>
              <button type="button" className="btn danger" onClick={close}>
                Discard
              </button>
            </div>
          )}
          {conflict && (
            <div className="confirm-line" role="alert">
              <b>This item changed in another tab.</b>
              {kind !== 'subscription' ? (
                <button
                  className="btn"
                  type="button"
                  onClick={() => {
                    keepCopy(true)
                    setConflict(false)
                  }}
                >
                  Keep my edits as a copy
                </button>
              ) : (
                <p>Close and reopen the current plan to protect its payment history.</p>
              )}
              <button className="btn" type="button" onClick={close}>
                Use latest
              </button>
            </div>
          )}
          {copy && <small>Saving will create a separate copy and preserve the other change.</small>}
          {error && (
            <div role="alert" className="error">
              {error}
            </div>
          )}
          <footer>
            <button type="button" className="btn" disabled={busy} onClick={requestClose}>
              Cancel
            </button>
            <button type="submit" className="btn primary" disabled={busy}>
              {busy ? 'Saving…' : entry ? 'Save changes' : kind === 'record' ? 'Save ' + noun : heading}
            </button>
          </footer>
        </div>
      </form>
    </Modal>
  )
}
