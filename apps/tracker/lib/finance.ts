import { day, advance, money, type Subscription, type Payment } from './tracker.ts'
import { moveCancelBy } from './deadlines.ts'
import { id } from './types.ts'

export const amountTypes = ['Exact', 'Estimate', 'Variable', 'Range', 'Unknown', 'Percentage'] as const
export type AmountBasis = (typeof amountTypes)[number]
export type FinancePlan = {
  expenseCadence?: import('./schedule.ts').Schedule['repeat'] | 'Per event'
  basis?: AmountBasis
  upper?: number
  rate?: number
  baseAmount?: number
}
export type Receipt = { file: string; version: string; name: string }
export type FinancePayment = {
  billBase?: number
  billRate?: number
  receipt?: Receipt
  action?: 'Payment' | 'Waiver' | 'Reversal'
  dueOn?: string
  actual?: number
  enteredAt?: number
  waived?: number
  reversalOf?: string
  movedTo?: string
  originalAnchor?: number
  cycleAtEntry?: Subscription['cycle']
  planLabel?: string
  planName?: string
}

const limit = 999_999_999.99
const cents = (n: number) => Math.round(n * 100)
function validAmount(n: number) {
  return Number.isFinite(n) && n >= 0 && n <= limit && n === cents(n) / 100
}
function parseAmount(input: string, label: string) {
  const n = Number(input)
  if (!input.trim() || !validAmount(n))
    throw new Error('Enter a nonnegative ' + label + ' with up to two decimal places.')
  return n
}

// Round once per invoice, half-up, using integer cents and hundredths of a percent.
export function percentageCost(base: number, rate: number) {
  if (!validAmount(base) || !validAmount(rate) || rate <= 0 || rate > 100)
    throw new Error('Enter a valid base amount and a rate from 0.01% to 100%.')
  return Number((BigInt(cents(base)) * BigInt(cents(rate)) + 5000n) / 10000n) / 100
}

export function readTerms(data: FormData, cost: number, prior?: Subscription): Partial<Subscription> {
  const get = (k: string) => String(data.get(k) ?? '').trim()
  const basis = (get('basis') || 'Exact') as AmountBasis
  if (!amountTypes.includes(basis)) throw new Error('Choose an amount type.')
  if (!validAmount(cost)) throw new Error('Check the amount. Use up to two decimal places.')
  if (prior && hasPartial(prior) && (get('renewal') !== prior.renewal || get('cycle') !== prior.cycle))
    throw new Error('Settle or reverse the partial payment before changing the due date or interval.')
  const upper = basis === 'Range' ? parseAmount(get('upper'), 'maximum') : undefined
  if (upper !== undefined && upper < cost) throw new Error('The maximum cannot be below the minimum.')
  const rate = basis === 'Percentage' ? parseAmount(get('rate'), 'percentage') : undefined
  const baseAmount = basis === 'Percentage' ? cost : undefined
  const forecast = basis === 'Unknown' ? 0 : rate !== undefined ? percentageCost(cost, rate) : cost
  return { basis, upper, rate, baseAmount, cost: forecast }
}

export function paymentHistory(s: Subscription): boolean {
  return s.payments.length > 0
}

// A reversal is a new signed line in the original reporting month. The time
// it was entered is retained separately. Archived plans keep the same ledger.
export function paymentTotal(_s: Subscription, p: Payment): number {
  if (p.action === 'Waiver') return 0
  return p.action === 'Reversal' ? -Math.abs(p.amount) : p.amount
}
function effectiveEntries(s: Subscription): Payment[] {
  const reversed = new Set(s.payments.map((p) => p.reversalOf).filter(Boolean))
  return s.payments.filter((p) => p.action !== 'Reversal' && !reversed.has(p.id))
}
function openPeriod(s: Subscription): Payment[] {
  const entries = effectiveEntries(s)
  // Separate recurring per-event bills even if several are paid on the same day.
  const start = entries.findLastIndex((p) => !!p.movedTo) + 1
  return entries
    .slice(start)
    .filter((p) => p.dueOn === s.renewal && p.action === 'Payment' && !p.movedTo)
}
export function hasPartial(s: Subscription): boolean {
  return openPeriod(s).length > 0
}
export function charge(s: Subscription): number {
  return openPeriod(s)[0]?.actual ?? (s.basis === 'Unknown' ? 0 : s.cost)
}
export function paidSoFar(s: Subscription): number {
  return openPeriod(s).reduce((n, p) => n + cents(p.amount), 0) / 100
}
export function balance(s: Subscription): number {
  return Math.max(0, cents(charge(s)) - cents(paidSoFar(s))) / 100
}
export function chargeLabel(s: Subscription): string {
  const label = (n: number) => money(n, s.currency)
  if (hasPartial(s)) return label(balance(s)) + ' left'
  if (s.basis === 'Range')
    return (
      label(s.cost) + '–' + (s.upper ?? s.cost).toLocaleString('en-GB', { minimumFractionDigits: 2 })
    )
  if (s.basis === 'Unknown' || (s.basis === 'Variable' && !s.cost)) return 'Amount pending'
  if (s.basis === 'Percentage') return label(s.cost) + ' (' + s.rate + '%)'
  if (s.basis === 'Estimate' || s.basis === 'Variable') return 'Est. ' + label(s.cost)
  return label(s.cost)
}

