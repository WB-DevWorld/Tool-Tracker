import { day, shift, webAddress, type Field, type Entry, type Tool } from './tracker.ts'
import { id, type Workspace, type Item } from './types.ts'
import { fieldText, visibleField, computedValues } from './fields.ts'

export const modes = ['table', 'cards', 'compact', 'timeline', 'board'] as const
export type Mode = (typeof modes)[number]
export type FieldKey = {
  template: string
  field: string
  parent?: string
  kind: Field['kind']
  label: string
}
export type Predicate =
  'contains' | 'equals' | 'gte' | 'lte' | 'between' | 'next7' | 'overdue' | 'present' | 'empty'
export type Condition = { field: FieldKey; op: Predicate; value?: string; end?: string }
export type Query = {
  category?: string
  status?: string
  currency?: string
  access?: string
  departments?: string[]
  assignee?: string
  branch?: string
  template?: string
  condition?: Condition
  sortField?: FieldKey
  descending?: boolean
  columns?: FieldKey[]
}
export function emptyQuery(): Query {
  return {}
}
export const departments = (x: Entry) =>
  x.departments?.length ? x.departments : x.department ? [x.department] : []
export const unique = (a: string[]) =>
  [...new Set(a.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
export function queryCount(q: Query) {
  return [
    q.category,
    q.status,
    q.currency,
    q.access,
    q.assignee,
    q.branch,
    q.departments?.length,
    q.condition,
    q.template,
    q.sortField,
    q.columns?.length,
  ].filter(Boolean).length
}
export const keyOf = ({ template, field, parent, kind }: FieldKey) =>
  JSON.stringify([template, parent, field, kind])
export const isNumberField = (field: FieldKey) =>
  ['number', 'calculation', 'money', 'percent'].includes(field.kind)
export function fieldsIn(rows: Entry[], template?: string) {
  const keys = new Map<string, FieldKey>()
  for (const x of rows) {
    if (x.kind !== 'record' || (template && template !== x.template.id)) continue
    const add = (field: Field, parent?: Field) => {
      const label = [template ? '' : x.template.name, parent?.label, field.label]
        .filter(Boolean)
        .join(' · ')
      const k = {
        template: x.template.id,
        field: field.id,
        parent: parent?.id,
        label,
        kind: field.kind,
      }
      if (!keys.has(keyOf(k))) keys.set(keyOf(k), k)
    }
    for (const field of x.template.fields) {
      if (field.kind === 'group') field.children?.forEach((c) => add(c, field))
      else add(field)
    }
  }
  return [...keys.values()].sort((a, b) => a.label.localeCompare(b.label))
}

function resolveField(row: Entry, key: FieldKey) {
  if (row.kind !== 'record' || row.template.id !== key.template) return
  const data = computedValues(row.template, row.values)
  const group = key.parent ? row.template.fields.find((f) => f.id === key.parent) : undefined
  if (key.parent && (!group || !visibleField(group, data))) return
  const field = (group ? group.children : row.template.fields)?.find((f) => f.id === key.field)
  if (!field || field.kind !== key.kind) return
  const v = data[key.parent || key.field]
  const cells = Array.isArray(v)
    ? v.filter((line) => visibleField(field, line)).map((line) => line[field.id])
    : visibleField(field, data)
      ? [v]
      : []
  return { field, cells: cells.filter((v) => v !== undefined && v !== '' && v != null) }
}
export function columnValue(row: Entry, key: FieldKey, rows: Entry[], files: Item[] = []) {
  const found = resolveField(row, key)
  if (!found || !found.cells.length) return '—'
  return found.cells
    .map((v) =>
      fieldText(
        found.field,
        v,
        found.field.kind === 'link' ? rows.filter((x) => x.workspace === row.workspace) : [],
        found.field.kind === 'file' ? files.filter((x) => x.workspace === row.workspace) : [],
      ),
    )
    .join(' · ')
}
function values(row: Entry, key: FieldKey) {
  return (
    resolveField(row, key)?.cells.map((v) =>
      typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v).trim(),
    ) ?? []
  )
}
function compare(a: string, b: string, field: FieldKey) {
  return isNumberField(field)
    ? Number(a) - Number(b)
    : a.localeCompare(b, 'en', { numeric: field.kind !== 'date', sensitivity: 'base' })
}
function conditionMatches(
  row: Entry,
  { field, op, value = '', end = '' }: Condition,
  today: string,
  week: string,
) {
  if (row.kind !== 'record' || row.template.id !== field.template) return false
  const items = values(row, field)
  if (op === 'empty') return !items.length
  if (op === 'present') return !!items.length
  return items.some((v) => {
    if (op === 'next7') return v >= today && v <= week
    if (op === 'overdue') return v < today
    if (op === 'contains') return v.toLowerCase().includes(value.toLowerCase().trim())
    const n = compare(v, value.trim(), field)
    if (op === 'between') return n >= 0 && compare(v, end.trim(), field) <= 0
    if (op === 'gte') return n >= 0
    if (op === 'lte') return n <= 0
    return n === 0
  })
}
export function applyQuery(entries: Entry[], q: Query): Entry[] {
  const today = day(),
    week = shift(7)
  const items = entries.filter(
    (x) =>
      (!q.category || x.category === q.category) &&
      (!q.status || x.status === q.status) &&
      (!q.access || (x.kind === 'tool' && x.access === q.access)) &&
      (!q.currency ||
        (x.kind === 'subscription'
          ? x.currency === q.currency
          : x.kind === 'record' && x.values.currency === q.currency)) &&
      (!q.departments?.length || q.departments.some((d) => departments(x).includes(d))) &&
      (!q.assignee || x.assignee === q.assignee) &&
      (!q.branch || x.branch === q.branch) &&
      (!q.template || (x.kind === 'record' && x.template.id === q.template)) &&
      (!q.condition || conditionMatches(x, q.condition, today, week)),
  )
  const sort = q.sortField
  if (!sort) return items
  // A repeated field sorts by its first filled row. Always put blanks last.
  return items
    .map((row) => ({ row, key: values(row, sort)[0] }))
    .sort((a, b) => {
      if (a.key === undefined || b.key === undefined)
        return Number(a.key === undefined) - Number(b.key === undefined)
      return compare(a.key, b.key, sort) * (q.descending ? -1 : 1)
    })
    .map((x) => x.row)
}

// CSV parser accepts a UTF-8 BOM, escaped quotes, CRLF and quoted line breaks.
// Reject malformed input before asking for a column mapping.
export function parseCSV(text: string): string[][] {
  if (text.length > 2_097_152) throw Error('Choose a CSV smaller than 2 MB.')
  const body = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const rows: string[][] = []
  let row: string[] = [],
    value = '',
    quoted = false,
    ended = false
  const flush = () => {
    row.push(value.trim())
    if (row.length > 100) throw Error('Choose up to 100 columns.')
    value = ''
    ended = false
  }
  for (let i = 0; i <= body.length; i++) {
    const c = body[i]
    if (quoted) {
      if (c === undefined) throw Error('A quoted value is missing its closing quote.')
      if (c === '"') {
        if (body[i + 1] === '"') {
          value += '"'
          i++
        } else {
          quoted = false
          ended = true
        }
      } else value += c
      continue
    }
    if (c === ',' || c === '\n' || c === undefined) {
      flush()
      if (c !== ',') {
        if (row.some(Boolean)) rows.push(row)
        if (rows.length > 5001) throw Error('Import up to 5,000 tools in one file.')
        row = []
      }
    } else if (ended) {
      if (!/\s/.test(c)) throw Error('Check the text after a closing quote.')
    } else if (c === '"') {
      if (value.trim()) throw Error('Use double quotes around the complete value.')
      value = ''
      quoted = true
    } else value += c
  }
  if (rows.length < 2) throw Error('Include column names and at least one row of data.')
  return rows
}
export const columns = {
  name: ['Name', 'tool', 'tool name', 'software', 'application', 'app'],
  website: ['Website', 'url', 'site', 'link', 'website url'],
  category: ['Category', 'group'],
  department: ['Departments', 'department', 'department tags', 'tags'],
  access: ['Access', 'access type', 'licence type', 'license type'],
  status: ['Status'],
  description: ['Notes', 'description', 'note'],
  kind: ['Type', 'item type', 'kind'],
}
export type Column = keyof typeof columns
export type Mapping = Record<Column, number>
export const columnKeys = Object.keys(columns) as Column[]
export function autoMap(header: string[]) {
  return Object.fromEntries(
    columnKeys.map((k) => [
      k,
      header.findIndex((h) => columns[k].some((name) => name.toLowerCase() === h.trim().toLowerCase())),
    ]),
  ) as Mapping
}
export type Preview = {
  line: number
  name: string
  issue?: string
  duplicate?: boolean
  tool?: Omit<Tool, 'id' | 'modified'>
}
export function previewImport(
  data: string[][],
  mapping: Mapping,
  entries: Entry[],
  workspace: Workspace,
): Preview[] {
  const seen = new Set(
    entries
      .filter((x) => x.workspace === workspace && x.kind === 'tool' && !x.deleted)
      .map((x) => x.name.trim().toLowerCase()),
  )
  return data.slice(1).map((cells, i): Preview => {
    const get = (key: Column) => cells[mapping[key]]?.trim() ?? ''
    const name = get('name'),
      website = webAddress(get('website')),
      category = get('category'),
      description = get('description')
    const key = name.toLowerCase(),
      line = i + 2
    const fail = (issue: string, duplicate = false) => ({ line, name, issue, duplicate })
    if (cells.length !== data[0].length) return fail('Wrong column count')
    if (get('kind') && !/^tools?$/i.test(get('kind'))) return fail('Only tools can be imported')
    if (!name) return fail('Missing name')
    if (name.length > 160 || category.length > 100 || description.length > 2000)
      return fail('Text exceeds the field limit')
    if (seen.has(key)) return fail('Duplicate name', true)
    const access = (['Free', 'Licensed', 'Subscription'] as const).find(
      (a) => a.toLowerCase() === (get('access') || 'Free').toLowerCase(),
    )
    const status = (['Active', 'Inactive'] as const).find(
      (a) => a.toLowerCase() === (get('status') || 'Active').toLowerCase(),
    )
    if (!access) return fail('Invalid access type')
    if (!status) return fail('Invalid status')
    if (website) {
      try {
        const url = new URL(website)
        if (
          website.length > 2048 ||
          !/^https?:\/\//i.test(website) ||
          url.username ||
          url.password ||
          !url.hostname
        )
          return fail('Use an HTTP or HTTPS URL without credentials')
      } catch {
        return fail('Invalid website')
      }
    }
    const tags = unique(
      get('department')
        .split(/[,;|]/)
        .map((d) => d.trim()),
    )
    seen.add(key)
    return {
      line,
      name,
      tool: {
        name,
        kind: 'tool',
        workspace,
        website,
        category,
        description,
        department: tags[0] || '',
        departments: tags,
        access,
        status,
        collections: [],
        attachments: [],
      },
    }
  })
}
export function importedTools(results: Preview[]): Tool[] {
  const modified = Date.now()
  return results.flatMap((x) => (x.tool ? [{ ...x.tool, id: id(), modified }] : []))
}
