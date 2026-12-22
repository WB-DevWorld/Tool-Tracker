import {
  AmountBasis,
  BillingCycle,
  LedgerAction,
  Prisma,
  RecordStatus,
  ReviewState,
} from '../generated/prisma/client.js';

import {
  CURRENCIES,
  type Definition,
  type FieldDef,
  type Values,
  visible,
} from './definitions.js';
import { type FollowUp, INTERVALS, validDate } from './followups.js';
import {
  type LedgerEntry,
  type Plan,
  openPeriod,
  percentageCost,
  today,
} from './ledger.js';
import { ledgerSelect } from './payments.service.js';

// An expense record's bill, worked out from its values and follow-up the way
// the tracker's expensePlan does (apps/tracker/lib/obligations.ts), so that
// payments against a record follow the same rules as a subscription's.

const D = Prisma.Decimal;
type Decimal = Prisma.Decimal;
type RecordRow = Prisma.WorkspaceRecordGetPayload<object>;

const BASES: Record<string, AmountBasis> = {
  Exact: AmountBasis.EXACT,
  Estimate: AmountBasis.ESTIMATE,
  Variable: AmountBasis.VARIABLE,
  Range: AmountBasis.RANGE,
  Unknown: AmountBasis.UNKNOWN,
  Percentage: AmountBasis.PERCENTAGE,
};

export type ExpenseRecord = {
  values: unknown;
  followUp: unknown;
  progress: unknown;
  status: RecordStatus;
  review: ReviewState;
  archivedAt: Date | null;
};

const day = (date: Date) => date.toISOString().slice(0, 10);
const asDate = (value: string) => new Date(`${value}T00:00:00.000Z`);

// The starter expense form: a currency, an amount type and an amount.
export function isExpense(definition: Definition) {
  const ids = new Set(definition.map((f) => f.id));
  return ['basis', 'currency', 'amount'].every((id) => ids.has(id));
}

// The tracker's dateChoice: the date field that drives the follow-up.
export function dateChoice(definition: Definition, values: Values) {
  const dates = definition.filter(
    (f): f is FieldDef => f.kind === 'date' && visible(f, values),
  );
  return (
    dates.find((f) => f.due)?.id ??
    dates.find(
      (f) =>
        /^(next|due|expiry|expires|renewal)$/i.test(f.id) ||
        /\b(next|due|expiration|expiry|expires|renewal|renew|deadline|follow.up)\b/i.test(
          f.label,
        ),
    )?.id ??
    'off'
  );
}

// The tracker's scheduleOf: progress beside an approval, else the saved
// follow-up, else one worked out from the values.
export function scheduleOf(
  record: ExpenseRecord,
  definition: Definition,
  recurring: boolean,
): FollowUp {
  if (record.progress) return record.progress as FollowUp;
  if (record.followUp) return record.followUp as FollowUp;
  const values = record.values as Values;
  const source =
    values.interval === 'Per visit' ? 'event' : dateChoice(definition, values);
  const value = values[source];
  return {
    source,
    date: typeof value === 'string' && validDate(value) ? value : '',
    lead: 7,
    repeat:
      INTERVALS.find((x) => x === values.interval) ??
      (recurring ? 'Monthly' : 'Once'),
  };
}

// The tracker's activeRecord: complete, in use and not waiting on approval.
export function activeRecord(record: ExpenseRecord) {
  return (
    !record.archivedAt &&
    record.status === RecordStatus.COMPLETE &&
    record.review !== ReviewState.SUBMITTED &&
    record.review !== ReviewState.RETURNED
  );
}

const number = (value: unknown): Decimal => {
  if (typeof value !== 'string' || !/^-?\d+(\.\d+)?$/.test(value.trim()))
    return new D(0);
  return new D(value.trim());
};

// Where an undated bill stands: the latest line's date, as the tracker keeps
// it on its ledger. A reversal returns to the period it undid.
export function ledgerRenewal(entries: LedgerEntry[]) {
  const last = [...entries].sort((a, b) => a.sequence - b.sequence).at(-1);
  if (!last) return undefined;
  return last.action === LedgerAction.REVERSAL
    ? (last.dueOn ?? undefined)
    : (last.movedTo ?? last.dueOn ?? undefined);
}

export type Bill = {
  plan: Plan;
  currency: string;
  cadence: string;
  schedule: FollowUp;
  dated: boolean;
  // The tracker's canPayExpense.
  payable: boolean;
};

