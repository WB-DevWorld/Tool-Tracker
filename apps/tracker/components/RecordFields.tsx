'use client'

import { enabled } from '../lib/features.ts'
import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Check, ListPlus, PencilLine, Plus, Trash2 } from 'lucide-react'
import { id, type Workspace, type Item } from '../lib/types.ts'
import {
  currencies,
  type Entry,
  type Money,
  type Field,
  type RecordItem,
  type Scalar,
  type Template,
  type Values,
} from '../lib/tracker.ts'
import {
  computedValues,
  contactHref,
  formatError,
  visibleField,
  formulaError,
  numeric,
  fieldText,
  type Formula,
} from '../lib/fields.ts'
import './recordFields.css'

type Line = Record<string, Scalar>
type Props = {
  allowPublish?: boolean
  previewOnly?: boolean
  // Which fields to show, by id. The form can ask a few first.
  shows?: (field: string) => boolean
  entries?: Entry[]
  files?: Item[]
  templates: Template[]
  template?: Template
  values: Values
  onChange: (template: Template, values: Values) => void
  workspace: Workspace
}

const kinds = {
  text: 'Text',
  textarea: 'Long text',
  email: 'Email address',
  tel: 'Telephone',
  url: 'Web address',
  time: 'Time',
  number: 'Number',
  date: 'Date',
  checkbox: 'Checkbox',
  choice: 'Dropdown',
  money: 'Money',
  percent: 'Percentage',
  link: 'Related item',
  file: 'DonLoft file',
  calculation: 'Calculation',
  group: 'Repeating group',
}

export function starterTemplates(workspace: Workspace): Template[] {
  const cards: Record<string, string[]> = {
    service: ['asset', 'next', 'total'],
    expense: ['vendor', 'due', 'amount', 'calculated'],
    log: ['date', 'subject'],
    domain: ['domain', 'expiry', 'registrar'],
    licence: ['holder', 'expiry'],
    asset: ['asset', 'location', 'next'],
    recurring: ['basis', 'due', 'amount', 'calculated'],
  }
  function create(key: string, name: string, fields: Field[]): Template {
    return { id: workspace + '-' + key, name, workspace, fields, version: 1, featured: cards[key] }
  }
  function expenseFields(): Field[] {
    return [
      { id: 'date', label: 'Expense date', kind: 'date', required: true },
      { id: 'vendor', label: 'Vendor', kind: 'text' },
      {
        id: 'currency',
        label: 'Currency',
        kind: 'choice',
        options: [...currencies],
        required: true,
      },
      {
        id: 'basis',
        label: 'Amount type',
        kind: 'choice',
        options: ['Exact', 'Estimate', 'Variable', 'Range', 'Unknown', 'Percentage'],
        required: true,
      },
      { id: 'amount', label: 'Amount', kind: 'number' },
      { id: 'upper', label: 'Upper amount', kind: 'number' },
      {
        id: 'base',
        label: 'Base amount',
        kind: 'number',
        required: true,
        showWhen: { source: 'basis', equals: 'Percentage' },
      },
      {
        id: 'rate',
        label: 'Percentage',
        kind: 'percent',
        required: true,
        showWhen: { source: 'basis', equals: 'Percentage' },
      },
      {
        id: 'calculated',
        label: 'Calculated amount',
        kind: 'calculation',
        formula: { mode: 'percent', left: 'base', right: 'rate' },
        showWhen: { source: 'basis', equals: 'Percentage' },
      },
      { id: 'due', label: 'Due date', kind: 'date', due: true },
    ]
  }
  return [
    create('service', 'Equipment service', [
      { id: 'asset', label: 'Equipment ID', kind: 'text', required: true },
      { id: 'date', label: 'Service date', kind: 'date', required: true },
      { id: 'equipment', label: 'Linked equipment', kind: 'link' },
      { id: 'technician', label: 'Technician', kind: 'text' },
      { id: 'next', label: 'Next service', kind: 'date', due: true },
      {
        id: 'parts',
        label: 'Parts used',
        kind: 'group',
        children: [
          { id: 'part', label: 'Part', kind: 'text', required: true },
          { id: 'qty', label: 'Quantity', kind: 'number', required: true },
          { id: 'cost', label: 'Unit cost (GHS)', kind: 'number' },
        ],
      },
      {
        id: 'total',
        label: 'Parts total',
        kind: 'calculation',
        unit: 'GHS',
        formula: { mode: 'sumProduct', group: 'parts', left: 'qty', right: 'cost' },
      },
      { id: 'tested', label: 'Equipment tested', kind: 'checkbox' },
    ]),
    create('expense', 'Expense', expenseFields()),
    create('log', 'General log', [
      { id: 'date', label: 'Date', kind: 'date', required: true },
      { id: 'subject', label: 'Subject', kind: 'text' },
      { id: 'notes', label: 'Notes', kind: 'textarea', required: true },
      { id: 'followUp', label: 'Follow-up needed', kind: 'checkbox' },
      {
        id: 'due',
        label: 'Follow-up due',
        kind: 'date',
        due: true,
        showWhen: { source: 'followUp', equals: 'true' },
      },
    ]),
    create('domain', 'Domain renewal', [
      { id: 'domain', label: 'Domain name', kind: 'text', required: true },
      { id: 'registrar', label: 'Registrar', kind: 'text' },
      { id: 'expiry', label: 'Expiry date', kind: 'date', required: true, due: true },
      { id: 'cost', label: 'Renewal fee', kind: 'money', unit: 'GHS' },
      { id: 'auto', label: 'Automatic renewal', kind: 'checkbox' },
      { id: 'plan', label: 'Related subscription', kind: 'link' },
    ]),
    create('licence', 'Licence or certificate', [
      { id: 'holder', label: 'Issued to', kind: 'text', required: true },
      { id: 'issuer', label: 'Issued by', kind: 'text' },
      { id: 'issued', label: 'Date issued', kind: 'date' },
      { id: 'expiry', label: 'Expiry date', kind: 'date', due: true, required: true },
      { id: 'document', label: 'Supporting document', kind: 'file' },
      { id: 'item', label: 'Related tool or asset', kind: 'link' },
    ]),
    create('asset', 'Generator or asset', [
      { id: 'asset', label: 'Equipment ID', kind: 'text', required: true },
      { id: 'location', label: 'Location', kind: 'text' },
      { id: 'serial', label: 'Serial number', kind: 'text' },
      { id: 'purchase', label: 'Purchase price', kind: 'money', unit: 'GHS' },
      { id: 'date', label: 'Purchased on', kind: 'date' },
      { id: 'next', label: 'Next service', kind: 'date', due: true },
      { id: 'manual', label: 'Manual or warranty', kind: 'file' },
    ]),
    create('recurring', 'Recurring expense', [
      ...expenseFields(),
      { id: 'agreement', label: 'Related agreement', kind: 'link' },
    ]),
  ]
}

