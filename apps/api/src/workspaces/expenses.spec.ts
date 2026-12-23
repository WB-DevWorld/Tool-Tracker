import { describe, expect, it } from 'vitest';

import { Prisma } from '../generated/prisma/client.js';

import type { Definition } from './definitions.js';
import {
  type ExpenseRecord,
  checkExpenseEdit,
  dateChoice,
  expenseBill,
  ledgerRenewal,
  movedRecord,
} from './expenses.js';
import type { LedgerEntry } from './ledger.js';

const D = (v: string) => new Prisma.Decimal(v);
const date = (v: string) => new Date(`${v}T00:00:00.000Z`);
const today = date('2027-02-15');

// The tracker's Expense starter, as the server keeps it.
const expense: Definition = [
  { id: 'date', label: 'Expense date', kind: 'date', required: true },
  {
    id: 'currency',
    label: 'Currency',
    kind: 'choice',
    options: ['GHS', 'USD'],
    required: true,
  },
  {
    id: 'basis',
    label: 'Amount type',
    kind: 'choice',
    options: ['Exact', 'Estimate', 'Percentage', 'Unknown'],
    required: true,
  },
  { id: 'amount', label: 'Amount', kind: 'number', required: false },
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
  { id: 'due', label: 'Due date', kind: 'date', required: false, due: true },
];

const record = (over: Partial<ExpenseRecord> = {}): ExpenseRecord => ({
  values: {
    date: '2027-01-02',
    currency: 'GHS',
    basis: 'Exact',
    amount: '120.00',
    due: '2027-01-31',
  },
  followUp: null,
  progress: null,
  status: 'COMPLETE',
  review: 'OPEN',
  archivedAt: null,
  ...over,
});

const entry = (over: Partial<LedgerEntry>): LedgerEntry => ({
  id: 'p1',
  sequence: 1,
  action: 'PAYMENT',
  amount: D('10'),
  actualAmount: D('10'),
  dueOn: date('2027-01-31'),
  movedTo: null,
  reversesId: null,
  cycleAtEntry: 'MONTHLY',
  originalAnchor: 31,
  waivedAmount: null,
  ...over,
});

describe('expenseBill', () => {
  it('bills the amount on the due date, once by default', () => {
    const bill = expenseBill(record(), expense, false, [], today);
    expect(bill.payable).toBe(true);
    expect(bill.currency).toBe('GHS');
    expect(bill.cadence).toBe('Once');
    expect(bill.dated).toBe(true);
    expect(bill.plan.costAmount.toFixed(2)).toBe('120.00');
    expect(bill.plan.renewal).toEqual(date('2027-01-31'));
    expect(bill.plan.anchorDay).toBe(31);
  });

  it('repeats monthly for the recurring starter and follows the interval', () => {
    expect(expenseBill(record(), expense, true, [], today).cadence).toBe(
      'Monthly',
    );
    const yearly = record({
      values: { ...(record().values as object), interval: 'Yearly' },
    });
    expect(expenseBill(yearly, expense, false, [], today).plan.cycle).toBe(
      'YEARLY',
    );
  });

  it('works out a percentage bill and ignores amounts when unknown', () => {
    const pct = record({
      values: {
        currency: 'USD',
        basis: 'Percentage',
        base: '1000.00',
        rate: '2.5',
        due: '2027-01-31',
      },
    });
    const bill = expenseBill(pct, expense, false, [], today);
    expect(bill.plan.costAmount.toFixed(2)).toBe('25.00');
    expect(bill.plan.rate?.toString()).toBe('2.5');
    const unknown = record({
      values: { currency: 'GHS', basis: 'Unknown', amount: '50' },
    });
    expect(
      expenseBill(unknown, expense, false, [], today).plan.costAmount.isZero(),
    ).toBe(true);
  });

  it('is not payable while a draft, under review, closed or unknown', () => {
    for (const over of [
      { status: 'DRAFT' as const },
      { review: 'SUBMITTED' as const },
      { review: 'RETURNED' as const },
      { archivedAt: today },
      {
        followUp: {
          source: 'due',
          date: '2027-02-28',
          repeat: 'Once',
          lead: 7,
          closed: true,
        },
      },
      { values: { currency: 'XYZ', basis: 'Exact', amount: '1' } },
      { values: { currency: 'GHS', basis: 'Guess', amount: '1' } },
    ])
      expect(expenseBill(record(over), expense, false, [], today).payable).toBe(
        false,
      );
    expect(
      expenseBill(record(), expense.slice(0, 2), false, [], today).payable,
    ).toBe(false);
  });

  it('keeps an undated bill where its ledger left it', () => {
    const undated = record({
      values: { currency: 'GHS', basis: 'Exact', amount: '5' },
    });
    expect(
      expenseBill(undated, expense, false, [], today).plan.renewal,
    ).toEqual(today);
    const paid = [entry({ movedTo: date('2027-02-28') })];
    expect(
      expenseBill(undated, expense, false, paid, today).plan.renewal,
    ).toEqual(date('2027-02-28'));
  });
});

