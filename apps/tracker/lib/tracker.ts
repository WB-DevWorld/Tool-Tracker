import type { Workspace } from './types.ts'
export type Money = 'GHS' | 'USD' | 'EUR' | 'GBP' | 'NGN'
export const currencies: Money[] = ['GHS', 'USD', 'EUR', 'GBP', 'NGN']
// The server files every item under a category. One left blank is Other.
export const categoryOf = (category: string) => category.trim() || 'Other'
// Text as people search for it: without accents and capitals.
const plain = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
const joined = (text: string) => text.replace(/[\s_'’-]+/g, '')
// Every word is in the text, in any order, or the text writes the same thing
// with other spaces or hyphens: "e commerce" finds "E-commerce".
export function matches(text: string, query: string) {
  const all = plain(text),
    asked = plain(query).trim()
  return (
    asked.split(/\s+/).every((word) => all.includes(word)) ||
    (joined(asked).length > 2 && joined(all).includes(joined(asked)))
  )
}
// One spelling for one name: "design" joins the "Design" already in use.
export function sameSpelling(value: string, used: (string | undefined)[]) {
  const key = joined(plain(value))
  return (key && used.find((name) => name && joined(plain(name)) === key)?.trim()) || value
}
// People type canva.com, not https://canva.com.
export const webAddress = (value: string) =>
  /^[^\s:/?#@]+\.[^\s:/?#@]+([/?#]\S*)?$/.test(value.trim()) ? 'https://' + value.trim() : value.trim()
export type Field = import('./fields.ts').FieldExtras & {
  id: string
  label: string
  kind:
    | 'text'
    | 'textarea'
    | 'email'
    | 'time'
    | 'tel'
    | 'url'
    | 'number'
    | 'date'
    | 'checkbox'
    | 'choice'
    | 'group'
    | 'money'
    | 'percent'
    | 'calculation'
    | 'link'
    | 'file'
  required?: boolean
  options?: string[]
  children?: Field[]
}
export type Template = {
  featured?: string[]
  archived?: boolean
  localOnly?: boolean
  id: string
  workspace: Workspace
  name: string
  version: number
  fields: Field[]
}
export type Scalar = string | boolean
export type Values = Record<string, Scalar | Record<string, Scalar>[]>
export type Base = {
  created?: number
  departments?: string[]
  assignee?: string
  // Assignment changes, kept so earlier attribution stays readable after a handover.
  handovers?: import('./team.ts').Handover[]
  branch?: string
  pins?: Record<string, string>
  relatedId?: string
  id: string
  workspace: Workspace
  name: string
  description: string
  category: string
  department: string
  collections: string[]
  attachments: string[]
  favorite?: boolean
  modified: number
  deleted?: number
}
export type Tool = Base & {
  kind: 'tool'
  website: string
  access: 'Free' | 'Licensed' | 'Subscription'
  status: 'Active' | 'Inactive'
}
export type Payment = import('./finance.ts').FinancePayment & {
  currency?: Money
  id: string
  date: string
  amount: number
  note?: string
}
export type Subscription = Base &
  import('./finance.ts').FinancePlan &
  import('./deadlines.ts').Deadlines & {
    anchorDay?: number
    kind: 'subscription'
    toolId?: string
    status: 'Active' | 'Paused' | 'Cancelled'
    cost: number
    currency: Money
    cycle: 'Monthly' | 'Yearly' | 'Quarterly' | 'Weekly'
    renewal: string
    plan: string
    seats: number
    payments: Payment[]
  }
export type RecordItem = Base &
  import('./team.ts').WorkflowRecord &
  import('./schedule.ts').ScheduledRecord & {
    expenseLedger?: Subscription
    kind: 'record'
    template: Template
    values: Values
    status: 'Draft' | 'Complete'
  }
export type Entry = Tool | Subscription | RecordItem
export type Collection = import('./team.ts').CommunityCollection & {
  id: string
  workspace: Workspace
  name: string
  color: string
  shared?: boolean
  shareId?: string
}
export type Catalog = {
  team?: import('./team.ts').TeamState
  entries: Entry[]
  collections: Collection[]
  templates: Template[]
}
export function money(amount: number, currency: Money = 'GHS') {
  return (
    currency +
    ' ' +
    amount.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  )
}
export function day(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}
export function shift(offset: number) {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return day(d)
}
export function monthly(s: Subscription) {
  return s.cost * { Monthly: 1, Quarterly: 1 / 3, Yearly: 1 / 12, Weekly: 52 / 12 }[s.cycle]
}
export function advance(s: Subscription) {
  const d = new Date(s.renewal + 'T12:00:00')
  if (s.expenseCadence === 'Once' || s.expenseCadence === 'Per event') return s.renewal
  if (s.expenseCadence === 'Daily') d.setDate(d.getDate() + 1)
  else if (s.cycle === 'Weekly') d.setDate(d.getDate() + 7)
  else {
    const origin = s.anchorDay || d.getDate()
    d.setDate(1)
    d.setMonth(d.getMonth() + { Monthly: 1, Quarterly: 3, Yearly: 12 }[s.cycle])
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
    d.setDate(Math.min(origin, last))
  }
  return day(d)
}