function schemaError(fields: Field[], nested = false): string {
  if (!fields.length) return nested ? 'Add a column to the group.' : 'Add at least one field.'
  const labels = new Set<string>()
  for (const field of fields) {
    if (!Object.hasOwn(kinds, field.kind)) return 'Choose a supported type for ' + field.label + '.'
    const label = field.label.trim().toLowerCase()
    if (!label) return nested ? 'Give each column a name.' : 'Give each field a name.'
    if (labels.has(label)) return 'Use a different name for each ' + (nested ? 'column.' : 'field.')
    labels.add(label)
    if (field.kind === 'calculation') {
      if (nested) return 'Place calculations outside repeating groups.'
      const error = formulaError(fields, field)
      if (error) return error
    }
    if (field.showWhen) {
      const condition = field.showWhen
      const parent = fields.find((x) => x.id === condition.source && x.id !== field.id && !x.showWhen)
      if (
        !parent ||
        !(parent.kind === 'checkbox'
          ? ['true', 'false'].includes(condition.equals)
          : parent.kind === 'choice' && parent.options?.includes(condition.equals))
      )
        return 'Choose a valid visibility condition for ' + field.label + '.'
    }
    if (field.kind === 'group') {
      if (nested) return 'A repeating group cannot contain another group.'
      const error = schemaError(field.children ?? [], true)
      if (error) return field.label + ' · ' + error
    }
    if (field.kind === 'choice') {
      const options = (field.options ?? []).map((option) => option.trim().toLowerCase())
      if (!options.length || options.includes('') || new Set(options).size !== options.length)
        return 'Give ' + field.label + ' a list of distinct, nonempty choices.'
    }
  }
  return ''
}

// Only apply expense conditions while the starter's amount controls still exist.
function expenseRules(t: Template) {
  return (
    t.fields.some((f) => f.id === 'basis' && f.kind === 'choice' && f.options?.includes('Range')) &&
    t.fields.some((f) => f.id === 'amount' && f.kind === 'number') &&
    t.fields.some((f) => f.id === 'upper' && f.kind === 'number')
  )
}
function activeFields(t: Template, values: Values) {
  const visible = t.fields.filter((f) => visibleField(f, values))
  if (!expenseRules(t)) return visible
  return visible.flatMap((field) => {
    if (field.id === 'upper' && field.kind === 'number')
      return values.basis === 'Range' ? [{ ...field, required: true }] : []
    if (field.id === 'amount' && field.kind === 'number') {
      if (values.basis === 'Unknown' || values.basis === 'Percentage') return []
      return [
        {
          ...field,
          required: values.basis !== 'Variable' || !!field.required,
          label:
            field.label !== 'Amount'
              ? field.label
              : values.basis === 'Variable'
                ? field.required
                  ? 'Typical amount'
                  : 'Typical amount (optional)'
                : values.basis === 'Range'
                  ? 'Lower amount'
                  : field.label,
        },
      ]
    }
    return [field]
  })
}

function rows(value: Values[string]): Line[] {
  return Array.isArray(value) ? value : []
}
function blank(value: Scalar | undefined) {
  return value === undefined || (typeof value === 'string' && !value.trim())
}

