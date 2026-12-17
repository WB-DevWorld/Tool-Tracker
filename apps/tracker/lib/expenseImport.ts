import { currencies, day, type Catalog, type RecordItem, type Values, type Template } from './tracker.ts'
import { id, type Workspace } from './types.ts'
import { computedValues } from './fields.ts'
import { intervals, isDate, monthShift, type Schedule } from './schedule.ts'
import { parseCSV } from './views.ts'

export const sampleExpenses = [
  'Item,Amount,Per,Status,Expires every',
  'Studio lighting,GHC 450 approx,month,ACTIVE,15th',
  'Partner commission,4% sales,month,ACTIVE,end of month',
  'Delivery run,70-90,per trip,ACTIVE,',
  'Weekend supplies,GHS 180,week,ACTIVE,',
  'Connectivity,??,month,PAUSED,12th',
  'Outdoor signage,variable,month,ACTIVE,10th',
  'Delivery run,GHS 80,per trip,ACTIVE,',
].join('\n')

const headers = {
  name: ['Item', 'Name', 'Expense', 'Description'],
  amount: ['Amount', 'Cost', 'Price', 'Value'],
  per: ['Per', 'Frequency', 'Repeat', 'Cycle', 'Interval'],
  status: ['Status', 'State'],
  due: ['Expires every', 'Due', 'Due date', 'Next date', 'Deadline', 'Expires'],
  currency: ['Currency', 'Currency code'],
  base: ['Base', 'Base amount', 'Revenue', 'Sales'],
  date: ['Expense date', 'Date'],
}
export type ExpenseKey = keyof typeof headers
export const expenseKeys = Object.keys(headers) as ExpenseKey[]
export const expenseHeading = (key: ExpenseKey) => headers[key][0]
export type ExpenseMapping = Record<ExpenseKey, number>

export function expenseSheet(text: string) {
  const rows = parseCSV(text)
  if (rows.length > 501) throw Error('Split this sheet into files of up to 500 expenses.')
  const [header, ...data] = rows
  const mapping = Object.fromEntries(
    expenseKeys.map((key) => [
      key,
      header.findIndex((h) => headers[key].some((x) => x.toLowerCase() === h.toLowerCase())),
    ]),
  ) as ExpenseMapping
  return { header, data, mapping }
}
export const bases = ['Exact', 'Estimate', 'Variable', 'Range', 'Percentage', 'Unknown'] as const
export const repeats = [...intervals, 'Per event'] as const
type Basis = (typeof bases)[number]
type Repeat = (typeof repeats)[number]
export type ExpenseRow = {
  line: number
  name: string
  raw: string
  description: string
  sourceStatus: string
  sourceDue: string
  defaultCurrency: boolean
  currency: string
  amount: string
  upper: string
  rate: string
  base: string
  basis: Basis
  repeat: Repeat | ''
  date: string
  due: string
  anchor?: number
  included: boolean
  hold: boolean
  issue: string
}
const currencyCode = (input: string) =>
  (
    ({ GHC: 'GHS', 'GH₵': 'GHS', '₵': 'GHS', '₦': 'NGN', '€': 'EUR', '£': 'GBP', $: 'USD' }) as Record<
      string,
      string
    >
  )[input.toUpperCase()] ?? input.toUpperCase()
const numericString = (text: string) =>
  /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(text) ? text.replaceAll(',', '') : text