describe('ledgerRenewal', () => {
  it('follows the latest line, and a reversal returns to its period', () => {
    expect(ledgerRenewal([])).toBeUndefined();
    const paid = entry({ movedTo: date('2027-02-28') });
    expect(ledgerRenewal([paid])).toEqual(date('2027-02-28'));
    expect(
      ledgerRenewal([
        paid,
        entry({ id: 'p2', sequence: 2, action: 'REVERSAL', reversesId: 'p1' }),
      ]),
    ).toEqual(date('2027-01-31'));
  });
});

describe('dateChoice', () => {
  it('prefers the due field, then a due-sounding label', () => {
    expect(dateChoice(expense, {})).toBe('due');
    expect(
      dateChoice(
        [
          { id: 'x', label: 'Renewal date', kind: 'date', required: false },
          { id: 'y', label: 'Started', kind: 'date', required: false },
        ],
        {},
      ),
    ).toBe('x');
    expect(dateChoice(expense.slice(0, 4), {})).toBe('off');
  });
});

describe('movedRecord', () => {
  it('moves the due date with a closing payment', () => {
    const r = record();
    const bill = expenseBill(r, expense, true, [], today);
    const moved = movedRecord(r, bill, {
      reversal: false,
      moved: true,
      renewal: date('2027-02-28'),
      anchorDay: 31,
    });
    expect(moved.followUp).toMatchObject({
      source: 'due',
      date: '2027-02-28',
      closed: false,
    });
    expect((moved.values as Record<string, unknown>).due).toBe('2027-02-28');
    expect(moved.progress).toBeNull();
  });

  it('closes a one-off on its own date, and moves a daily bill a day', () => {
    const r = record();
    const once = expenseBill(r, expense, false, [], today);
    expect(once.plan.advance?.(once.plan.renewal)).toEqual(date('2027-01-31'));
    const moved = movedRecord(r, once, {
      reversal: false,
      moved: true,
      renewal: date('2027-01-31'),
      anchorDay: 31,
    });
    expect(moved.followUp).toMatchObject({ date: '2027-01-31', closed: true });
    const daily = expenseBill(
      record({ values: { ...(r.values as object), interval: 'Daily' } }),
      expense,
      false,
      [],
      today,
    );
    expect(daily.plan.advance?.(daily.plan.renewal)).toEqual(
      date('2027-02-01'),
    );
    expect(
      expenseBill(r, expense, true, [], today).plan.advance,
    ).toBeUndefined();
  });

  it('leaves a part payment where it is', () => {
    const r = record();
    const bill = expenseBill(r, expense, true, [], today);
    const moved = movedRecord(r, bill, {
      reversal: false,
      moved: false,
      renewal: bill.plan.renewal,
      anchorDay: 31,
    });
    expect(moved.followUp).toMatchObject({ date: '2027-01-31', closed: false });
  });

  it('keeps an approved record signed and moves its progress', () => {
    const r = record({ review: 'APPROVED' });
    const bill = expenseBill(r, expense, true, [], today);
    const moved = movedRecord(r, bill, {
      reversal: false,
      moved: true,
      renewal: date('2027-02-28'),
      anchorDay: 31,
    });
    expect((moved.values as Record<string, unknown>).due).toBe('2027-01-31');
    expect(moved.followUp).toBeNull();
    expect(moved.progress).toMatchObject({ date: '2027-02-28' });
  });
});

describe('checkExpenseEdit', () => {
  const r = record();
  const bill = expenseBill(r, expense, true, [], today);
  const values = r.values as Record<string, string>;
  const same = { definition: expense, values, status: 'COMPLETE' as const };

  it('allows anything before the first payment', () => {
    expect(
      checkExpenseEdit(
        bill,
        [],
        { ...same, values: { currency: 'USD' } },
        bill.schedule,
        'COMPLETE',
      ),
    ).toBeUndefined();
  });

  it('keeps the currency once paid and the schedule while part paid', () => {
    const part = [entry({})];
    expect(
      checkExpenseEdit(
        bill,
        part,
        { ...same, values: { ...values, currency: 'USD' } },
        bill.schedule,
        'COMPLETE',
      ),
    ).toMatch(/currency/);
    expect(
      checkExpenseEdit(
        bill,
        part,
        same,
        { ...bill.schedule, date: '2027-03-01' },
        'COMPLETE',
      ),
    ).toMatch(/partial/);
    expect(
      checkExpenseEdit(bill, part, same, bill.schedule, 'COMPLETE'),
    ).toBeUndefined();
  });
});