export function expenseBill(
  record: ExpenseRecord,
  definition: Definition,
  recurring: boolean,
  entries: LedgerEntry[],
  today: Date,
): Bill {
  const values = record.values as Values;
  const schedule = scheduleOf(record, definition, recurring);
  const text = (value: unknown) => (typeof value === 'string' ? value : '');
  const basisName = text(values.basis);
  const basis = BASES[basisName] ?? AmountBasis.UNKNOWN;
  const currencyName = text(values.currency);
  const knownCurrency = (CURRENCIES as readonly string[]).includes(
    currencyName,
  );
  const currency = knownCurrency ? currencyName : 'GHS';
  const rate = number(values.rate);
  const base = number(values.base);
  let cost = number(values.amount);
  if (basis === AmountBasis.PERCENTAGE)
    cost =
      !base.isNegative() && rate.gt(0) && rate.lte(100)
        ? percentageCost(base, rate, 2)
        : number(values.calculated);
  if (basis === AmountBasis.UNKNOWN) cost = new D(0);
  const dated =
    validDate(schedule.date) &&
    schedule.source !== 'off' &&
    schedule.source !== 'event';
  const cadence =
    schedule.source === 'event'
      ? 'Per event'
      : schedule.source === 'off' || !validDate(schedule.date)
        ? 'Once'
        : schedule.repeat;
  const cycle =
    cadence === 'Yearly'
      ? BillingCycle.YEARLY
      : cadence === 'Quarterly'
        ? BillingCycle.QUARTERLY
        : cadence === 'Weekly'
          ? BillingCycle.WEEKLY
          : BillingCycle.MONTHLY;
  const renewal = dated
    ? asDate(schedule.date)
    : (ledgerRenewal(entries) ?? today);
  return {
    plan: {
      basis,
      costAmount: cost,
      rate: basis === AmountBasis.PERCENTAGE ? rate : null,
      renewal,
      cycle,
      anchorDay:
        cadence === 'Month end' ? 31 : schedule.anchor || renewal.getUTCDate(),
      // The tracker's advance: a one-off or per-event bill stays on its
      // date once settled, and a daily one moves a day.
      ...(cadence === 'Once' || cadence === 'Per event'
        ? { advance: (due: Date) => due }
        : cadence === 'Daily'
          ? { advance: (due: Date) => new Date(due.getTime() + 86_400_000) }
          : {}),
    },
    currency,
    cadence,
    schedule,
    dated,
    payable:
      isExpense(definition) &&
      activeRecord(record) &&
      !schedule.closed &&
      knownCurrency &&
      basisName in BASES,
  };
}

// The record after a ledger line: the follow-up moves with the bill, and a
// one-off bill closes once paid. Mirrors applyExpenseLedger in the tracker.
export function movedRecord(
  record: ExpenseRecord,
  bill: Bill,
  line: { reversal: boolean; moved: boolean; renewal: Date; anchorDay: number },
) {
  const s = bill.schedule;
  const moved = line.reversal || line.moved;
  const date = bill.dated && moved ? day(line.renewal) : s.date;
  const next: FollowUp = {
    ...s,
    date,
    closed: !line.reversal && moved && bill.cadence === 'Once',
    anchor: line.anchorDay,
  };
  if (moved) delete next.snooze;
  const approved = record.review === ReviewState.APPROVED;
  const values =
    bill.dated && s.source !== 'manual' && !approved
      ? { ...(record.values as Values), [s.source]: date }
      : (record.values as Values);
  return approved
    ? { values, followUp: record.followUp, progress: next }
    : { values, followUp: next, progress: null };
}

// Once a record has payments its currency stays, and while a period is part
// paid its schedule and status stay too. Mirrors validateExpenseEdit.
export function checkExpenseEdit(
  before: Bill,
  entries: LedgerEntry[],
  after: { definition: Definition; values: Values; status: RecordStatus },
  afterSchedule: FollowUp,
  beforeStatus: RecordStatus,
) {
  if (!entries.length) return undefined;
  if (!isExpense(after.definition) || after.values.currency !== before.currency)
    return 'Keep the expense form and currency once payments exist. Create a separate record to change currency.';
  if (
    openPeriod(before.plan, entries).length &&
    (afterSchedule.source !== before.schedule.source ||
      afterSchedule.date !== before.schedule.date ||
      afterSchedule.repeat !== before.schedule.repeat ||
      after.status !== beforeStatus)
  )
    return 'Settle or reverse the partial payment before changing the schedule or status.';
  return undefined;
}

export function recordLedger(
  tx: Prisma.TransactionClient,
  recordId: string,
): Promise<LedgerEntry[]> {
  return tx.workspaceRecordPayment.findMany({
    where: { recordId },
    select: ledgerSelect,
    orderBy: [{ sequence: 'asc' }],
  });
}

// What a record's bill is: its pinned form decides whether it is an expense,
// and the recurring-expense starter repeats monthly by default.
export async function billOf(
  tx: Prisma.TransactionClient,
  record: RecordRow,
  entries: LedgerEntry[],
  timeZone: string,
) {
  const [version, template] = await Promise.all([
    tx.workspaceTemplateVersion.findFirstOrThrow({
      where: { templateId: record.templateId, version: record.templateVersion },
      select: { fields: true },
    }),
    tx.workspaceTemplate.findUniqueOrThrow({
      where: { id: record.templateId },
      select: { key: true },
    }),
  ]);
  const definition = version.fields as Definition;
  return {
    definition,
    bill: expenseBill(
      record,
      definition,
      !!template.key?.endsWith('-recurring'),
      entries,
      today(timeZone),
    ),
  };
}
