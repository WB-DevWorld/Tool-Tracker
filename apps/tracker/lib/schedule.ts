import {
  day,
  type Entry,
  type RecordItem,
  type Template,
  type Values,
  type Subscription,
} from './tracker.ts'

import { deadlineLabels, deadlines, type DeadlineEvent } from './deadlines.ts'
import { visibleField } from './fields.ts'
import { reviewState } from './team.ts'
export const intervals = [
  'Once',
  'Daily',
  'Weekly',
  'Monthly',
  'Month end',
  'Quarterly',
  'Yearly',
] as const
type Interval = (typeof intervals)[number]
export const leads = [0, 1, 3, 7, 14, 30] as const
export type Schedule = {
  source: string
  date: string
  repeat: Interval
  anchor?: number
  lead: number
  snooze?: string
  closed?: boolean
}
export type Occurrence = {
  id?: string
  approvedAt?: number
  date: string
  due: string
  note: string
  label: string
  by?: string
}
export type ScheduledRecord = { progress?: Schedule; schedule?: Schedule; occurrences?: Occurrence[] }
export type DueItem = {
  entry: RecordItem | Subscription
  date: string
  title: string
  detail: string
  projected?: boolean
  // A date to decide by rather than a bill: nothing to pay or record.
  event?: DeadlineEvent
}
export const asDate = (value: string) => new Date(value + 'T12:00:00')
export const isDate = (value: string) => /^\d{4}-\d\d-\d\d$/.test(value) && day(asDate(value)) === value
export function plusDays(value: string, step: number) {
  const d = asDate(value)
  d.setDate(d.getDate() + step)
  return day(d)
}

export function monthShift(value: string, step: number, anchor = asDate(value).getDate()) {
  const d = asDate(value)
  d.setDate(1)
  d.setMonth(d.getMonth() + step)
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
  d.setDate(Math.min(anchor, last))
  return day(d)
}

export function nextOccurrence(date: string, repeat: Interval, anchor?: number) {
  if (!isDate(date) || repeat === 'Once') return ''
  if (repeat === 'Daily' || repeat === 'Weekly') return plusDays(date, repeat === 'Daily' ? 1 : 7)
  return monthShift(
    date,
    repeat === 'Yearly' ? 12 : repeat === 'Quarterly' ? 3 : 1,
    repeat === 'Month end' ? 31 : anchor,
  )
}

export function dateChoice(template: Template, values: Values = {}) {
  const t = { ...template, fields: template.fields.filter((f) => visibleField(f, values)) }
  return (
    t.fields.find((f) => f.kind === 'date' && f.due)?.id ||
    t.fields.find(
      (f) =>
        f.kind === 'date' &&
        (/^(next|due|expiry|expires|renewal)$/i.test(f.id) ||
          /\b(next|due|expiration|expiry|expires|renewal|renew|deadline|follow.up)\b/i.test(f.label)),
    )?.id ||
    'off'
  )
}
export function intervalOf(values: Values, template?: Template): Interval {
  return (
    intervals.find((x) => x === values.interval) ??
    (template && template.id === template.workspace + '-recurring' ? 'Monthly' : 'Once')
  )
}
export function scheduleOf(r: RecordItem): Schedule {
  if (r.progress) return r.progress
  if (r.schedule) return r.schedule
  const source = r.values.interval === 'Per visit' ? 'event' : dateChoice(r.template, r.values)
  const value = String(r.values[source] || '')
  return { source, date: isDate(value) ? value : '', lead: 7, repeat: intervalOf(r.values, r.template) }
}
export function scheduleLabel(t: Template, source: string) {
  return source === 'event' ? 'Per event' : t.fields.find((f) => f.id === source)?.label || 'Due date'
}