function checkFields(fields: Field[], values: Values, complete: boolean): string {
  for (const field of fields) {
    const value = values[field.id]
    if (field.kind === 'group') {
      if (value !== undefined && !Array.isArray(value)) return 'Check the rows in ' + field.label + '.'
      const lines = rows(value)
      if (complete && field.required && !lines.length) return 'Add a row to ' + field.label + '.'
      for (const [i, line] of lines.entries()) {
        const error = checkFields(field.children ?? [], line, complete)
        if (error) return field.label + ' · Row ' + (i + 1) + ' · ' + error
      }
      continue
    }
    if (Array.isArray(value)) return 'Check ' + field.label + '.'
    if (complete && field.required && (blank(value) || value === false))
      return field.label + ' is required.'
    if (blank(value)) continue
    if (field.kind === 'checkbox') {
      if (typeof value !== 'boolean') return 'Check ' + field.label + '.'
    } else if (typeof value !== 'string') return 'Check ' + field.label + '.'
    else if (field.kind === 'choice' && !field.options?.includes(value))
      return 'Choose a listed option for ' + field.label + '.'
    else if (
      numeric(field) &&
      (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value) || !Number.isFinite(Number(value)))
    )
      return 'Enter a valid number for ' + field.label + '.'
    else if (field.kind === 'money' && !/^-?\d+(?:\.\d{1,2})?$/.test(value))
      return 'Enter at most two decimal places for ' + field.label + '.'
    else if (field.kind === 'percent' && (Number(value) < 0 || Number(value) > 100))
      return 'Use a percentage between 0 and 100 for ' + field.label + '.'
    else if (field.kind === 'date') {
      const day = new Date(value + 'T00:00:00Z')
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        !Number.isFinite(day.valueOf()) ||
        day.toISOString().slice(0, 10) !== value
      )
        return 'Enter a valid date for ' + field.label + '.'
    } else {
      const format = formatError(field, value)
      if (format) return format
    }
  }
  return ''
}

export function validateRecord(
  template: Template | undefined,
  values: Values,
  complete: boolean,
): string {
  if (!template) return 'Choose or create a record template.'
  if (!template.name.trim()) return 'Give the template a name.'
  const issue =
    schemaError(template.fields) ||
    checkFields(activeFields(template, values), computedValues(template, values), complete)
  if (issue) return issue
  if (expenseRules(template)) {
    // The payment ledger stores currency amounts and percentage rates to
    // two decimal places. Reject incompatible input before saving the form.
    for (const field of activeFields(template, values)) {
      if (!['amount', 'upper', 'base', 'rate'].includes(field.id) || !numeric(field)) continue
      const value = values[field.id]
      if (typeof value !== 'string' || !value.trim()) continue
      if (!/^\d+(?:\.\d{1,2})?$/.test(value) || Number(value) > 999_999_999.99)
        return (
          'Use a nonnegative value up to 999,999,999.99 and two decimal places for ' + field.label + '.'
        )
      if (field.kind === 'percent' && field.id === 'rate' && Number(value) === 0)
        return 'Use a percentage between 0.01 and 100 for ' + field.label + '.'
    }
  }
  if (
    expenseRules(template) &&
    values.basis === 'Range' &&
    values.upper &&
    values.amount &&
    Number(values.amount) > Number(values.upper)
  )
    return 'The upper amount must be at least the lower amount.'
  if (
    template.fields.some((f) => f.id === 'issued' && f.kind === 'date') &&
    typeof values.issued === 'string' &&
    typeof values.expiry === 'string' &&
    values.expiry &&
    values.issued > values.expiry
  )
    return 'Expiry date must be on or after the issue date.'
  if (template.id === template.workspace + '-service') {
    const parts = template.fields.find((f) => f.id === 'parts' && f.kind === 'group')
    if (parts?.children?.some((f) => f.kind === 'number' && f.id === 'qty')) {
      const bad = rows(values.parts).findIndex((row) => !blank(row.qty) && Number(row.qty) <= 0)
      if (bad >= 0) return 'Parts used · Row ' + (bad + 1) + ' · Quantity must be positive.'
    }
  }
  return ''
}

function scalar(value: Values[string]): Scalar | undefined {
  return Array.isArray(value) ? undefined : value
}
type Sources = { entries?: Entry[]; files?: Item[] }

export function RecordValues({
  record,
  entries: allEntries = [],
  files: allFiles = [],
  open,
  showFile,
}: { record: RecordItem; open?: (x: Entry) => void; showFile?: (f: Item) => void } & Sources) {
  const items = allEntries.filter((x) => !x.deleted && x.workspace === record.workspace)
  const files = allFiles.filter((x) => !x.deleted && !x.tint && x.workspace === record.workspace)
  const values = computedValues(record.template, record.values)
  function describe(field: Field, value?: Scalar) {
    const label = fieldText(field, value, items, files)
    const destination = typeof value === 'string' ? contactHref(field.kind, value) : undefined
    if (destination)
      return (
        <a
          className="rf-contact"
          href={destination}
          target={field.kind === 'url' ? '_blank' : undefined}
          rel={field.kind === 'url' ? 'noopener noreferrer' : undefined}
        >
          {label}
        </a>
      )
    if (field.kind === 'time' && typeof value === 'string' && value && !formatError(field, value))
      return <time dateTime={value}>{label}</time>
    if (field.kind === 'link' && open) {
      const x = items.find((i) => i.id === value)
      if (x)
        return (
          <button type="button" className="text-btn" onClick={() => open(x)}>
            {label}
          </button>
        )
    }
    if (field.kind === 'file' && showFile) {
      const f = files.find((i) => i.id === value)
      if (f)
        return (
          <button type="button" className="text-btn" onClick={() => showFile(f)}>
            {label}
          </button>
        )
    }
    return label
  }
  return (
    <section className="rf rf-read" aria-label="Record details">
      <dl className="rf-definition">
        {activeFields(record.template, record.values).map((field) => {
          const value = values[field.id]
          const entries = rows(value)
          return (
            <div
              key={field.id}
              className={field.kind === 'group' || field.kind === 'textarea' ? 'rf-full' : ''}
            >
              <dt>{field.label}</dt>
              <dd>
                {field.kind !== 'group' ? (
                  describe(field, scalar(value))
                ) : !entries.length ? (
                  'No rows'
                ) : (
                  <ol className="rf-lines">
                    {entries.map((line, i) => (
                      <li key={String(line._rowId || i)}>
                        <dl className="rf-definition">
                          {field.children?.map((child) => (
                            <div key={child.id} className={child.kind === 'textarea' ? 'rf-full' : ''}>
                              <dt>{child.label}</dt>
                              <dd>{describe(child, line[child.id])}</dd>
                            </div>
                          ))}
                        </dl>
                      </li>
                    ))}
                  </ol>
                )}
              </dd>
            </div>
          )
        })}
      </dl>
    </section>
  )
}

