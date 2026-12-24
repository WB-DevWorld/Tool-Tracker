import {
  currencies,
  day,
  type RecordItem,
  type Entry,
  type Money,
  type Subscription,
  type Catalog,
  type Template,
  type Values,
} from './tracker.ts'
import { amountTypes, type AmountBasis, hasPartial, latestEntry, percentageCost } from './finance.ts'
import { enabled } from './features.ts'
import { activeRecord, scheduleOf, isDate, putSchedule } from './schedule.ts'
import { canEdit, identity, reviewState, visibleToMember } from './team.ts'

// Use the financial engine for an expense without creating a phantom software subscription.
export function isExpense(row: RecordItem) {
  const keys = new Set(row.template.fields.map((f) => f.id))
  return ['basis', 'currency', 'amount'].every((k) => keys.has(k))
}
// What a new record starts with: an expense is usually an exact amount, dated
// today, in the currency the person works in. Without a currency it would be
// missing from the Expenses list, which shows one currency at a time.
export function startingValues(template: Template | undefined, currency: Money): Values {
  if (!template || !['basis', 'currency', 'amount'].every((k) => template.fields.some((f) => f.id === k)))
    return {}
  const offers = (key: string, value: string) =>
    template.fields.some((f) => f.id === key && f.kind === 'choice' && f.options?.includes(value))
  return {
    ...(offers('currency', currency) ? { currency } : {}),
    ...(offers('basis', 'Exact') ? { basis: 'Exact' } : {}),
    ...(template.fields.some((f) => f.id === 'date' && f.kind === 'date') ? { date: day() } : {}),
  }
}
export function canLog(c: Catalog, row: Entry) {
  if (row.deleted) return false
  if (canEdit(c, row)) return true
  if (
    row.kind !== 'record' ||
    reviewState(row) !== 'Approved' ||
    row.deleted ||
    !visibleToMember(c, row)
  )
    return false
  const user = identity(c)
  return user.role === 'Supervisor' || (user.role === 'Staff' && user.name === row.assignee)
}
export function ledgerRows(rows: Entry[]): Subscription[] {
  return rows.flatMap((row) =>
    row.kind === 'subscription'
      ? [row]
      : row.kind === 'record' && row.expenseLedger
        ? [{ ...row.expenseLedger, deleted: row.deleted }]
        : [],
  )
}
export function expensePlan(row: RecordItem): Subscription {
  const schedule = scheduleOf(row)
  const previous = row.expenseLedger
  const v = row.values
  const source = String(v.basis) as AmountBasis
  const basis = amountTypes.includes(source) ? source : 'Unknown'
  const currency = currencies.includes(v.currency as Money) ? (v.currency as Money) : 'GHS'
  const rate = Number(v.rate) || 0,
    baseAmount = Number(v.base) || 0
  let cost = Number(v.amount) || 0
  if (basis === 'Percentage') {
    try {
      cost = percentageCost(baseAmount, rate)
    } catch {
      cost = Number(v.calculated) || 0
    }
  }
  if (basis === 'Unknown') cost = 0
  const cadence =
    schedule.source === 'event'
      ? 'Per event'
      : schedule.source === 'off' || !isDate(schedule.date)
        ? 'Once'
        : schedule.repeat
  const cycle =
    cadence === 'Yearly' || cadence === 'Quarterly' || cadence === 'Weekly' ? cadence : 'Monthly'
  const renewal =
    isDate(schedule.date) && schedule.source !== 'off' && schedule.source !== 'event'
      ? schedule.date
      : previous?.renewal || day()
  return {
    id: 'expense-' + row.id,
    relatedId: row.id,
    workspace: row.workspace,
    name: row.name,
    description: '',
    department: row.department,
    category: row.category,
    branch: row.branch,
    assignee: row.assignee,
    collections: [],
    attachments: [],
    modified: row.modified,
    deleted: row.deleted,
    kind: 'subscription',
    plan: 'Expense',
    status: 'Active',
    seats: 1,
    cycle,
    currency,
    basis,
    cost,
    upper: basis === 'Range' ? Number(v.upper) : undefined,
    rate: basis === 'Percentage' ? rate : undefined,
    baseAmount: basis === 'Percentage' ? baseAmount : undefined,
    expenseCadence: cadence,
    renewal,
    anchorDay: cadence === 'Month end' ? 31 : schedule.anchor || Number(renewal.slice(-2)),
    payments: previous?.payments ?? [],
  }
}
// Payments need the Expenses view, which a build may leave off
// (lib/features.ts).
export function canPayExpense(row: RecordItem) {
  return (
    enabled.view('expenses') &&
    isExpense(row) &&
    activeRecord(row) &&
    !scheduleOf(row).closed &&
    currencies.includes(row.values.currency as Money) &&
    amountTypes.includes(row.values.basis as AmountBasis)
  )
}
export function validateExpenseEdit(before: RecordItem, after: RecordItem) {
  if (!before.expenseLedger?.payments.length) return
  if (!isExpense(after) || after.values.currency !== before.expenseLedger.currency)
    throw Error(
      'Preserve the expense form and currency once payments exist. Create a separate record to change currency.',
    )
  if (hasPartial(before.expenseLedger)) {
    const a = scheduleOf(before),
      b = scheduleOf(after)
    if (
      a.source !== b.source ||
      a.date !== b.date ||
      a.repeat !== b.repeat ||
      after.status !== before.status
    )
      throw Error('Settle or reverse the partial payment before changing the schedule or status.')
  }
}
export function applyExpenseLedger(row: RecordItem, ledger: Subscription): RecordItem {
  const s = scheduleOf(row)
  const before = expensePlan(row),
    p = ledger.payments.at(-1)
  if (
    !p ||
    ledger.expenseCadence !== before.expenseCadence ||
    ledger.basis !== before.basis ||
    (p.action !== 'Reversal' &&
      (p.dueOn !== before.renewal ||
        ledger.cost !== before.cost ||
        ledger.upper !== before.upper ||
        ledger.baseAmount !== before.baseAmount ||
        ledger.rate !== before.rate)) ||
    ledger.relatedId !== row.id ||
    ledger.workspace !== row.workspace ||
    ledger.currency !== before.currency ||
    ledger.payments.length !== before.payments.length + 1 ||
    JSON.stringify(ledger.payments.slice(0, -1)) !== JSON.stringify(before.payments)
  )
    throw Error('This expense changed. Reopen it and review its history.')
  if (
    !(p.action === 'Reversal'
      ? isExpense(row) && activeRecord(row) && !!p.reversalOf && p.reversalOf === latestEntry(before)?.id
      : canPayExpense(row))
  )
    throw Error('This bill is unavailable or has already closed.')
  const dated = isDate(s.date) && !['event', 'off'].includes(s.source)
  const moved = !!p.movedTo || p.action === 'Reversal'
  const date = dated && moved ? ledger.renewal : s.date
  const closed = p.action !== 'Reversal' && !!p.movedTo && ledger.expenseCadence === 'Once'
  const next = { ...s, date, closed, anchor: ledger.anchorDay, snooze: moved ? undefined : s.snooze }
  const values =
    dated && s.source !== 'manual' && reviewState(row) !== 'Approved'
      ? { ...row.values, [s.source]: date }
      : row.values
  return { ...row, ...putSchedule(row, next), values, modified: Date.now(), expenseLedger: ledger }
}