export function readSchedule(
  data: FormData,
  template: Template,
  values: Values,
  prior?: RecordItem,
): ScheduledRecord {
  const old = prior && scheduleOf(prior)
  const source = String(
    data.get('scSource') ?? (values.interval === 'Per visit' ? 'event' : dateChoice(template, values)),
  )
  const lead = Number(data.get('scLead') ?? 7)
  const repeat = String(data.get('scRepeat') ?? intervalOf(values, template)) as Interval
  if (!intervals.includes(repeat) || !leads.some((n) => n === lead))
    throw Error('Choose a valid reminder and frequency.')
  const field = template.fields.find(
    (f) => f.id === source && f.kind === 'date' && visibleField(f, values),
  )
  if (!field && !['off', 'manual', 'event'].includes(source))
    throw Error('Choose a date field from this template.')
  const rawDate = field
    ? String(values[source] || '')
    : source === 'manual'
      ? String(data.get('scDate') || '')
      : ''
  if ((source === 'manual' || rawDate) && !isDate(rawDate))
    throw Error('Choose a valid date for the schedule.')
  const date = rawDate && repeat === 'Month end' ? monthShift(rawDate, 0, 31) : rawDate
  const unchanged = old?.source === source && old?.date === date && old.repeat === repeat

  const schedule: Schedule = {
    source,
    date,
    repeat,
    lead,
    anchor: unchanged && old.anchor ? old.anchor : date ? asDate(date).getDate() : undefined,
    closed: unchanged && old.closed && data.get('scReopen') !== 'on',
    snooze: unchanged ? old.snooze : undefined,
  }
  return { schedule, occurrences: prior?.occurrences }
}
export function activeRecord(r: RecordItem) {
  return !r.deleted && r.status === 'Complete' && !['Submitted', 'Returned'].includes(reviewState(r))
}
export function dueItems(rows: Entry[], today = day()): DueItem[] {
  const due: DueItem[] = []
  for (const row of rows) {
    if (row.deleted) continue
    if (row.kind === 'subscription' && row.status === 'Active' && isDate(row.renewal)) {
      due.push({ entry: row, title: row.name, date: row.renewal, detail: row.plan || 'Renewal' })
      for (const { event, date } of deadlines(row, today))
        due.push({ entry: row, title: row.name, date, detail: deadlineLabels[event], event })
    } else if (row.kind === 'record' && activeRecord(row)) {
      const s = scheduleOf(row)
      if (['off', 'event'].includes(s.source) || s.closed || !isDate(s.date)) continue
      due.push({
        entry: row,
        title: row.name,
        date: s.date,
        detail: scheduleLabel(row.template, s.source),
      })
    }
  }
  return due.sort(compare)
}
function compare(a: DueItem, b: DueItem) {
  return a.date.localeCompare(b.date) || a.title.localeCompare(b.title)
}
export function reminderItems(rows: Entry[], today = day()) {
  return dueItems(rows, today).filter(({ entry, date }) => {
    const s = entry.kind === 'record' ? scheduleOf(entry) : undefined
    return (!s?.snooze || s.snooze <= today) && date <= plusDays(today, s?.lead ?? 7)
  })
}

export function snoozeRecord(row: RecordItem, until: string, today = day()): RecordItem {
  const s = scheduleOf(row)
  if (!activeRecord(row) || !isDate(s.date) || s.closed || !isDate(until) || until <= today)
    throw Error('Pick a future reminder date.')
  return { ...row, ...putSchedule(row, { ...s, snooze: until }), modified: Date.now() }
}

// Operational progress stays alongside the signed snapshot. Never change its approved fields.
export function putSchedule(row: RecordItem, schedule: Schedule) {
  if (reviewState(row) === 'Approved') return { progress: schedule }
  return { schedule, progress: undefined }
}
export function completeOccurrence(row: RecordItem, note: string, completed = day()): RecordItem {
  const s = scheduleOf(row)
  if (!activeRecord(row) || s.closed || s.source === 'off' || (s.source !== 'event' && !isDate(s.date)))
    throw Error('No scheduled action to complete.')
  if (!isDate(completed) || completed > day())
    throw Error('Choose a valid completion date through today.')
  const next = nextOccurrence(s.date, s.repeat, s.anchor)
  if (next && !isDate(next)) throw Error('The next due date would exceed the calendar range.')
  const values = next && s.source !== 'manual' ? { ...row.values, [s.source]: next } : row.values
  const record: Occurrence = {
    due: s.date,
    date: completed,
    note: note.trim(),
    label: scheduleLabel(row.template, s.source),
    by: row.assignee,
  }
  return {
    ...row,
    modified: Date.now(),
    values: reviewState(row) === 'Approved' ? row.values : values,
    ...putSchedule(row, {
      ...s,
      anchor: s.anchor || (s.date ? asDate(s.date).getDate() : undefined),
      date: next || s.date,
      snooze: undefined,
      closed: !next && s.source !== 'event',
    }),
    occurrences: [record, ...(row.occurrences ?? [])],
  }
}

// Only current obligations can be completed or paid. Future instances are projections.
export function occurrencesInRange(due: DueItem[], from: string, to: string, forecast: boolean) {
  const out: DueItem[] = []
  for (const item of due) {
    const { entry, date } = item
    if (date >= from && date <= to) out.push(item)
    if (!forecast || item.event || date >= to) continue
    const freq = entry.kind === 'subscription' ? entry.cycle : scheduleOf(entry).repeat
    if (freq === 'Once') continue
    const anchor =
      (entry.kind === 'subscription' ? entry.anchorDay : scheduleOf(entry).anchor) ||
      asDate(date).getDate()
    let cursor = date
    // Jump near the target window for old outstanding obligations.
    if (date < from) {
      const f = asDate(from),
        d = asDate(date)
      if (freq === 'Weekly' || freq === 'Daily') {
        const interval = freq === 'Weekly' ? 7 : 1
        const distance = Math.round((f.getTime() - d.getTime()) / 86400000)
        cursor = plusDays(date, Math.max(0, Math.ceil(distance / interval) - 1) * interval)
      } else {
        const interval = freq === 'Quarterly' ? 3 : freq === 'Yearly' ? 12 : 1
        const diff = (f.getFullYear() - d.getFullYear()) * 12 + f.getMonth() - d.getMonth()
        cursor = monthShift(
          date,
          Math.max(0, Math.floor(diff / interval) - 1) * interval,
          freq === 'Month end' ? 31 : anchor,
        )
      }
    }
    for (
      let next = nextOccurrence(cursor, freq, anchor);
      next && next <= to;
      next = nextOccurrence(next, freq, anchor)
    ) {
      if (next >= from) out.push({ ...item, date: next, projected: true })
    }
  }
  return out.sort(compare)
}
