import { useState, useEffect, useRef, type KeyboardEvent } from 'react'
import { useKept } from '../lib/place'
import type { Workspace } from '../lib/types'
import {
  ChevronLeft,
  ChevronRight,
  Clock3,
  CalendarDays,
  Check,
  Bell,
  ClipboardList,
  CreditCard,
  History,
  X,
} from 'lucide-react'
import {
  type Entry,
  type RecordItem,
  type Subscription,
  type Values,
  type Template,
  day,
  money,
} from '../lib/tracker'
import { isExpense, expensePlan, canPayExpense } from '../lib/obligations'
import { putSchedule, type Schedule } from '../lib/schedule'
import { balance, chargeLabel, hasPartial, paymentTotal } from '../lib/finance'
import {
  activeRecord,
  asDate,
  completeOccurrence,
  dateChoice,
  dueItems,
  intervalOf,
  intervals,
  isDate,
  leads,
  monthShift,
  nextOccurrence,
  occurrencesInRange,
  plusDays,
  scheduleLabel,
  scheduleOf,
  snoozeRecord,
  type DueItem,
} from '../lib/schedule'
import { visibleField } from '../lib/fields'
import { Icon } from './Kit'
import { Growing } from './Growing'
import './schedule.css'

const label = (s: string) =>
  isDate(s)
    ? asDate(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : ''
const reminder = (n: number) => (n === 0 ? 'On the day' : n === 1 ? '1 day before' : n + ' days before')
type Save = (r: RecordItem) => Promise<unknown>

export function ScheduleEditor({
  template,
  values,
  initial,
  start,
  asked,
}: {
  template?: Template
  values: Values
  initial?: RecordItem
  // What a new record repeats, if not what its template says.
  start?: Schedule['repeat']
  // Set while the form asks how often elsewhere.
  asked?: Schedule['repeat']
}) {
  if (!template) return null
  return (
    <Settings
      key={template.id + String(values.interval)}
      template={template}
      values={values}
      initial={initial?.template.id === template.id ? initial : undefined}
      start={start}
      asked={asked}
    />
  )
}
function Settings({
  template,
  values,
  initial,
  start,
  asked,
}: {
  template: Template
  values: Values
  initial?: RecordItem
  start?: Schedule['repeat']
  asked?: Schedule['repeat']
}) {
  const old = initial && initial.values.interval === values.interval ? scheduleOf(initial) : undefined
  const [choice, set] = useState(old?.source ?? (values.interval === 'Per visit' ? 'event' : undefined))
  const dates = template.fields.filter((f) => f.kind === 'date' && visibleField(f, values))
  const source =
    choice && (['manual', 'off', 'event'].includes(choice) || dates.some((f) => f.id === choice))
      ? choice
      : dateChoice(template, values)
  const [manual, pick] = useState(old?.source === 'manual' ? old.date : '')
  const [chosen, cadence] = useState(old?.repeat ?? start ?? intervalOf(values, template))
  const repeat = asked ?? chosen
  const date = source === 'manual' ? manual : String(values[source] || '')
  const due = repeat === 'Month end' && isDate(date) ? monthShift(date, 0, 31) : date
  const active = source !== 'off' && source !== 'event'
  const repeats =
    values.interval && intervalOf(values) !== 'Once'
      ? intervals.filter(
          (x) => x === values.interval || (x === 'Month end' && values.interval === 'Monthly'),
        )
      : intervals
  return (
    <div className="ed-full sc-settings">
      <h3>
        <CalendarDays size={17} /> Schedule
      </h3>
      <div className="ed-grid">
        <label className="label">
          Follow-up
          <select name="scSource" className="input" value={source} onChange={(e) => set(e.target.value)}>
            <option value="off">No follow-up</option>
            {dates.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
            <option value="manual">Separate due date</option>
            <option value="event">Log events as they happen</option>
          </select>
        </label>
        {source === 'manual' && (
          <label className="label">
            First due date
            <input
              name="scDate"
              type="date"
              required
              className="input"
              value={manual}
              onChange={(e) => pick(e.target.value)}
            />
          </label>
        )}
        {active && (
          <>
            {!asked && (
              <label className="label">
                Repeat
                <select
                  className="input"
                  name="scRepeat"
                  value={repeat}
                  onChange={(e) => cadence(e.target.value as typeof repeat)}
                >
                  {repeats.map((x) => (
                    <option value={x} key={x}>
                      {x === 'Month end' ? 'Last day of every month' : x}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="label">
              In-app reminder
              <select name="scLead" className="input" defaultValue={old?.lead ?? 7}>
                {leads.map((x) => (
                  <option key={x} value={x}>
                    {reminder(x)}
                  </option>
                ))}
              </select>
            </label>
            {old?.closed && old.date === due && old.source === source && old.repeat === repeat ? (
              <label className="label">
                <input name="scReopen" type="checkbox" /> Reopen completed follow-up
              </label>
            ) : (
              <small className="sc-hint">
                {isDate(due)
                  ? 'Next action · ' + label(due) + '. Reminders start when the record is complete.'
                  : 'Fill in the date to show this record on the calendar.'}
              </small>
            )}
          </>
        )}
        {source === 'event' && (
          <small className="sc-hint">
            Use Log event in the completed record to keep a dated history without a fixed schedule.
          </small>
        )}
      </div>
    </div>
  )
}

function ScheduleAction({ row, save }: { row: RecordItem; save: Save }) {
  const s = scheduleOf(row)
  const [mode, show] = useState<'' | 'done' | 'later'>('')
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const editing = useRef(row)
  function begin(action: 'done' | 'later') {
    editing.current = row
    show(action)
    fail('')
  }
  const next = nextOccurrence(s.date, s.repeat, s.anchor)
  const event = s.source === 'event'
  const snoozed = s.snooze && s.snooze > day()
  const done = event ? 'Log event' : 'Complete'
  async function commit(run: () => RecordItem) {
    wait(true)
    fail('')
    try {
      if (mode && JSON.stringify(editing.current) !== JSON.stringify(row))
        throw Error('This record was updated. Cancel this action and check the new schedule.')
      await save(run())
      show('')
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Could not save. Try again.')
    } finally {
      wait(false)
    }
  }
  return (
    <div className="sc-action">
      {mode ? (
        <form
          className="sc-log"
          onSubmit={(e) => {
            e.preventDefault()
            const data = new FormData(e.currentTarget)
            const date = String(data.get('date'))
            void commit(() =>
              mode === 'later'
                ? snoozeRecord(row, date)
                : completeOccurrence(row, String(data.get('note') ?? ''), date),
            )
          }}
        >
          <div className="sc-flow">
            <b>{mode === 'later' ? 'Snooze reminder' : event ? 'Log event' : 'Complete follow-up'}</b>
            <Icon
              type="button"
              className="push"
              label="Cancel"
              disabled={busy}
              onClick={() => {
                show('')
                fail('')
              }}
            >
              <X />
            </Icon>
          </div>
          <label className="label">
            {mode === 'later' ? 'Remind me on' : event ? 'Event date' : 'Completed on'}
            <input
              type="date"
              className="input"
              name="date"
              key={mode}
              min={mode === 'later' ? plusDays(day(), 1) : undefined}
              max={mode === 'done' ? day() : undefined}
              required
              defaultValue={mode === 'done' ? day() : plusDays(day(), 1)}
            />
          </label>
          {mode === 'done' && (
            <label className="label">
              Note
              <input
                className="input"
                name="note"
                maxLength={400}
                placeholder={event ? 'What happened?' : 'Optional outcome'}
              />
            </label>
          )}
          <small>
            {mode === 'later'
              ? 'The due date stays the same.'
              : event
                ? 'This adds a dated entry to the history.'
                : (next ? 'Next due ' + label(next) + '.' : 'This closes the reminder.') +
                  ' No payment is recorded.'}
          </small>
          <button className="btn primary" disabled={busy}>
            {mode === 'later' ? 'Save reminder' : event ? 'Save event' : 'Confirm completion'}
          </button>
        </form>
      ) : (
        <div className="sc-flow">
          {!isExpense(row) && (
            <button type="button" className="btn tinted" disabled={busy} onClick={() => begin('done')}>
              <Check />
              {done}
            </button>
          )}
          {!event && (
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() =>
                snoozed
                  ? void commit(() => ({
                      ...row,
                      modified: Date.now(),
                      ...putSchedule(row, { ...s, snooze: undefined }),
                    }))
                  : begin('later')
              }
            >
              <Clock3 />
              {snoozed ? 'Resume reminders' : 'Snooze'}
            </button>
          )}
        </div>
      )}
      {error && (
        <p className="danger" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

export function ScheduleDetail({
  row,
  save,
  readOnly,
}: {
  row: RecordItem
  save: Save
  readOnly: boolean
}) {
  const s = scheduleOf(row)
  const history = row.occurrences ?? []
  const event = s.source === 'event'
  const enabled = activeRecord(row)
  if (s.source === 'off' && !history.length) return null
  return (
    <section className="sc-detail">
      {s.source !== 'off' && (
        <>
          <h3>
            <CalendarDays size={17} /> {event ? 'Event log' : scheduleLabel(row.template, s.source)}
          </h3>
          <small>
            {event
              ? isExpense(row)
                ? 'Record a payment for each event.'
                : 'Log each occurrence separately.'
              : s.closed
                ? s.date
                  ? 'Completed · Originally due ' + label(s.date)
                  : 'Completed'
                : s.date
                  ? label(s.date) + ' · ' + s.repeat + ' · ' + reminder(s.lead)
                  : 'Add a date to start reminders.'}
          </small>
          {!enabled && (
            <small>
              Follow-up starts once the record is complete and any pending review is resolved.
            </small>
          )}
          {s.snooze && s.snooze > day() && <small>Snoozed until {label(s.snooze)}</small>}
          {enabled && !readOnly && !s.closed && (event || isDate(s.date)) && (
            <ScheduleAction key={row.id} row={row} save={save} />
          )}
        </>
      )}
      {!!history.length && (
        <details>
          <summary>Follow-up history ({history.length})</summary>
          {history.map((h, i) => (
            <div className="sc-history" key={i}>
              <b>{label(h.date)}</b>
              <small>
                {h.label}
                {h.due ? ' · Due ' + label(h.due) : ''}
                {h.by ? ' · Logged by ' + h.by : ''}
              </small>
              {h.note && <p>{h.note}</p>}
            </div>
          ))}
        </details>
      )}
    </section>
  )
}

type Props = {
  workspace: Workspace
  rows: Entry[]
  open: (e: Entry) => void
  pay: (s: Subscription) => void
  save: Save
  readOnly: boolean
  canAct?: (e: Entry) => boolean
}
function eventText(x: DueItem) {
  const row = x.entry
  if (x.event) return x.detail
  if (row.kind === 'record') {
    if (!isExpense(row)) return x.detail
    const plan = expensePlan(row)
    return chargeLabel(x.projected ? { ...plan, payments: [] } : plan)
  }
  return chargeLabel(x.projected ? { ...row, payments: [] } : row)
}
function Monday(date: string) {
  return plusDays(date, -((asDate(date).getDay() + 6) % 7))
}
const modes = ['Month', 'Week', 'Agenda', 'History'] as const

export function Calendar({ workspace, rows, open, pay, save, readOnly, canAct }: Props) {
  const today = day()
  const [focus, move] = useKept(workspace, 'focus', today)
  const [selected, select] = useKept(workspace, 'selected', '')
  const [mode, view] = useKept<(typeof modes)[number]>(workspace, 'mode', 'Month')
  const [forecast, project] = useKept(workspace, 'forecast', true)
  const [type, restrict] = useKept(workspace, 'type', 'All items')
  const [late, overdue] = useKept(workspace, 'late', false)
  const [person, assign] = useKept(workspace, 'person', '')
  const owners = Array.from(new Set(rows.flatMap((x) => (x.assignee ? [x.assignee] : [])))).sort()
  const owner = owners.includes(person) ? person : ''
  const gridNode = useRef<HTMLDivElement>(null)
  const focusChange = useRef(false)
  useEffect(() => {
    if (focusChange.current) {
      gridNode.current?.querySelector<HTMLButtonElement>('[tabindex="0"]')?.focus()
      focusChange.current = false
    }
  }, [focus])
  function dateKeys(e: KeyboardEvent<HTMLButtonElement>, date: string) {
    const steps: Record<string, number> = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: 7,
      ArrowUp: -7,
    }
    if (!Object.hasOwn(steps, e.key) || e.altKey || e.metaKey || e.ctrlKey) return
    e.preventDefault()
    const dest = plusDays(date, steps[e.key])
    if (!isDate(dest)) return
    focusChange.current = true
    if (selected) select(dest)
    move(dest)
  }
  const allowed = rows.filter(
    (x) =>
      (!owner || x.assignee === owner) &&
      (type === 'All items' ||
        (type === 'Expenses'
          ? x.kind === 'record' && isExpense(x)
          : x.kind === (type === 'Records' ? 'record' : 'subscription'))),
  )
  const due = dueItems(allowed)
  const past = due.filter((x) => x.date < today)
  const week = mode === 'Week',
    history = mode === 'History',
    grid = mode === 'Month' || week
  const first = week ? Monday(focus) : focus.slice(0, 7) + '-01'
  const last = week ? plusDays(first, 6) : monthShift(first, 0, 31)
  const start = Monday(first)
  const projected = occurrencesInRange(due, first, last, forecast)
  const visible = late ? past : selected ? projected.filter((x) => x.date === selected) : projected
  const lines: { entry: Entry; date: string; description: string; note?: string }[] = []
  const totals = new Map<string, number>()
  let excluded = 0
  if (history) {
    for (const e of allowed) {
      const journal = e.kind === 'subscription' ? e : e.kind === 'record' ? e.expenseLedger : undefined
      if (journal)
        for (const p of journal.payments) {
          if (p.date < first || p.date > last) continue
          const currency = p.currency ?? journal.currency,
            amount = paymentTotal(journal, p)
          totals.set(currency, (totals.get(currency) ?? 0) + amount)
          lines.push({
            entry: e,
            date: p.date,
            description: (p.action ?? 'Payment') + ' · ' + money(amount, currency),
            note: p.note,
          })
        }
      if (e.kind === 'record')
        for (const h of e.occurrences ?? []) {
          if (h.date < first || h.date > last) continue
          lines.push({
            entry: e,
            date: h.date,
            description: h.due ? 'Completed · ' + h.label : 'Event',
            note: h.note,
          })
        }
    }
    lines.sort((a, b) => b.date.localeCompare(a.date))
  } else
    for (const x of visible) {
      if (x.event) continue
      const e =
        x.entry.kind === 'subscription' ? x.entry : isExpense(x.entry) ? expensePlan(x.entry) : undefined
      if (!e) continue
      const currentPartial = !x.projected && hasPartial(e)
      if (!currentPartial && ['Range', 'Unknown'].includes(e.basis ?? '')) {
        excluded++
        continue
      }
      totals.set(e.currency, (totals.get(e.currency) ?? 0) + (x.projected ? e.cost : balance(e)))
    }
  function go(date: string) {
    if (isDate(date)) {
      move(date)
      select('')
      overdue(false)
    }
  }
  const heading = week
    ? label(first).slice(0, -5) + ' – ' + label(last)
    : asDate(first).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
  const current = late
    ? 'Overdue'
    : selected
      ? label(selected)
      : history
        ? 'Recorded activity'
        : 'Scheduled items'
  const canEdit = (x: Entry) => !readOnly && (!canAct || canAct(x))
  return (
    <div className="sc-page">
      <section className="panel">
        <div className="sc-top">
          <div className="sc-flow">
            <h2>{late ? 'All overdue items' : heading}</h2>
            {!late && (
              <>
                <Icon
                  label={week ? 'Previous week' : 'Previous month'}
                  onClick={() => go(week ? plusDays(focus, -7) : monthShift(focus, -1))}
                >
                  <ChevronLeft />
                </Icon>
                <Icon
                  label={week ? 'Next week' : 'Next month'}
                  onClick={() => go(week ? plusDays(focus, 7) : monthShift(focus, 1))}
                >
                  <ChevronRight />
                </Icon>
              </>
            )}
            <button className="btn" onClick={() => go(today)}>
              Today
            </button>
          </div>
          <div className="sc-switch">
            {modes.map((m) => (
              <button
                key={m}
                aria-pressed={!late && mode === m}
                onClick={() => {
                  view(m)
                  overdue(false)
                  select('')
                }}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
        <div className="sc-filters">
          <select
            className="input"
            aria-label="Calendar item type"
            value={type}
            onChange={(e) => restrict(e.target.value)}
          >
            <option>All items</option>
            <option>Plans</option>
            <option>Records</option>
            <option>Expenses</option>
          </select>
          {!!owners.length && (
            <select
              aria-label="Assigned to"
              className="input"
              value={owner}
              onChange={(e) => assign(e.target.value)}
            >
              <option value="">Everyone</option>
              {owners.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          )}
          {!late && (
            <label className="sc-datejump">
              <span className="sr">Jump to date</span>
              <input type="date" className="input" value={focus} onChange={(e) => go(e.target.value)} />
            </label>
          )}
          {!history && !late && (
            <label>
              <input type="checkbox" checked={forecast} onChange={(e) => project(e.target.checked)} />{' '}
              Include projections
            </label>
          )}
          <button
            className={'text-btn push' + (past.length ? ' danger' : '')}
            onClick={() => {
              overdue(!late)
              view('Agenda')
              select('')
            }}
          >
            {late ? 'Show month' : past.length + ' overdue'}
          </button>
        </div>
        {grid && !late && (
          <>
            <div
              className="sc-grid"
              ref={gridNode}
              role="group"
              aria-label="Calendar dates. Use arrow keys to move and Enter to filter."
            >
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                <span key={d}>{d}</span>
              ))}
              {Array.from({ length: week ? 7 : 42 }, (_, i) => plusDays(start, i))
                .filter((date) => date <= plusDays(Monday(last), 6))
                .map((date) => {
                  const items = projected.filter((x) => x.date === date)
                  if (date < first || date > last) return <div key={date} className="sc-pad" />
                  return (
                    <button
                      key={date}
                      className={'sc-day' + (date === today ? ' sc-today' : '')}
                      tabIndex={date === focus ? 0 : -1}
                      onKeyDown={(e) => dateKeys(e, date)}
                      aria-pressed={date === selected}
                      aria-current={date === today ? 'date' : undefined}
                      aria-label={[
                        label(date),
                        items.length + ' scheduled',
                        ...items
                          .slice(0, 2)
                          .map(
                            (x) =>
                              (x.projected ? 'Projected ' : '') +
                              x.title +
                              (x.event ? ', ' + x.detail : ''),
                          ),
                      ].join(' · ')}
                      onClick={() => {
                        move(date)
                        select(date === selected ? '' : date)
                      }}
                    >
                      <b>{Number(date.slice(-2))}</b>
                      <span className="sc-chips">
                        {items.slice(0, 2).map((x) => (
                          <span
                            key={x.entry.id + (x.event ?? '')}
                            className={
                              'sc-chip ' +
                              x.entry.kind +
                              (x.projected ? ' projected' : '') +
                              (x.date < today && !x.projected ? ' late' : '')
                            }
                          >
                            {x.projected ? '~ ' : ''}
                            {x.title}
                          </span>
                        ))}
                        {items.length > 2 && <small>+{items.length - 2} more</small>}
                      </span>
                      {!!items.length && <span className="sc-count">{items.length}</span>}
                    </button>
                  )
                })}
            </div>
            <div className="sc-key">
              <span>
                <CreditCard size={15} /> Plans
              </span>
              <span>
                <ClipboardList size={15} /> Records
              </span>
              {forecast && <span>~ Projected</span>}
              <small className="push">Select a date to filter the list</small>
            </div>
          </>
        )}
      </section>
      <section className="panel sc-agenda">
        <div className="sc-top">
          <div className="sc-flow">
            {history ? <History size={19} /> : <Bell size={18} />}
            <h2 aria-live="polite">
              {current} ({history ? lines.length : visible.length})
            </h2>
            {selected && (
              <button className="text-btn" onClick={() => select('')}>
                Show all
              </button>
            )}
          </div>
          {totals.size > 0 && (
            <div className="sc-total">
              <small>{history ? 'Recorded payments' : 'Scheduled amounts'}</small>
              <strong>
                {Array.from(totals.entries(), ([code, n]) =>
                  money(n, code as Subscription['currency']),
                ).join(' · ')}
              </strong>
              {excluded > 0 && (
                <small>Excludes amounts given as a range or left unknown ({excluded}).</small>
              )}
            </div>
          )}
        </div>
        {history ? (
          lines.map(({ entry, date, description, note }, i) => (
            <div className="sc-line" key={i}>
              <button className="sc-info" onClick={() => open(entry)}>
                <time dateTime={date}>{label(date)}</time>
                <span>
                  <b>
                    {entry.name}
                    {entry.deleted ? ' · Archived' : ''}
                  </b>
                  <small>{description}</small>
                  {note && <small>{note}</small>}
                </span>
              </button>
            </div>
          ))
        ) : (
          <Growing rows={visible} list={mode + owner + (selected ?? '') + late}>
            {(x) => {
              const e = x.entry
              const s = e.kind === 'record' ? scheduleOf(e) : undefined
              return (
                <div className="sc-line" key={e.id + x.date + (x.event ?? '')}>
                  <button className="sc-info" onClick={() => open(e)}>
                    <time dateTime={x.date} className={x.date < today && !x.projected ? 'danger' : ''}>
                      {label(x.date)}
                      <small>
                        {x.projected
                          ? 'Projected'
                          : x.date === today
                            ? 'Today'
                            : x.date < today
                              ? 'Overdue'
                              : e.kind === 'record'
                                ? 'Record'
                                : 'Plan'}
                      </small>
                    </time>
                    <span>
                      <b>{e.name}</b>
                      <small>
                        {eventText(x)}
                        {e.assignee ? ' · ' + e.assignee : ''}
                      </small>
                      {s?.snooze && s.snooze > today && !x.projected && (
                        <small>Snoozed to {label(s.snooze)}</small>
                      )}
                    </span>
                  </button>
                  {!x.projected &&
                    !x.event &&
                    canEdit(e) &&
                    (e.kind === 'record' ? (
                      isExpense(e) ? (
                        <button className="btn tinted" onClick={() => open(e)}>
                          {canPayExpense(e) ? 'Review bill' : 'View'}
                        </button>
                      ) : (
                        <ScheduleAction row={e} save={save} />
                      )
                    ) : (
                      <button className="btn tinted" onClick={() => pay(e)}>
                        Record payment
                      </button>
                    ))}
                </div>
              )
            }}
          </Growing>
        )}
        {(history ? !lines.length : !visible.length) && (
          <div className="sc-empty">
            <CalendarDays size={25} />
            <h3>{history ? 'No activity recorded' : late ? 'Nothing overdue' : 'Nothing scheduled'}</h3>
            <small>
              {history
                ? 'Payments and completed follow-ups appear here.'
                : 'Add a plan or set a follow-up on a record.'}
            </small>
          </div>
        )}
      </section>
    </div>
  )
}
export default Calendar