function reordered<T>(list: T[], at: number, to: number) {
  const result = [...list]
  const [value] = result.splice(at, 1)
  result.splice(to, 0, value)
  return result
}

function Actions({
  at,
  count,
  name,
  move,
  remove,
}: {
  at: number
  count: number
  name: string
  move: (to: number) => void
  remove: () => void
}) {
  return (
    <div className="rf-actions">
      {count > 1 && (
        <>
          <button
            type="button"
            className="icon-btn"
            aria-label={'Move ' + name + ' up'}
            title="Move up"
            disabled={at === 0}
            onClick={() => move(at - 1)}
          >
            <ArrowUp />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label={'Move ' + name + ' down'}
            title="Move down"
            disabled={at === count - 1}
            onClick={() => move(at + 1)}
          >
            <ArrowDown />
          </button>
        </>
      )}
      <button
        type="button"
        className="icon-btn danger"
        aria-label={'Remove ' + name}
        title="Remove"
        onClick={remove}
      >
        <Trash2 />
      </button>
    </div>
  )
}

function title(field: Field) {
  return (
    <span>
      {field.label}
      {field.required && (
        <span className="rf-required" title="Required for completion">
          {' '}
          *
        </span>
      )}
    </span>
  )
}

function Input({
  field,
  value,
  set,
  entries = [],
  files = [],
}: { field: Field; value?: Scalar; set: (v: Scalar) => void } & Sources) {
  if (field.kind === 'checkbox')
    return (
      <label className="rf-check">
        <input type="checkbox" checked={value === true} onChange={(e) => set(e.target.checked)} />
        {title(field)}
      </label>
    )
  const input = typeof value === 'string' ? value : ''
  if (field.kind === 'calculation')
    return (
      <label className="label">
        {field.label}
        <output className="rf-output" aria-live="polite">
          {input ? fieldText(field, input) : 'Waiting for inputs'}
        </output>
      </label>
    )
  if (field.kind === 'file' || field.kind === 'link') {
    const choices = field.kind === 'file' ? files : entries
    const selected = choices.find((x) => x.id === input)
    return (
      <label className="label">
        {title(field)}
        <select className="input" value={input} onChange={(e) => set(e.target.value)}>
          <option value="">
            {field.kind === 'file' ? 'Choose a DonLoft file' : 'Choose a related item'}
          </option>
          {input && !selected && (
            <option disabled value={input}>
              Unavailable
            </option>
          )}
          {choices.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name} · {'kind' in x ? x.kind : 'File'}
            </option>
          ))}
        </select>
        {!choices.length && (
          <small>
            {field.kind === 'file' ? 'Add files in DonLoft first.' : 'Create another item first.'}
          </small>
        )}
      </label>
    )
  }
  if (field.kind === 'textarea' || (field.kind === 'text' && field.id === 'notes'))
    return (
      <label className="label rf-full">
        {title(field)}
        <textarea className="input" rows={3} value={input} onChange={(e) => set(e.target.value)} />
      </label>
    )
  return (
    <label className="label">
      {title(field)}
      {field.kind === 'money'
        ? ' (' + (field.unit || 'GHS') + ')'
        : field.kind === 'percent'
          ? ' (%)'
          : ''}
      {field.kind === 'choice' ? (
        <select className="input" value={input} onChange={(e) => set(e.target.value)}>
          <option value="">Select…</option>
          {field.options?.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      ) : (
        <input
          className="input"
          type={numeric(field) ? 'number' : field.kind}
          placeholder={
            field.kind === 'url'
              ? 'https://example.org'
              : field.kind === 'email'
                ? 'name@example.org'
                : field.kind === 'tel'
                  ? '+233 20 000 0000'
                  : undefined
          }
          autoCapitalize={field.kind === 'email' || field.kind === 'url' ? 'none' : undefined}
          autoComplete={['email', 'tel', 'url'].includes(field.kind) ? 'off' : undefined}
          step={
            field.kind === 'time'
              ? '60'
              : field.kind === 'money'
                ? '0.01'
                : numeric(field)
                  ? 'any'
                  : undefined
          }
          min={field.kind === 'percent' ? 0 : undefined}
          max={field.kind === 'percent' ? 100 : undefined}
          value={input}
          onChange={(e) => set(e.target.value)}
        />
      )}
    </label>
  )
}

