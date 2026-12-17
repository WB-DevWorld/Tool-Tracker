import { day, type Money, type RecordItem, type Catalog, type Payment } from './tracker.ts'
import type { Workspace } from './types.ts'
import { reviewState, visibleToMember } from './team.ts'
import {
  activeRecord,
  isDate,
  monthShift,
  occurrencesInRange,
  plusDays,
  scheduleOf,
} from './schedule.ts'
import { balance, hasPartial, paymentTotal, percentageCost } from './finance.ts'
import { isExpense } from './obligations.ts'

type Quote = { low?: number; high?: number }
export type ExpenseLine = Quote & {
  record: RecordItem
  status: string
  date: string
  basis: string
  timing: string
  payment?: Payment
  projected?: boolean
}
const parseNumber = (value: unknown) => {
  if (typeof value !== 'string' || !value.trim()) return undefined
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : undefined
}
export function expenseQuote(record: RecordItem): Quote {
  const v = record.values
  if (v.basis === 'Unknown') return {}
  if (v.basis === 'Percentage') {
    const base = parseNumber(v.base),
      rate = parseNumber(v.rate)
    if (base === undefined || rate === undefined) return {}
    try {
      const amount = percentageCost(base, rate)
      return { low: amount, high: amount }
    } catch {
      return {}
    }
  }
  const low = parseNumber(v.amount)
  if (low === undefined) return {}
  const high = v.basis === 'Range' ? parseNumber(v.upper) : low
  if (high === undefined || high < low) return {}
  return { low, high }
}
const sum = (list: ExpenseLine[], side: 'low' | 'high' = 'low') =>
  list.reduce((n, line) => n + Math.round((line[side] ?? 0) * 100), 0) / 100
export function expenseReport(
  catalog: Catalog,
  workspace: Workspace,
  month: string,
  currency: Money,
  today = day(),
) {
  const start = month + '-01'
  if (!isDate(start)) throw Error('Choose a valid report month.')
  const to = plusDays(monthShift(start, 1), -1)
  const register: ExpenseLine[] = [],
    due: ExpenseLine[] = [],
    overdue: ExpenseLine[] = [],
    cash: ExpenseLine[] = []
  for (const r of catalog.entries) {
    if (
      r.kind !== 'record' ||
      r.workspace !== workspace ||
      !visibleToMember(catalog, r) ||
      !isExpense(r)
    )
      continue
    const s = scheduleOf(r)
    const timing = s.source === 'event' ? 'Per event' : s.source === 'off' ? 'Unscheduled' : s.repeat
    const ledger = r.expenseLedger
    const review = reviewState(r)
    const eligible =
      activeRecord(r) && !s.closed && s.source !== 'event' && s.source !== 'off' && isDate(s.date)
    const basis =
      r.values.basis === 'Percentage' && r.values.rate
        ? String(r.values.rate) + '% of base'
        : String(r.values.basis || 'Amount pending')
    const row = { record: r, basis, timing }
    // Cash belongs to its transaction month. A reversal offsets the original line in that same month.
    if (ledger) {
      const reversed = new Set(ledger.payments.map((p) => p.reversalOf).filter(Boolean))
      for (const p of ledger.payments) {
        if ((p.currency ?? ledger.currency) !== currency || p.date < start || p.date > to) continue
        const amount = paymentTotal(ledger, p)
        const status = reversed.has(p.id)
          ? 'Reversed'
          : p.action === 'Waiver'
            ? 'Waived'
            : p.action === 'Reversal'
              ? 'Reversal'
              : !p.movedTo && p.dueOn
                ? 'Partial'
                : 'Paid'
        cash.push({ ...row, date: p.date, status, low: amount, high: amount, payment: p })
      }
    }
    if (r.deleted || r.values.currency !== currency) continue
    const quote = expenseQuote(r)
    const partial = !!ledger && ledger.currency === currency && hasPartial(ledger)
    const open = partial ? { low: balance(ledger), high: balance(ledger) } : quote
    const status =
      r.status === 'Draft'
        ? 'Draft'
        : review === 'Submitted' || review === 'Returned'
          ? review
          : s.closed
            ? 'Closed'
            : partial
              ? 'Part paid'
              : !eligible
                ? timing === 'Per event'
                  ? 'Per event'
                  : 'No date'
                : s.date < today
                  ? 'Overdue'
                  : s.date === today
                    ? 'Due today'
                    : 'Upcoming'
    const line = { ...row, ...open, status, date: eligible ? s.date : '' }
    register.push(line)
    if (!eligible) continue
    if (s.date < today) overdue.push(line)
    // Only current bills are actionable. Later scheduled dates use the record quote,
    // never the outstanding balance from this period.
    const dates = occurrencesInRange(
      [{ entry: r, date: s.date, title: r.name, detail: timing }],
      start,
      to,
      true,
    )
    for (const item of dates) {
      due.push(
        item.projected
          ? { ...row, ...quote, date: item.date, projected: true, status: 'Projected' }
          : line,
      )
    }
  }
  function byDate(a: ExpenseLine, b: ExpenseLine) {
    return (a.date || 'z').localeCompare(b.date || 'z') || a.record.name.localeCompare(b.record.name)
  }
  register.sort(byDate)
  due.sort(byDate)
  overdue.sort(byDate)
  cash.sort((a, b) => byDate(b, a))
  return {
    register,
    due,
    overdue,
    cash,
    minimum: sum(due),
    maximum: sum(due, 'high'),
    unknown: due.filter((x) => x.low === undefined).length,
    paid: sum(cash),
    overdueAmount: sum(overdue),
    projected: due.filter((x) => x.projected).length,
  }
}
export function expenseCSV(lines: ExpenseLine[], currency: Money) {
  const rows: (string | number | undefined)[][] = [
    [
      'Expense',
      'Branch',
      'Department',
      'Owner',
      'Review',
      'Frequency',
      'Amount type',
      'Status',
      'Date',
      'Currency',
      'Amount',
      'Upper amount',
      'Due date on payment',
      'Waived amount',
      'Note',
      'Receipt',
      'File version',
      'Record ID',
      'Entry ID',
    ],
  ]
  for (const { record: r, date, basis, timing, status, low, high, payment: p } of lines) {
    rows.push([
      p?.planName ?? r.name,
      r.branch,
      r.department,
      r.assignee,
      r.deleted ? 'Archived' : reviewState(r),
      timing,
      basis,
      status,
      date,
      currency,
      low,
      high,
      p?.dueOn,
      p?.waived,
      p?.note,
      p?.receipt?.name,
      p?.receipt?.version,
      r.id,
      p?.id,
    ])
  }
  const wrap = (v: string | number | undefined) => {
    if (typeof v === 'number') return v.toFixed(2)
    const text = v ?? ''
    return '"' + (/^\s*[-=+@]/.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"'
  }
  return rows.map((row) => row.map(wrap).join(',')).join('\r\n')
}
