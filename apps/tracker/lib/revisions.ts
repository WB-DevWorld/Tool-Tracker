import type { Entry, Field, RecordItem, Values } from './tracker.ts'
import type { Item } from './types.ts'
import type { ReviewEvent, ReviewState } from './team.ts'
import { computedValues, fieldText, visibleField } from './fields.ts'

export type SubmissionSnapshot = Omit<RecordItem, 'reviews' | 'expenseLedger' | 'progress'>

// Persist one point-in-time copy, including the exact form and file references.
// Never copy prior submission history into the next version.
export function captureSubmission(row: RecordItem): SubmissionSnapshot {
  const { reviews: _history, expenseLedger: _ledger, progress: _operationalProgress, ...snapshot } = row
  return structuredClone(snapshot)
}

export type Revision = {
  title: string
  snapshot: SubmissionSnapshot
  submission?: ReviewEvent
  decisions: ReviewEvent[]
}

// A step in the review history, in words. A record is open again only after
// someone took it back.
export const stepName = (state: ReviewState) => (state === 'Open' ? 'Taken back' : state)

// A branch transfer must not reveal an earlier branch’s notes or evidence.
// Keep pre-v0.3 review events readable without inventing snapshots.
export function reviewTimeline(row: RecordItem, branch?: string) {
  const versions: Revision[] = []
  const visible: ReviewEvent[] = []
  let active: Revision | undefined
  let count = 0
  let accessible = true
  for (const event of row.reviews ?? []) {
    if (event.state === 'Submitted') {
      active = undefined
      const s = event.snapshot
      accessible =
        (!s || (s.workspace === row.workspace && s.id === row.id && s.kind === 'record')) &&
        (!branch || ((!s?.branch || s.branch === branch) && (!event.branch || event.branch === branch)))
      if (accessible) count++
      if (accessible && s) {
        active = { title: 'Version ' + count, snapshot: s, submission: event, decisions: [] }
        versions.push(active)
      }
    }
    if (!accessible || (branch && event.branch && event.branch !== branch)) continue
    visible.push(event)
    if (active && event.state !== 'Submitted') active.decisions.push(event)
  }
  if (
    active &&
    accessible &&
    ['Returned', 'Open'].includes(visible.at(-1)?.state ?? '') &&
    visible.at(-1) === row.reviews?.at(-1)
  ) {
    versions.push({ title: 'Current edit', snapshot: captureSubmission(row), decisions: [] })
  }
  return { versions, visible }
}

export type RevisionCell = {
  label: string
  value: string
  signature: string
  evidence?: { file: Item; version: string }
}
export type RevisionLine = {
  key: string
  left?: RevisionCell
  right?: RevisionCell
  change: 'Added' | 'Removed' | 'Changed' | ''
}

function revisionCells(snapshot: SubmissionSnapshot, entries: Entry[], files: Item[]) {
  const map = new Map<string, RevisionCell>()
  const set = (
    key: string,
    label: string,
    value: string,
    raw: unknown = value,
    evidence?: RevisionCell['evidence'],
  ) => {
    map.set(key, { label, value: value || '—', signature: JSON.stringify([label, raw]), evidence })
  }
  const related = (id: string) =>
    entries.find((e) => !e.deleted && e.workspace === snapshot.workspace && e.id === id)?.name ??
    'Unavailable item'
  const attachment = (key: string, label: string, id: string) => {
    if (!id) return set(key, label, '—')
    const pin = snapshot.pins?.[id]
    const file = files.find(
      (f) => !f.deleted && !f.tint && f.workspace === snapshot.workspace && f.id === id,
    )
    const index = file?.versions.findIndex((v) => v.id === pin) ?? -1
    if (!file || index < 0 || !pin) return set(key, label, 'Original version unavailable', [id, pin])
    set(key, label, file.name + ' · v' + (file.versions.length - index), [id, pin], {
      file,
      version: pin,
    })
  }
  set('name', 'Record', snapshot.name)
  set('status', 'Status', snapshot.status)
  set('form', 'Form', snapshot.template.name + ' · v' + snapshot.template.version, [
    snapshot.template.id,
    snapshot.template.name,
    snapshot.template.version,
  ])
  set('branch', 'Branch', snapshot.branch || 'All branches')
  set('assignee', 'Assigned to', snapshot.assignee || 'Unassigned')
  set('category', 'Category', snapshot.category)
  set('department', 'Department', snapshot.departments?.join(', ') || snapshot.department)
  if (snapshot.relatedId) set('related', 'Related item', related(snapshot.relatedId), snapshot.relatedId)
  function walk(fields: Field[], values: Values, path: string, prefix: string) {
    for (const f of fields) {
      if (!visibleField(f, values)) continue
      const data = values[f.id],
        key = path + JSON.stringify(f.id),
        label = prefix + f.label
      if (f.kind === 'group') {
        const lines = Array.isArray(data) ? data : []
        set(key, label, lines.length + ' ' + (lines.length === 1 ? 'row' : 'rows'))
        lines.forEach((line, i) =>
          walk(f.children ?? [], line, key + '/' + i + '/', label + ' · ' + (i + 1) + ' · '),
        )
      } else if (f.kind === 'file') attachment(key, label, typeof data === 'string' ? data : '')
      else if (f.kind === 'link')
        set(key, label, typeof data === 'string' && data ? related(data) : '—', data)
      else if (!Array.isArray(data))
        set(key, label, fieldText(f, data), [f.kind, f.unit, f.formula, data])
    }
  }
  const values = computedValues(snapshot.template, snapshot.values)
  // Keep stored calculated results when present, even if a formula changes later.
  for (const field of snapshot.template.fields) {
    if (field.kind === 'calculation' && snapshot.values[field.id] !== undefined)
      values[field.id] = snapshot.values[field.id]
  }
  walk(snapshot.template.fields, values, 'field/', '')
  set('description', 'Notes', snapshot.description)
  const s = snapshot.schedule
  if (s && s.source !== 'off') {
    set(
      'schedule',
      'Follow-up',
      s.source === 'event'
        ? 'Per event'
        : [
            s.date || 'No date',
            snapshot.template.fields.find((f) => f.id === s.source)?.label || 'Separate due date',
            s.repeat,
            s.closed
              ? 'Closed'
              : s.lead
                ? s.lead + (s.lead === 1 ? ' day before' : ' days before')
                : 'On the day',
            ...(s.snooze ? ['Snoozed until ' + s.snooze] : []),
          ].join(' · '),
      s,
    )
  }
  snapshot.occurrences?.forEach((item, i) =>
    set(
      'occurrence/' + i,
      'Event ' + (i + 1),
      [item.date, item.label, item.by, item.note].filter(Boolean).join(' · '),
      item,
    ),
  )
  snapshot.attachments.forEach((id, i) => attachment('attachment/' + i, 'Attachment ' + (i + 1), id))
  return map
}

export function revisionLines(
  before: SubmissionSnapshot | undefined,
  after: SubmissionSnapshot,
  entries: Entry[] = [],
  files: Item[] = [],
): RevisionLine[] {
  const first = before ? revisionCells(before, entries, files) : new Map<string, RevisionCell>()
  const second = revisionCells(after, entries, files)
  return Array.from(new Set([...second.keys(), ...first.keys()]), (key) => {
    const left = first.get(key),
      right = second.get(key)
    const change = !before
      ? ''
      : !left
        ? 'Added'
        : !right
          ? 'Removed'
          : left.signature !== right.signature
            ? 'Changed'
            : ''
    return { key, left, right, change }
  })
}