function parseAmount(raw: string, base: string, currency: string) {
  const code = /^(GH₵|GHC|GHS|₵|₦|NGN|USD|EUR|GBP|€|£|\$)\s*/i.exec(raw)
  const incoming = currencyCode(currency)
  const embedded = currencyCode(code?.[1] ?? '')
  const unit = incoming && embedded && incoming !== embedded ? '' : incoming || embedded || 'GHS'
  const text = raw.slice(code?.[0].length ?? 0).trim()
  const variable = /\bvariable\b/i.test(text)
  const estimate = /\b(?:approx(?:imate(?:ly)?)?|est(?:imate(?:d)?)?)\b\.?|[~≈]/i
  const numeric = text
    .replace(estimate, '')
    .replace(/\bvariable\b/i, '')
    .trim()
  const percentage = /^(\d+(?:\.\d+)?)\s*%/.exec(text)
  const range = /^([\d.,]+)\s*(?:[-–—]|to)\s*([\d.,]+)$/i.exec(numeric)
  const basis: Basis = percentage
    ? 'Percentage'
    : range
      ? 'Range'
      : variable
        ? 'Variable'
        : !text || /^(?:\?+|unknown|n\/?a|tbd)$/i.test(text)
          ? 'Unknown'
          : estimate.test(text)
            ? 'Estimate'
            : 'Exact'
  return {
    currency: unit,
    defaultCurrency: !incoming && !embedded,
    basis,
    rate: percentage?.[1] ?? '',
    base: numericString(base),
    amount: percentage || basis === 'Unknown' ? '' : numericString(range?.[1] ?? numeric),
    upper: numericString(range?.[2] ?? ''),
  }
}
function schedule(
  per: string,
  due: string,
  today: string,
): Pick<ExpenseRow, 'repeat' | 'due' | 'anchor'> {
  const input = per
    .trim()
    .toLowerCase()
    .replace(/^(per |every )/, '')
  let repeat: Repeat | '' = intervals.find((i) => i.toLowerCase() === input) ?? ''
  if (!repeat) {
    const choices: Record<string, Repeat> = {
      day: 'Daily',
      week: 'Weekly',
      month: 'Monthly',
      quarter: 'Quarterly',
      year: 'Yearly',
      annually: 'Yearly',
      'one time': 'Once',
      'one-off': 'Once',
    }
    repeat = Object.hasOwn(choices, input)
      ? choices[input]
      : /^(?:per\b|each\b)|^(?:visit|trip|event)$/i.test(per)
        ? 'Per event'
        : ''
  }
  if (/^(?:month[- ]end|end of (?:the )?month|last day(?: of (?:the )?month)?)$/i.test(due))
    return { repeat: 'Month end', due: monthShift(today, 0, 31) }
  const ordinal = /^(\d{1,2})(?:st|th|nd|rd)?$/i.exec(due)
  if (
    ordinal &&
    Number(ordinal[1]) <= 31 &&
    Number(ordinal[1]) > 0 &&
    (!repeat || repeat === 'Monthly')
  ) {
    const anchor = Number(ordinal[1]),
      current = monthShift(today, 0, anchor)
    return { repeat: 'Monthly', due: current >= today ? current : monthShift(today, 1, anchor), anchor }
  }
  return { repeat, due: isDate(due) ? due : '' }
}
export function mapExpenses(sheet: ReturnType<typeof expenseSheet>, today = day()): ExpenseRow[] {
  const { mapping, header, data } = sheet
  if (mapping.name < 0 || mapping.amount < 0) throw Error('Match both Item and Amount before reviewing.')
  const used = Object.values(mapping).filter((n) => n >= 0)
  if (new Set(used).size !== used.length) throw Error('Use each column only once.')
  return data.map((cells, i) => {
    const get = (key: ExpenseKey) => cells[mapping[key]]?.trim() ?? ''
    const raw = get('amount'),
      per = get('per'),
      due = get('due'),
      sourceStatus = get('status')
    const date = get('date') || today
    const parsed = parseAmount(raw, get('base'), get('currency'))
    // A variable expiry does not set a deadline. Suggest a typical amount and
    // keep the row in draft until the reviewer chooses an actual schedule.
    if (/^variable$/i.test(due) && parsed.basis === 'Exact') parsed.basis = 'Variable'
    const description = [
      sourceStatus && 'Source status · ' + sourceStatus,
      raw && 'Source amount · ' + raw,
      parsed.defaultCurrency && 'Source currency · Not specified',
      per && 'Per · ' + per,
      due && 'Expires every · ' + due,
    ]
      .filter(Boolean)
      .join('\n')
    const issue =
      cells.length !== header.length
        ? 'Wrong column count. Check commas and quotation marks.'
        : description.length > 2000
          ? 'Source details exceed 2,000 characters.'
          : ''
    return {
      line: i + 1,
      name: get('name'),
      raw,
      description,
      sourceStatus,
      sourceDue: due,
      date,
      hold: !!sourceStatus && !/^(active|current|enabled|yes|true)$/i.test(sourceStatus),
      included: true,
      issue,
      ...parsed,
      ...schedule(per, due, today),
    }
  })
}
export type ImportReview = {
  reason: string
  status: 'Complete' | 'Draft' | 'Skipped' | 'Error'
  values?: Values
  schedule?: Schedule
}
export function expenseTemplate(catalog: Catalog, workspace: Workspace) {
  return catalog.templates.find(
    (t) => t.workspace === workspace && t.id === workspace + '-recurring' && !t.archived,
  )
}
type Check = (template: Template, values: Values, complete: boolean) => string
export function reviewExpenses(
  rows: ExpenseRow[],
  catalog: Catalog,
  template: Template,
  validate: Check,
): ImportReview[] {
  const seen = new Set(
    catalog.entries
      .filter((e) => !e.deleted && e.workspace === template.workspace && e.kind === 'record')
      .map((e) => e.name.trim().toLowerCase()),
  )
  return rows.map((r): ImportReview => {
    const error = (reason: string): ImportReview => ({ reason, status: 'Error' })
    if (!r.included) return { reason: 'Excluded', status: 'Skipped' }
    if (r.issue) return error(r.issue)
    const name = r.name.trim().toLowerCase()
    if (!name || name.length > 180) return error('Use an item name up to 180 characters.')
    if (seen.has(name)) return { reason: 'Duplicate name', status: 'Skipped' }
    if (!currencies.some((c) => c === r.currency)) return error('Check the currency.')
    if (!isDate(r.date)) return error('Check the expense date.')
    if (r.repeat !== 'Per event' && r.due && !isDate(r.due)) return error('Check the first due date.')
    const due =
      r.repeat === 'Per event'
        ? ''
        : r.repeat === 'Month end' && r.due
          ? monthShift(r.due, 0, 31)
          : r.due
    const input: Values = { date: r.date, currency: r.currency, basis: r.basis, due }
    if (r.basis === 'Percentage') {
      input.rate = r.rate
      input.base = r.base
    } else if (r.basis !== 'Unknown') {
      input.amount = r.amount
      if (r.basis === 'Range') input.upper = r.upper
    }
    for (const value of [input.amount, input.upper, input.rate, input.base]) {
      if (value && (!/^\d+(\.\d{1,2})?$/.test(String(value)) || Number(value) > 999999999.99))
        return error('Check the amount, rate or base. Use up to two decimal places.')
    }
    if (
      !['currency', 'basis', 'date', 'due', ...Object.keys(input)].every((key) =>
        template.fields.some((f) => f.id === key),
      )
    )
      return error('Required expense fields are missing from this template.')
    const values = computedValues(template, input)
    const invalid = validate(template, values, false)
    if (invalid) return error(invalid)
    const reason = r.hold
      ? 'On hold'
      : !r.repeat
        ? 'Choose how often this occurs'
        : !due && r.repeat !== 'Per event'
          ? /^variable$/i.test(r.sourceDue)
            ? 'Clarify the variable schedule'
            : /^n\/?a$/i.test(r.sourceDue)
              ? 'No expiry listed. Choose a follow-up.'
              : 'First due date needed'
          : validate(template, values, true)
    const schedule: Schedule = {
      source: r.repeat === 'Per event' ? 'event' : !r.repeat ? 'off' : 'due',
      date: due,
      lead: 7,
      repeat: r.repeat === 'Per event' || !r.repeat ? 'Once' : r.repeat,
      anchor: due ? (r.anchor ?? Number(due.slice(-2))) : undefined,
    }
    seen.add(name)
    return { reason, status: reason ? 'Draft' : 'Complete', values, schedule }
  })
}
export function expenseRecords(
  rows: ExpenseRow[],
  catalog: Catalog,
  template: Template,
  validate: Check,
): RecordItem[] {
  const reviews = reviewExpenses(rows, catalog, template, validate)
  return reviews.flatMap((review, i): RecordItem[] => {
    if (!review.values || !review.schedule || review.status === 'Error' || review.status === 'Skipped')
      return []
    return [
      {
        id: id(),
        kind: 'record',
        workspace: template.workspace,
        category: template.name,
        department: '',
        collections: [],
        attachments: [],
        name: rows[i].name.trim(),
        description: rows[i].description,
        modified: Date.now(),
        status: review.status,
        values: review.values,
        template,
        schedule: review.schedule,
      },
    ]
  })
}
