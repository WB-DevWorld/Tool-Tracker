// The template carries a declarative formula, never executable expressions.
import type { Entry, Field, Money, RecordItem, Scalar, Template, Values } from './tracker.ts'
import type { Item } from './types.ts'

export type Formula = {
  mode: 'multiply' | 'percent' | 'sum' | 'sumProduct'
  left: string
  right?: string
  group?: string
}

export type FieldExtras = {
  unit?: Money
  formula?: Formula
  due?: boolean
  showWhen?: { source: string; equals: string }
}

export function visibleField(field: Field, values: Values) {
  const rule = field.showWhen
  if (!rule) return true
  return String(values[rule.source] ?? 'false') === rule.equals
}

export const numeric = (field: Field) => ['number', 'money', 'percent'].includes(field.kind)

// Re-check the value at display time. Imported and historical records may
// come from a different template version and bypass today's editor rules.
export function contactHref(kind: Field['kind'], value: string) {
  if (kind === 'url') {
    if (!/^https?:\/\/[^/]/i.test(value) || /[\s\\\x00-\x1f\x7f]/.test(value)) return
    try {
      const url = new URL(value)
      if (!url.hostname || url.username || url.password) return
      return url.href
    } catch {
      return
    }
  }
  if (kind === 'email') {
    if (value.length > 254) return
    const parts = value.split('@')
    if (parts.length !== 2) return
    const [user, host] = parts
    if (
      !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}$/i.test(user) ||
      user.startsWith('.') ||
      user.endsWith('.') ||
      user.includes('..')
    )
      return
    if (!host.split('.').every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))) return
    return 'mailto:' + encodeURIComponent(user) + '@' + host
  }
  if (kind === 'tel') {
    if (value.length > 48) return
    const parts = /^([+]?[\d() .-]+?)(?: *(?:ext\.?|x) *(\d{1,8}))?$/i.exec(value.trim())
    if (!parts) return
    const number = parts[1].replace(/[() .-]/g, '')
    if (!/^\+?\d{3,15}$/.test(number)) return
    return 'tel:' + number + (parts[2] ? ';ext=' + parts[2] : '')
  }
}

export function formatError(field: Field, value: string) {
  if (field.kind === 'time' && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value))
    return 'Enter a time in hours and minutes for ' + field.label + '.'
  if (field.kind === 'email' && !contactHref('email', value))
    return 'Enter a valid email address for ' + field.label + '.'
  if (field.kind === 'tel' && !contactHref('tel', value))
    return 'Enter a phone number with 3 to 15 digits for ' + field.label + '.'
  if (field.kind === 'url' && !contactHref('url', value))
    return 'Enter an http or https web address without sign-in details for ' + field.label + '.'
  return ''
}

export function formulaError(fields: Field[], field: Field) {
  const f = field.formula
  if (!f) return 'Choose a calculation for ' + field.label + '.'
  const group = f.mode === 'sum' || f.mode === 'sumProduct'
  const inputs = group ? fields.find((a) => a.kind === 'group' && a.id === f.group)?.children : fields
  const source = (key?: string) => inputs?.find((a) => a.id === key && numeric(a))
  const a = source(f.left)
  const b = source(f.right)
  if (!a || (f.mode !== 'sum' && !b)) return 'Choose the source fields for ' + field.label + '.'
  if (b && a.kind === 'money' && b.kind === 'money' && (a.unit ?? 'GHS') !== (b.unit ?? 'GHS'))
    return 'Choose amounts in the same currency for ' + field.label + '.'
  if (field.unit && [a, b].some((x) => x?.kind === 'money' && (x.unit ?? 'GHS') !== field.unit))
    return 'Match the currency of the source in ' + field.label + '.'
  return ''
}

const parsed = (v: Values[string]) =>
  typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : undefined

// Empty inputs (including incomplete rows) give no result. A known zero remains zero.
export function calculate(f: Formula, values: Values): string {
  function pair(data: Values) {
    const a = parsed(data[f.left])
    const b = f.right ? parsed(data[f.right]) : undefined
    if (a === undefined) return undefined
    if (f.mode === 'sum') return a
    if (b === undefined) return undefined
    return f.mode === 'percent' ? (a * b) / 100 : a * b
  }
  let total = 0
  if (f.mode === 'sum' || f.mode === 'sumProduct') {
    const lines = f.group && values[f.group]
    if (!Array.isArray(lines) || !lines.length) return ''
    for (const line of lines) {
      const result = pair(line)
      if (result === undefined) return ''
      total += result
    }
  } else {
    const result = pair(values)
    if (result === undefined) return ''
    total = result
  }
  if (!Number.isFinite(total) || Math.abs(total) > Number.MAX_SAFE_INTEGER / 100) return ''
  return ((Math.sign(total) * Math.round((Math.abs(total) + Number.EPSILON) * 100)) / 100).toFixed(2)
}