function Repeater({
  field,
  lines,
  set,
  ...sources
}: { field: Field; lines: Line[]; set: (rows: Line[]) => void } & Sources) {
  const [removed, restore] = useState<{ index: number; line: Line } | null>(null)
  const group = useRef<HTMLFieldSetElement>(null)
  const adding = useRef(false)
  useEffect(() => {
    if (!adding.current) return
    adding.current = false
    const list = group.current?.querySelectorAll('.rf-row')
    list?.[list.length - 1]?.querySelector<HTMLElement>('input, select, textarea')?.focus()
  }, [lines.length])
  return (
    <fieldset className="rf-group rf-full" ref={group}>
      <legend>{title(field)}</legend>
      <div className="rf-between">
        <span className="muted" aria-live="polite">
          {lines.length} {lines.length === 1 ? 'row' : 'rows'}
        </span>
        <button
          type="button"
          className="btn"
          onClick={() => {
            adding.current = true
            set([...lines, { _rowId: id() }])
          }}
        >
          <Plus />
          Add row
        </button>
      </div>
      {lines.map((line, i) => (
        <fieldset key={String(line._rowId || i)} className="rf-row">
          <legend>Row {i + 1}</legend>
          <Actions
            at={i}
            count={lines.length}
            name={'row ' + (i + 1)}
            move={(to) => set(reordered(lines, i, to))}
            remove={() => {
              restore({ index: i, line })
              set(lines.filter((_, n) => n !== i))
            }}
          />
          <div className="rf-columns">
            {field.children?.map((child) => (
              <Input
                key={child.id}
                {...sources}
                field={child}
                value={line[child.id]}
                set={(v) => set(lines.map((other, n) => (i === n ? { ...line, [child.id]: v } : other)))}
              />
            ))}
          </div>
        </fieldset>
      ))}
      {removed && (
        <div className="rf-between" role="status">
          <small>Row removed</small>
          <button
            type="button"
            className="text-btn"
            onClick={() => {
              const next = [...lines]
              next.splice(removed.index, 0, removed.line)
              set(next)
              restore(null)
            }}
          >
            Undo
          </button>
        </div>
      )}
    </fieldset>
  )
}

function fresh(kind: Field['kind'] = 'text'): Field {
  return { id: id(), label: '', kind, ...(kind === 'group' ? { children: [fresh()] } : {}) }
}