export type Settlement = {
  billBase?: number
  receipt?: Receipt
  date: string
  amount: number
  note?: string
  actual?: number
  waive?: boolean
}
export function settle(s: Subscription, entry: Settlement): Subscription {
  if (s.status !== 'Active' || s.deleted) throw new Error('Only an active plan can accept a payment.')
  const { date, amount, waive } = entry
  const parsed = new Date(date + 'T12:00:00')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || day(parsed) !== date || date > day())
    throw new Error('Enter a valid date up to today.')
  const locked = hasPartial(s) || (s.basis ?? 'Exact') === 'Exact'
  const actual = locked ? charge(s) : entry.actual
  if (actual === undefined || !validAmount(actual))
    throw new Error('Enter the actual bill for this period.')
  if (
    !locked &&
    s.basis === 'Percentage' &&
    entry.billBase !== undefined &&
    percentageCost(entry.billBase, s.rate ?? 0) !== actual
  )
    throw new Error('The amount does not match the percentage and base for this period.')
  const left = cents(actual) - cents(paidSoFar(s))
  if (!validAmount(amount) || (!waive && amount <= 0))
    throw new Error('Enter a positive payment or choose to waive this period.')
  if (waive && (amount !== 0 || !entry.note?.trim()))
    throw new Error('Enter a reason to waive the remaining balance.')
  if (cents(amount) > left) throw new Error('The payment exceeds the outstanding balance.')
  const anchor = s.anchorDay || Number(s.renewal.slice(-2))
  const next = waive || cents(amount) === left ? advance({ ...s, anchorDay: anchor }) : undefined
  if (
    next &&
    !['Once', 'Per event'].includes(s.expenseCadence || '') &&
    (!/^\d{4}-\d{2}-\d{2}$/.test(next) || next <= s.renewal)
  )
    throw new Error('The next renewal would exceed the supported date range.')
  const now = Date.now()
  const p: Payment = {
    id: id(),
    date,
    amount,
    actual,
    currency: s.currency,
    note: entry.note?.trim(),
    receipt: entry.receipt && { ...entry.receipt },
    ...(s.basis === 'Percentage' && entry.billBase !== undefined && !locked
      ? { billBase: entry.billBase, billRate: s.rate }
      : {}),
    action: waive ? 'Waiver' : 'Payment',
    dueOn: s.renewal,
    movedTo: next,
    waived: waive ? left / 100 : undefined,
    cycleAtEntry: s.cycle,
    originalAnchor: anchor,
    enteredAt: now,
    planName: s.name,
    planLabel: s.plan,
  }
  return {
    ...s,
    anchorDay: anchor,
    modified: now,
    renewal: next ?? s.renewal,
    ...(s.cancelBy && next ? { cancelBy: moveCancelBy(s.cancelBy, s.renewal, next) } : {}),
    payments: [...s.payments, p],
  }
}

export function latestEntry(s: Subscription): Payment | undefined {
  return effectiveEntries(s).at(-1)
}
export function reverseEntry(s: Subscription, key: string, reason: string): Subscription {
  const p = latestEntry(s)
  if (!p || p.id !== key) throw new Error('Reverse the most recent outstanding entry first.')
  if (!reason.trim()) throw new Error('Explain the correction so it stays in the history.')
  const now = Date.now()
  const line: Payment = {
    ...p,
    id: id(),
    enteredAt: now,
    note: reason.trim(),
    action: 'Reversal',
    reversalOf: p.id,
    movedTo: undefined,
    amount: p.amount === 0 ? 0 : -Math.abs(p.amount),
    waived: p.waived ? -p.waived : undefined,
  }
  // Do not silently overwrite a later manual edit to the schedule.
  if (p.dueOn && p.movedTo && (s.renewal !== p.movedTo || s.cycle !== p.cycleAtEntry))
    throw new Error(
      'Restore the billing interval and scheduled date shown for this payment before reversing it.',
    )
  return {
    ...s,
    modified: now,
    payments: [...s.payments, line],
    renewal: p.dueOn ?? s.renewal,
    ...(s.cancelBy && p.dueOn ? { cancelBy: moveCancelBy(s.cancelBy, s.renewal, p.dueOn) } : {}),
    anchorDay: p.originalAnchor ?? s.anchorDay,
  }
}

export function historyCSV(plans: Subscription[]): string {
  const records: (string | number | undefined)[][] = [
    [
      'Plan ID',
      'Name',
      'Plan',
      'Status',
      'Entry ID',
      'Type',
      'Period due',
      'Payment date',
      'Currency',
      'Bill',
      'Cash',
      'Waived',
      'Note',
      'Reverses',
      'Entered at',
      'Receipt',
      'File ID',
      'Version ID',
      'Period base',
      'Rate (%)',
    ],
  ]
  for (const s of plans)
    for (const p of s.payments) {
      records.push([
        s.id,
        p.planName ?? s.name,
        p.planLabel ?? s.plan,
        s.deleted ? 'Archived' : s.status,
        p.id,
        p.action ?? 'Payment',
        p.dueOn,
        p.date,
        p.currency ?? s.currency,
        p.actual?.toFixed(2),
        paymentTotal(s, p),
        p.waived,
        p.note,
        p.reversalOf,
        p.enteredAt ? new Date(p.enteredAt).toISOString() : undefined,
        p.receipt?.name,
        p.receipt?.file,
        p.receipt?.version,
        p.billBase,
        p.billRate,
      ])
    }
  const quote = (v: string | number | undefined) => {
    if (typeof v === 'number') return v.toFixed(2)
    const raw = v ?? ''
    return '"' + (/^\s*[=+@-]/.test(raw) ? "'" : '') + raw.replaceAll('"', '""') + '"'
  }
  return records.map((row) => row.map(quote).join(',')).join('\r\n')
}