export function computedValues(template: Template, input: Values): Values {
  const values = { ...input }
  for (const field of template.fields) {
    if (field.kind === 'calculation' || !visibleField(field, input)) delete values[field.id]
  }
  for (const f of template.fields) {
    if (
      f.kind === 'calculation' &&
      f.formula &&
      visibleField(f, values) &&
      !formulaError(template.fields, f)
    ) {
      const result = calculate(f.formula, values)
      if (result) values[f.id] = result
    }
  }
  return values
}

export function referenceIds(row: RecordItem, kind: 'link' | 'file'): string[] {
  const found = new Set<string>()
  function collect(fields: Field[], data: Values) {
    for (const field of fields) {
      if (!visibleField(field, data)) continue
      const value = data[field.id]
      if (field.kind === kind && typeof value === 'string' && value) found.add(value)
      if (field.kind === 'group' && Array.isArray(value)) {
        for (const line of value) collect(field.children ?? [], line)
      }
    }
  }
  collect(row.template.fields, row.values)
  return [...found]
}

export function fieldText(field: Field, value?: Scalar, entries?: Entry[], files?: Item[]) {
  if (field.kind === 'checkbox') return value === true ? 'Yes' : 'No'
  if (typeof value !== 'string' || !value.trim()) return '—'
  if (field.kind === 'link')
    return (
      entries?.find((e) => e.id === value && !e.deleted)?.name ??
      (entries ? 'Unavailable item' : 'Linked item')
    )
  if (field.kind === 'file')
    return (
      files?.find((e) => e.id === value && !e.deleted && !e.tint)?.name ??
      (files ? 'Unavailable file' : 'Attached file')
    )
  if (field.kind === 'percent') return value + '%'
  if (field.kind === 'money' || field.kind === 'calculation') {
    const prefix = field.unit || (field.kind === 'money' ? 'GHS' : '')
    return (
      (prefix ? prefix + ' ' : '') +
      Number(value).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    )
  }
  if (field.kind === 'date') {
    const date = new Date(value + 'T12:00:00')
    if (!isNaN(date.valueOf())) return date.toLocaleDateString('en-GB', { dateStyle: 'medium' })
  }
  return value
}

export function featuredFields(
  row: RecordItem,
  entries?: Entry[],
  files?: Item[],
): { label: string; value: string }[] {
  const values = computedValues(row.template, row.values)
  const fields = row.template.fields.filter((f) => visibleField(f, values))
  const selected = row.template.featured ?? fields.slice(0, 2).map((f) => f.id)
  return selected.flatMap((id) => {
    const f = fields.find((f) => f.id === id)
    if (!f) return []
    const v = values[f.id]
    if (
      f.id === 'amount' &&
      f.kind === 'number' &&
      fields.some((x) => x.id === 'basis' && x.kind === 'choice')
    ) {
      if (values.basis === 'Percentage') return []
      const prefix = typeof values.currency === 'string' ? values.currency + ' ' : ''
      const label =
        values.basis === 'Estimate'
          ? 'Estimate'
          : values.basis === 'Variable'
            ? 'Typical amount'
            : f.label
      if (values.basis === 'Variable' && (typeof v !== 'string' || !v.trim()))
        return [{ label: f.label, value: 'Variable' }]
      if (values.basis === 'Unknown') return [{ label, value: 'Unknown' }]
      if (typeof v === 'string' && v.trim())
        return [
          {
            label,
            value: prefix + v + (values.basis === 'Range' ? '–' + (values.upper || '…') : ''),
          },
        ]
    }
    if (
      f.id === 'calculated' &&
      f.kind === 'calculation' &&
      values.basis === 'Percentage' &&
      typeof values.currency === 'string' &&
      !Array.isArray(v) &&
      !f.unit
    ) {
      return [{ label: f.label, value: v ? values.currency + ' ' + fieldText(f, v) : '—' }]
    }
    return [
      {
        label: f.label,
        value: Array.isArray(v)
          ? v.length + (v.length === 1 ? ' row' : ' rows')
          : fieldText(
              f,
              v,
              entries?.filter((e) => e.workspace === row.workspace),
              files?.filter((e) => e.workspace === row.workspace),
            ),
      },
    ]
  })
}