function ExtraOptions({
  field,
  fields,
  patch,
  selectDue,
}: {
  field: Field
  fields: Field[]
  patch: (p: Partial<Field>) => void
  selectDue: (e: boolean) => void
}) {
  const f = field.formula ?? ({ mode: 'multiply', left: '' } as Formula)
  const group = f.mode === 'sum' || f.mode === 'sumProduct'
  const groups = fields.filter((g) => g.kind === 'group')
  const numbers = (group ? (groups.find((g) => g.id === f.group)?.children ?? []) : fields).filter(
    numeric,
  )
  const predicates = fields.filter(
    (p) => p.id !== field.id && !p.showWhen && ['checkbox', 'choice'].includes(p.kind),
  )
  const condition = predicates.find((c) => c.id === field.showWhen?.source)
  const defaultValue = (p: Field) => (p.kind === 'checkbox' ? 'true' : (p.options?.[0] ?? ''))
  function operand(name: string, side: 'left' | 'right') {
    return (
      <label className="label">
        {name}
        <select
          className="input"
          value={f[side] ?? ''}
          onChange={(e) => patch({ formula: { ...f, [side]: e.target.value } })}
        >
          <option value="">Choose a number field</option>
          {numbers.map((n) => (
            <option key={n.id} value={n.id}>
              {n.label}
            </option>
          ))}
        </select>
      </label>
    )
  }
  return (
    <>
      {field.kind === 'date' && (
        <label className="rf-check">
          <input type="checkbox" checked={!!field.due} onChange={(e) => selectDue(e.target.checked)} />
          Default date for reminders
        </label>
      )}
      {field.kind === 'calculation' && (
        <div className="rf-grid">
          <label className="label">
            Calculation
            <select
              className="input"
              value={f.mode}
              onChange={(e) => patch({ formula: { mode: e.target.value as Formula['mode'], left: '' } })}
            >
              <option value="multiply">Multiply two fields</option>
              <option value="percent">Percentage of a base</option>
              <option value="sum">Total a column</option>
              <option value="sumProduct">Total quantity × price</option>
            </select>
          </label>
          {group && (
            <label className="label">
              Repeating group
              <select
                className="input"
                value={f.group ?? ''}
                onChange={(e) => patch({ formula: { mode: f.mode, group: e.target.value, left: '' } })}
              >
                <option value="">Choose a group</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {operand(
            f.mode === 'percent'
              ? 'Base amount'
              : f.mode === 'sum'
                ? 'Column'
                : group
                  ? 'Quantity'
                  : 'First field',
            'left',
          )}
          {f.mode !== 'sum' &&
            operand(f.mode === 'percent' ? 'Percentage' : group ? 'Price' : 'Second field', 'right')}
          {!numbers.length && (
            <small className="rf-full">
              Add a number, percentage or money field{group ? ' inside the group' : ''} to use in this
              calculation.
            </small>
          )}
        </div>
      )}
      {(!!predicates.length || !!field.showWhen) && (
        <details className="rf-conditions" open={!!field.showWhen}>
          <summary>{field.showWhen ? 'Conditional visibility' : 'Add a visibility rule'}</summary>
          <div className="rf-grid">
            <label className="label">
              Show field
              <select
                className="input"
                value={field.showWhen?.source ?? ''}
                onChange={(e) => {
                  const src = predicates.find((p) => p.id === e.target.value)
                  patch({
                    showWhen: src ? { source: src.id, equals: defaultValue(src) } : undefined,
                  })
                }}
              >
                <option value="">Always</option>
                {predicates.map((p) => (
                  <option key={p.id} value={p.id}>
                    When {p.label || 'Untitled field'}
                  </option>
                ))}
                {field.showWhen && !condition && (
                  <option disabled value={field.showWhen.source}>
                    Missing field
                  </option>
                )}
              </select>
            </label>
            {condition && (
              <label className="label">
                Is
                <select
                  className="input"
                  value={field.showWhen?.equals}
                  onChange={(e) => patch({ showWhen: { source: condition.id, equals: e.target.value } })}
                >
                  {condition.kind === 'checkbox' ? (
                    <>
                      <option value="true">Checked</option>
                      <option value="false">Unchecked</option>
                    </>
                  ) : (
                    condition.options?.map((choice, i) => (
                      <option key={i} value={choice}>
                        {choice}
                      </option>
                    ))
                  )}
                </select>
              </label>
            )}
          </div>
        </details>
      )}
    </>
  )
}

export function TemplateDesigner({
  template,
  update,
}: {
  template: Template
  update: (t: Template) => void
}) {
  const selected = template.featured ?? template.fields.slice(0, 2).map((f) => f.id)
  return (
    <>
      <details className="rf-features" open>
        <summary>Fields on cards and tables</summary>
        <div className="rf-choose">
          {template.fields.map((f, i) => (
            <label key={f.id} className="rf-check">
              <input
                type="checkbox"
                checked={selected.includes(f.id)}
                onChange={(e) =>
                  update({
                    ...template,
                    featured: e.target.checked
                      ? [...selected, f.id]
                      : selected.filter((a) => a !== f.id),
                  })
                }
              />
              {f.label || 'Field ' + (i + 1)}
            </label>
          ))}
        </div>
      </details>
      <Designer
        fields={template.fields}
        update={(fields) =>
          update({
            ...template,
            fields,
            featured: template.featured?.filter((id) => fields.some((f) => f.id === id)),
          })
        }
      />
    </>
  )
}

function Designer({
  fields,
  update,
  nested = false,
}: {
  fields: Field[]
  update: (fields: Field[]) => void
  nested?: boolean
}) {
  const noun = nested ? 'Column' : 'Field'
  const holder = useRef<HTMLDivElement>(null)
  const adding = useRef(false)
  useEffect(() => {
    if (!adding.current) return
    adding.current = false
    const groups = holder.current?.querySelectorAll(':scope > .rf-spec')
    groups?.[groups.length - 1]?.querySelector<HTMLInputElement>('input')?.focus()
  }, [fields.length])
  function add(kind: Field['kind']) {
    adding.current = true
    update([...fields, fresh(kind)])
  }
  function patch(at: number, changes: Partial<Field>) {
    update(fields.map((field, i) => (i === at ? { ...field, ...changes } : field)))
  }
  return (
    <div className="rf-designer" ref={holder}>
      {fields.map((field, i) => (
        <fieldset key={field.id} className="rf-spec">
          <legend>
            {noun} {i + 1}
          </legend>
          <Actions
            at={i}
            count={fields.length}
            name={field.label || noun.toLowerCase() + ' ' + (i + 1)}
            move={(to) => update(reordered(fields, i, to))}
            remove={() => update(fields.filter((_, at) => at !== i))}
          />
          <div className="rf-spec-inputs">
            <label className="label">
              {noun} name
              <input
                className="input"
                value={field.label}
                maxLength={80}
                onChange={(e) => patch(i, { label: e.target.value })}
              />
            </label>
            <label className="label">
              Type
              <select
                className="input"
                value={field.kind}
                onChange={(e) => {
                  const kind = e.target.value as Field['kind']
                  patch(i, {
                    kind,
                    due: undefined,
                    unit: undefined,
                    required: kind === 'calculation' ? false : field.required,
                    formula: kind === 'calculation' ? { mode: 'multiply', left: '' } : undefined,
                    ...(kind === 'group' && !field.children ? { children: [fresh()] } : {}),
                  })
                }}
              >
                {Object.entries(kinds)
                  .filter(([kind]) => !nested || (kind !== 'group' && kind !== 'calculation'))
                  .filter(([kind]) => enabled.files || kind !== 'file' || field.kind === 'file')
                  .map(([kind, label]) => (
                    <option key={kind} value={kind}>
                      {label}
                    </option>
                  ))}
              </select>
            </label>
            {field.kind !== 'calculation' && (
              <label className="rf-check">
                <input
                  type="checkbox"
                  checked={!!field.required}
                  onChange={(e) => patch(i, { required: e.target.checked })}
                />
                Required
              </label>
            )}
          </div>
          {(field.kind === 'money' || field.kind === 'calculation') && (
            <label className="label">
              Currency
              <select
                className="input"
                value={field.unit ?? (field.kind === 'money' ? 'GHS' : '')}
                onChange={(e) => patch(i, { unit: (e.target.value || undefined) as Money | undefined })}
              >
                {field.kind === 'calculation' && <option value="">Number only</option>}
                {currencies.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
          )}
          {!nested && (
            <ExtraOptions
              field={field}
              fields={fields}
              patch={(changes) => patch(i, changes)}
              selectDue={(on) =>
                update(
                  fields.map((f) => (f.kind === 'date' ? { ...f, due: on && field.id === f.id } : f)),
                )
              }
            />
          )}
          {field.kind === 'choice' && (
            <label className="label">
              Choices, separated by commas
              <input
                className="input"
                placeholder="Open, In progress, Closed"
                value={field.options?.join(',') ?? ''}
                onChange={(e) => patch(i, { options: e.target.value.split(',') })}
              />
            </label>
          )}
          {field.kind === 'group' && (
            <Designer
              nested
              fields={field.children ?? []}
              update={(children) => patch(i, { children })}
            />
          )}
        </fieldset>
      ))}
      <div className="rf-buttons">
        <button type="button" className="btn" onClick={() => add('text')}>
          <Plus />
          Add {noun.toLowerCase()}
        </button>
        {!nested && (
          <button type="button" className="btn" onClick={() => add('group')}>
            <ListPlus />
            Add repeating group
          </button>
        )}
      </div>
    </div>
  )
}

export function clean(fields: Field[]): Field[] {
  return fields.map(({ label, children, options, ...field }) => ({
    ...field,
    label: label.trim(),
    ...(field.kind === 'choice' ? { options: options?.map((s) => s.trim()) } : {}),
    ...(field.kind === 'group' ? { children: clean(children ?? []) } : {}),
  }))
}

// Carry existing values by stable field IDs. A label change or a reorder is
// harmless. Removed columns and values incompatible with a new type stay out.
function migrate(before: Field[], after: Field[], values: Values) {
  let lost = 0
  function convert(source: Field[], target: Field[], data: Values): Values {
    const result: Values = {}
    for (const original of source) {
      const value = data[original.id]
      if (value === undefined) continue
      const field = target.find((f) => f.id === original.id && f.kind === original.kind)
      if (!field || (field.kind === 'choice' && !field.options?.includes(String(value)))) {
        if (Array.isArray(value) ? value.length : !blank(value)) lost++
      } else if (Array.isArray(value)) {
        result[field.id] = value.map((line) => ({
          ...(line._rowId ? { _rowId: line._rowId } : {}),
          ...(convert(original.children ?? [], field.children ?? [], line) as Line),
        }))
      } else result[field.id] = value
    }
    return result
  }
  const projected = convert(before, after, values)
  return { projected, lost }
}

type Session = { draft: Template; previous?: Template; original: Values; lost: number }

export function RecordFields(props: Props) {
  // Switching workspace discards this form's transient history.
  return <ScopedRecordFields key={props.workspace} {...props} />
}

function ScopedRecordFields({
  allowPublish = true,
  previewOnly = false,
  shows,
  templates,
  template: source,
  values: input,
  onChange,
  workspace,
  entries = [],
  files = [],
}: Props) {
  const sources = {
    entries: entries.filter((x) => x.workspace === workspace && !x.deleted),
    files: files.filter((x) => !x.deleted && !x.tint && x.workspace === workspace),
  }
  const template = source?.workspace === workspace ? source : undefined
  const values: Values = template ? computedValues(template, input) : {}
  const [edit, setEdit] = useState<Session | null>(null)
  const [error, warn] = useState('')
  const [drafts, setDrafts] = useState<{ template: Template; values: Values }[]>([])
  const picker = useRef<HTMLSelectElement>(null)
  const nameInput = useRef<HTMLInputElement>(null)
  const focusNext = useRef(false)
  const editing = !!edit
  useEffect(() => {
    if (focusNext.current) (editing ? nameInput.current : picker.current)?.focus()
    focusNext.current = false
  }, [editing])
  const key = (t: Template) => t.id + '@' + t.version + (t.localOnly ? '@local' : '')
  const choices = templates.filter((t) => t.workspace === workspace && !t.archived && !t.localOnly)
  for (const saved of drafts)
    if (!choices.some((t) => key(t) === key(saved.template))) choices.push(saved.template)
  if (template && !choices.some((t) => key(t) === key(template))) choices.unshift(template)

  function remember() {
    if (template)
      setDrafts((old) => [...old.filter((d) => key(d.template) !== key(template)), { template, values }])
  }
  function choose(next: Template) {
    remember()
    const draft = drafts.find((d) => key(d.template) === key(next))
    const compatible =
      template?.id === next.id ? migrate(template.fields, next.fields, values).projected : {}
    onChange(next, computedValues(next, draft?.values ?? compatible))
    warn('')
  }

  function begin(existing?: Template) {
    if (!existing) remember()
    focusNext.current = true
    const draft: Template = existing
      ? { ...existing, localOnly: !allowPublish || existing.localOnly }
      : { id: id(), workspace, name: '', version: 1, fields: [fresh()], localOnly: !allowPublish }
    setEdit({ draft, previous: template, original: values, lost: 0 })
    if (!existing) onChange(draft, {})
    warn('')
  }

  function configure(draft: Template) {
    if (!edit) return
    const stored = templates.filter((t) => t.workspace === workspace && t.id === draft.id)
    const latest = Math.max(0, ...stored.map((t) => t.version))
    const version = Math.max(draft.version, latest + 1)
    const next = { ...draft, version, name: draft.name.trim(), fields: clean(draft.fields) }
    const same = edit.previous?.id === draft.id
    const { projected, lost } = same
      ? migrate(edit.previous!.fields, next.fields, edit.original)
      : { projected: {}, lost: 0 }
    setEdit({ ...edit, draft, lost })
    onChange(next, computedValues(next, projected))
    warn('')
  }

  if (edit) {
    const { draft, previous } = edit
    const cancel = previous ?? templates.find((t) => t.workspace === workspace)
    return (
      <section className="rf rf-builder">
        <div className="rf-between">
          <strong>{previous?.id === draft.id ? 'Edit template' : 'New template'}</strong>
          {cancel && (
            <button
              type="button"
              className="text-btn"
              onClick={() => {
                onChange(cancel, previous ? edit.original : {})
                focusNext.current = true
                setEdit(null)
                warn('')
              }}
            >
              Cancel edits
            </button>
          )}
        </div>
        <label className="label">
          Apply changes
          <select
            disabled={!allowPublish}
            className="input"
            value={draft.localOnly ? 'record' : 'workspace'}
            onChange={(e) => configure({ ...draft, localOnly: e.target.value === 'record' })}
          >
            <option value="record">Only to this record</option>
            <option value="workspace">Also use for future records</option>
          </select>
        </label>
        <small>
          {draft.localOnly
            ? 'The shared template stays unchanged.'
            : 'Saving this record updates the template. Other records keep their layout.'}
        </small>
        <label className="label">
          Template name
          <input
            className="input"
            maxLength={80}
            ref={nameInput}
            value={draft.name}
            onChange={(e) => configure({ ...draft, name: e.target.value })}
          />
        </label>
        <TemplateDesigner template={draft} update={configure} />
        {edit.lost > 0 && (
          <small role="status" className="rf-loss">
            These edits remove filled fields from this record. Cancel edits to keep them.
          </small>
        )}
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
        <div className="rf-buttons">
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              const issue = validateRecord(template, {}, false)
              if (issue) return warn(issue)
              if (
                template &&
                !template.localOnly &&
                templates.some(
                  (t) =>
                    t.id !== template.id &&
                    t.workspace === workspace &&
                    !t.archived &&
                    t.name.trim().toLowerCase() === template.name.trim().toLowerCase(),
                )
              )
                return warn('That name already belongs to another template.')
              focusNext.current = true
              setEdit(null)
              warn('')
            }}
          >
            <Check />
            Use template
          </button>
        </div>
      </section>
    )
  }

  function set(field: Field, value: Values[string]) {
    if (!template) return
    const next = { ...values, [field.id]: value }
    if (field.id === 'basis' && expenseRules(template)) {
      if (value !== 'Range') delete next.upper
      if (value === 'Unknown' || value === 'Percentage') delete next.amount
    }
    onChange(template, computedValues(template, next))
  }

  return (
    <section className="rf" aria-label="Record fields">
      {!previewOnly && (
        <div className="rf-pick">
          <label className="label">
            Record template
            <select
              className="input"
              ref={picker}
              value={template ? key(template) : ''}
              onChange={(e) => {
                const next = choices.find((t) => key(t) === e.target.value)
                if (next) choose(next)
              }}
            >
              {!template && (
                <option value="" disabled>
                  Choose a template
                </option>
              )}
              {choices.map((t) => (
                <option key={key(t)} value={key(t)}>
                  {t.name} · {t.localOnly ? 'This record' : 'v' + t.version}
                </option>
              ))}
            </select>
          </label>
          <div className="rf-buttons">
            {template && (
              <button type="button" className="btn" onClick={() => begin(template)}>
                <PencilLine />
                Edit template
              </button>
            )}
            <button type="button" className="btn" onClick={() => begin()}>
              <Plus />
              New template
            </button>
          </div>
        </div>
      )}
      {template && (
        <>
          {drafts.some((d) => d.template.id !== template.id && Object.keys(d.values).length > 0) && (
            <small role="status">
              Only this template’s fields will be saved. Switch back to recover earlier entries before
              saving.
            </small>
          )}
          {!(previewOnly && shows) &&
            template.fields.some((f) => f.required || f.children?.some((c) => c.required)) && (
            <small>* Required to mark this record complete</small>
          )}
          <div className="rf-grid">
            {activeFields(template, values)
              .filter((field) => !shows || shows(field.id))
              .map((field) =>
              field.kind === 'group' ? (
                <Repeater
                  key={key(template) + field.id}
                  field={field}
                  {...sources}
                  lines={rows(values[field.id])}
                  set={(lines) => set(field, lines)}
                />
              ) : (
                <Input
                  key={field.id}
                  field={field}
                  {...sources}
                  value={scalar(values[field.id])}
                  set={(value) => set(field, value)}
                />
              ),
            )}
          </div>
        </>
      )}
    </section>
  )
}
