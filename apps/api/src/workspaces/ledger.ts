import {
  AmountBasis,
  BillingCycle,
  LedgerAction,
  Prisma,
} from '../generated/prisma/client.js';

import { Problem } from './problem.js';
import { nextDue } from './schedule.js';

// The tracker's billing rules, enforced on the server. A period is paid in
// one or more payments; it closes when the paid total reaches the bill or
// the rest is waived, and the schedule then moves one period ahead. A
// reversal undoes the latest entry and restores the schedule it moved.
// Mirrors apps/tracker/lib/finance.ts.

const D = Prisma.Decimal;
type Decimal = Prisma.Decimal;

export type LedgerEntry = {
  id: string;
  sequence: number;
  action: LedgerAction;
  amount: Decimal;
  actualAmount: Decimal | null;
  dueOn: Date | null;
  movedTo: Date | null;
  reversesId: string | null;
  cycleAtEntry: BillingCycle | null;
  originalAnchor: number | null;
  waivedAmount: Decimal | null;
};

export type Plan = {
  basis: AmountBasis;
  costAmount: Decimal;
  rate: Decimal | null;
  renewal: Date;
  cycle: BillingCycle;
  anchorDay: number;
  // Where a settled period moves the schedule, when not one cycle on (an
  // expense record's one-off, per-event and daily bills).
  advance?: (due: Date) => Date;
};

const same = (a: Date | null, b: Date | null) =>
  !!a && !!b && a.getTime() === b.getTime();
const failed = (detail: string, code = 'LEDGER_RULE') =>
  new Problem(409, code, detail);

export function effective(entries: LedgerEntry[]) {
  const reversed = new Set(entries.map((e) => e.reversesId).filter(Boolean));
  return [...entries]
    .sort((a, b) => a.sequence - b.sequence)
    .filter((e) => e.action !== LedgerAction.REVERSAL && !reversed.has(e.id));
}

export function openPeriod(plan: Plan, entries: LedgerEntry[]) {
  const list = effective(entries);
  const start = list.findLastIndex((e) => !!e.movedTo) + 1;
  return list
    .slice(start)
    .filter(
      (e) =>
        same(e.dueOn, plan.renewal) &&
        e.action === LedgerAction.PAYMENT &&
        !e.movedTo,
    );
}

export function charge(plan: Plan, entries: LedgerEntry[]): Decimal {
  return (
    openPeriod(plan, entries)[0]?.actualAmount ??
    (plan.basis === AmountBasis.UNKNOWN ? new D(0) : plan.costAmount)
  );
}

export function paidSoFar(plan: Plan, entries: LedgerEntry[]): Decimal {
  return openPeriod(plan, entries).reduce(
    (sum, e) => sum.add(e.amount),
    new D(0),
  );
}

// Half-up rounding to the currency's minor units, once per bill.
export function percentageCost(base: Decimal, rate: Decimal, digits: number) {
  return base
    .mul(rate)
    .div(100)
    .toDecimalPlaces(digits, Prisma.Decimal.ROUND_HALF_UP);
}

export type Settlement = {
  date: Date;
  amount: Decimal;
  actual?: Decimal;
  billBase?: Decimal;
  waive: boolean;
  note: string;
};

// Decides what one settlement records and where the schedule goes.
export function settle(
  plan: Plan,
  entries: LedgerEntry[],
  input: Settlement,
  today: Date,
  digits: number,
) {
  if (input.date > today)
    throw new Problem(422, 'VALIDATION_FAILED', 'Some fields need attention.', [
      { pointer: '/date', code: 'future' },
    ]);
  const partial = openPeriod(plan, entries).length > 0;
  const locked = partial || plan.basis === AmountBasis.EXACT;
  const actual = locked ? charge(plan, entries) : input.actual;
  if (!actual || actual.isNegative())
    throw new Problem(422, 'VALIDATION_FAILED', 'Some fields need attention.', [
      { pointer: '/actual', code: 'required' },
    ]);
  if (
    !locked &&
    plan.basis === AmountBasis.PERCENTAGE &&
    input.billBase &&
    !percentageCost(input.billBase, plan.rate ?? new D(0), digits).eq(actual)
  )
    throw new Problem(422, 'VALIDATION_FAILED', 'Some fields need attention.', [
      { pointer: '/actual', code: 'percentageMismatch' },
    ]);
  const left = actual.sub(paidSoFar(plan, entries));
  if (input.amount.isNegative() || (!input.waive && input.amount.lte(0)))
    throw new Problem(422, 'VALIDATION_FAILED', 'Some fields need attention.', [
      { pointer: '/amount', code: 'positive' },
    ]);
  if (input.waive && (!input.amount.isZero() || !input.note.trim()))
    throw new Problem(422, 'VALIDATION_FAILED', 'Some fields need attention.', [
      { pointer: '/note', code: 'waiverReason' },
    ]);
  if (input.amount.gt(left))
    throw failed(
      'The payment exceeds the outstanding balance.',
      'EXCEEDS_BALANCE',
    );
  const closes = input.waive || input.amount.eq(left);
  const movedTo = closes
    ? plan.advance
      ? plan.advance(plan.renewal)
      : nextDue(plan.renewal, plan.cycle, plan.anchorDay)
    : null;
  return {
    action: input.waive ? LedgerAction.WAIVER : LedgerAction.PAYMENT,
    actualAmount: actual,
    waivedAmount: input.waive ? left : null,
    dueOn: plan.renewal,
    movedTo,
    cycleAtEntry: plan.cycle,
    originalAnchor: plan.anchorDay,
    billBase:
      plan.basis === AmountBasis.PERCENTAGE && input.billBase && !locked
        ? input.billBase
        : null,
    billRate:
      plan.basis === AmountBasis.PERCENTAGE && input.billBase && !locked
        ? plan.rate
        : null,
    nextRenewal: movedTo ?? plan.renewal,
  };
}

// Checks that `target` is the latest effective entry and returns the
// schedule to restore.
export function reversal(plan: Plan, entries: LedgerEntry[], targetId: string) {
  const latest = effective(entries).at(-1);
  if (!latest || latest.id !== targetId)
    throw failed(
      'Reverse the most recent outstanding entry first.',
      'NOT_LATEST',
    );
  if (
    latest.dueOn &&
    latest.movedTo &&
    (!same(plan.renewal, latest.movedTo) || plan.cycle !== latest.cycleAtEntry)
  )
    throw failed(
      'Restore the billing interval and scheduled date shown for this payment before reversing it.',
      'SCHEDULE_CHANGED',
    );
  return {
    renewal: latest.dueOn ?? plan.renewal,
    anchorDay: latest.originalAnchor ?? plan.anchorDay,
    entry: latest,
  };
}

// Today's date in a time zone, as a DATE value.
export function today(timeZone: string, now = new Date()) {
  let key: string;
  try {
    key = new Intl.DateTimeFormat('en-CA', { timeZone }).format(now);
  } catch {
    key = now.toISOString().slice(0, 10);
  }
  return new Date(`${key}T00:00:00.000Z`);
}
