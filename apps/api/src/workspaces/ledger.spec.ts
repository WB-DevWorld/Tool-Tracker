import { describe, expect, it } from 'vitest';

import { Prisma } from '../generated/prisma/client.js';

import {
  type LedgerEntry,
  type Plan,
  reversal,
  settle,
  today,
} from './ledger.js';
import { Problem } from './problem.js';

const D = (v: string | number) => new Prisma.Decimal(v);
const date = (v: string) => new Date(`${v}T00:00:00.000Z`);
const plan = (over: Partial<Plan> = {}): Plan => ({
  basis: 'EXACT',
  costAmount: D('100'),
  rate: null,
  renewal: date('2027-01-31'),
  cycle: 'MONTHLY',
  anchorDay: 31,
  ...over,
});
const now = date('2027-02-15');
let n = 0;
// Turns a settlement outcome into the ledger line it would store.
const line = (
  outcome: ReturnType<typeof settle>,
  amount: string,
): LedgerEntry => ({
  id: `p${++n}`,
  sequence: n,
  action: outcome.action,
  amount: D(amount),
  actualAmount: outcome.actualAmount,
  dueOn: outcome.dueOn,
  movedTo: outcome.movedTo,
  reversesId: null,
  cycleAtEntry: outcome.cycleAtEntry,
  originalAnchor: outcome.originalAnchor,
  waivedAmount: outcome.waivedAmount,
});
const code = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(Problem);
    return `${(error as Problem).getStatus()} ${(error as Problem).code}`;
  }
  throw new Error('expected a problem');
};
const pay = (
  amount: string,
  extra: Partial<Parameters<typeof settle>[2]> = {},
) => ({
  date: date('2027-02-01'),
  amount: D(amount),
  waive: false,
  note: '',
  ...extra,
});

describe('ledger', () => {
  it('closes a period when paid in full and keeps the anchor day', () => {
    const out = settle(plan(), [], pay('100'), now, 2);
    expect(out.movedTo?.toISOString().slice(0, 10)).toBe('2027-02-28');
    expect(out.actualAmount.toString()).toBe('100');
  });

  it('keeps a period open across partial payments, then closes it', () => {
    const p = plan();
    const first = settle(p, [], pay('40'), now, 2);
    expect(first.movedTo).toBeNull();
    const entries = [line(first, '40')];
    expect(code(() => settle(p, entries, pay('70'), now, 2))).toBe(
      '409 EXCEEDS_BALANCE',
    );
    const last = settle(p, entries, pay('60'), now, 2);
    expect(last.movedTo?.toISOString().slice(0, 10)).toBe('2027-02-28');
  });

  it('waives what is left only with a reason', () => {
    const p = plan();
    const entries = [line(settle(p, [], pay('30'), now, 2), '30')];
    expect(
      code(() => settle(p, entries, pay('0', { waive: true }), now, 2)),
    ).toBe('422 VALIDATION_FAILED');
    const out = settle(
      p,
      entries,
      pay('0', { waive: true, note: 'Vendor credit' }),
      now,
      2,
    );
    expect(out.action).toBe('WAIVER');
    expect(out.waivedAmount?.toString()).toBe('70');
    expect(out.movedTo).not.toBeNull();
  });

  it('asks for the actual bill on variable plans and checks percentages', () => {
    expect(
      code(() => settle(plan({ basis: 'VARIABLE' }), [], pay('10'), now, 2)),
    ).toBe('422 VALIDATION_FAILED');
    const pct = plan({ basis: 'PERCENTAGE', rate: D('2.5') });
    expect(
      code(() =>
        settle(
          pct,
          [],
          pay('10', { actual: D('10'), billBase: D('1000') }),
          now,
          2,
        ),
      ),
    ).toBe('422 VALIDATION_FAILED');
    const ok = settle(
      pct,
      [],
      pay('25', { actual: D('25'), billBase: D('1000') }),
      now,
      2,
    );
    expect(ok.billRate?.toString()).toBe('2.5');
  });

  it('refuses future dates', () => {
    expect(
      code(() =>
        settle(plan(), [], pay('100', { date: date('2027-03-01') }), now, 2),
      ),
    ).toBe('422 VALIDATION_FAILED');
  });

  it('reverses only the latest entry and restores its schedule', () => {
    const p = plan();
    const a = line(settle(p, [], pay('40'), now, 2), '40');
    const b = line(settle(p, [a], pay('60'), now, 2), '60');
    const moved = plan({ renewal: b.movedTo! });
    expect(code(() => reversal(moved, [a, b], a.id))).toBe('409 NOT_LATEST');
    expect(
      code(() =>
        reversal(plan({ renewal: b.movedTo!, cycle: 'YEARLY' }), [a, b], b.id),
      ),
    ).toBe('409 SCHEDULE_CHANGED');
    const back = reversal(moved, [a, b], b.id);
    expect(back.renewal.toISOString().slice(0, 10)).toBe('2027-01-31');
  });

  it('reads today in the workspace time zone', () => {
    const late = new Date('2027-01-01T03:00:00Z');
    expect(today('America/Los_Angeles', late).toISOString().slice(0, 10)).toBe(
      '2026-12-31',
    );
    expect(today('Not/AZone', late).toISOString().slice(0, 10)).toBe(
      '2027-01-01',
    );
  });
});
