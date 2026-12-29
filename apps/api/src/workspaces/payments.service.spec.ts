import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PrismaService } from '../prisma/index.js';
import { BillingCycle, Prisma } from '../generated/prisma/client.js';

import { PaymentsService } from './payments.service.js';
import { Problem } from './problem.js';
import { nextDue } from './schedule.js';
import type { WorkspacesService } from './workspaces.service.js';

const W = '11111111-1111-4111-8111-111111111111';
const S = '44444444-4444-4444-8444-444444444444';
const P = '55555555-5555-4555-8555-555555555555';
const K = '66666666-6666-4666-8666-666666666666';
const d = (value: string) => new Date(`${value}T00:00:00.000Z`);
const iso = (date: Date) => date.toISOString().slice(0, 10);

describe('nextDue', () => {
  it('returns to the anchor day after a short month', () => {
    const feb = nextDue(d('2027-01-31'), BillingCycle.MONTHLY, 31);
    expect(iso(feb)).toBe('2027-02-28');
    expect(iso(nextDue(feb, BillingCycle.MONTHLY, 31))).toBe('2027-03-31');
    expect(iso(nextDue(d('2027-11-30'), BillingCycle.QUARTERLY, 30))).toBe(
      '2028-02-29',
    );
    expect(iso(nextDue(d('2028-02-29'), BillingCycle.YEARLY, 29))).toBe(
      '2029-02-28',
    );
    expect(iso(nextDue(d('2027-12-28'), BillingCycle.WEEKLY, 28))).toBe(
      '2028-01-04',
    );
  });
});

async function problem(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(Problem);
    return error as Problem;
  }
  throw new Error('expected a problem');
}

describe('PaymentsService', () => {
  const tx = {
    workspaceActivity: { create: vi.fn() },
    workspaceSubscription: { updateMany: vi.fn() },
    subscriptionPayment: {
      create: vi.fn(),
      findFirst: vi.fn(),
      aggregate: vi.fn(),
    },
    subscriptionRenewal: { create: vi.fn() },
  };
  const prisma = {
    $transaction: vi.fn(),
    workspaceSubscription: { findFirst: vi.fn() },
    subscriptionPayment: { findUnique: vi.fn(), findFirst: vi.fn() },
    subscriptionRenewal: { findUnique: vi.fn() },
  };
  const workspaces = {
    role: vi.fn(),
    editor: vi.fn(),
    // The member's role is whatever editor() or role() is set to return.
    member: vi.fn(async (w: string, u: string) => ({
      userId: u,
      role:
        ((await workspaces.editor(w, u)) as string | undefined) ??
        ((await workspaces.role(w, u)) as string | undefined) ??
        'SUPERVISOR',
      branch: null,
    })),
  };
  const service = new PaymentsService(
    prisma as unknown as PrismaService,
    workspaces as unknown as WorkspacesService,
  );
  const subscription = {
    id: S,
    workspaceId: W,
    revision: 3,
    status: 'ACTIVE',
    renewal: d('2027-01-31'),
    anchorDay: 31,
    cycle: 'MONTHLY',
    costAmount: new Prisma.Decimal('250'),
    currency: 'GHS',
  };
  const payment = {
    date: '2027-01-30',
    amount: { amount: '250.00', currency: 'GHS' },
  };

  beforeEach(() => {
    vi.resetAllMocks();
    prisma.$transaction.mockImplementation(
      (run: (client: typeof tx) => Promise<unknown>) => run(tx),
    );
    prisma.workspaceSubscription.findFirst.mockResolvedValue(subscription);
    tx.workspaceSubscription.updateMany.mockResolvedValue({ count: 1 });
    tx.subscriptionPayment.create.mockResolvedValue({ id: P });
    tx.subscriptionPayment.aggregate.mockResolvedValue({
      _max: { sequence: 4 },
    });
    tx.subscriptionRenewal.create.mockImplementation(({ data }) => data);
  });

  it('lets only supervisors record or reverse money', async () => {
    workspaces.role.mockResolvedValue('STAFF');
    expect(
      (
        await problem(service.recordPayment(W, 'u1', S, K, 3, payment))
      ).getStatus(),
    ).toBe(403);
    expect(
      (
        await problem(
          service.reverse(W, 'u1', S, P, K, 3, {
            date: '2027-02-01',
            reason: 'Duplicate',
          }),
        )
      ).getStatus(),
    ).toBe(403);
    expect(tx.subscriptionPayment.create).not.toHaveBeenCalled();
  });

  it('rejects zero amounts and stale revisions', async () => {
    workspaces.role.mockResolvedValue('SUPERVISOR');
    prisma.subscriptionPayment.findUnique.mockResolvedValue(null);
    expect(
      (
        await problem(
          service.recordPayment(W, 'u1', S, K, 3, {
            ...payment,
            amount: { amount: '0', currency: 'GHS' },
          }),
        )
      ).errors,
    ).toEqual([{ pointer: '/amount/amount', code: 'positive' }]);
    tx.workspaceSubscription.updateMany.mockResolvedValue({ count: 0 });
    expect(
      (
        await problem(service.recordPayment(W, 'u1', S, K, 2, payment))
      ).getStatus(),
    ).toBe(412);
  });

  it('refuses to reverse a payment twice', async () => {
    workspaces.role.mockResolvedValue('SUPERVISOR');
    prisma.subscriptionPayment.findUnique.mockResolvedValue(null);
    prisma.subscriptionPayment.findFirst.mockResolvedValue({
      id: P,
      reversesId: null,
      reversedBy: { id: K },
    });
    const error = await problem(
      service.reverse(W, 'u1', S, P, K, 3, {
        date: '2027-02-01',
        reason: 'Duplicate',
      }),
    );
    expect([error.getStatus(), error.code]).toEqual([409, 'ALREADY_REVERSED']);
  });

  it('confirms one period, advances the schedule and records the payment', async () => {
    workspaces.role.mockResolvedValue('SUPERVISOR');
    prisma.subscriptionRenewal.findUnique.mockResolvedValue(null);
    const renewal = await service.renew(W, 'u1', S, K, 3, {
      expectedDue: '2027-01-31',
      payment,
    });
    expect(tx.workspaceSubscription.updateMany).toHaveBeenCalledWith({
      where: { id: S, workspaceId: W, revision: 3 },
      data: { renewal: d('2027-02-28'), revision: { increment: 1 } },
    });
    expect(renewal).toMatchObject({
      due: d('2027-01-31'),
      nextDue: d('2027-02-28'),
      paymentId: P,
      currency: 'GHS',
    });
  });

  it('checks the expected due date, status and payment options', async () => {
    workspaces.role.mockResolvedValue('STAFF');
    prisma.subscriptionRenewal.findUnique.mockResolvedValue(null);
    const both = await problem(
      service.renew(W, 'u1', S, K, 3, {
        expectedDue: '2027-01-31',
        payment,
        existingPaymentId: P,
      }),
    );
    expect(both.getStatus()).toBe(422);
    expect(
      (
        await problem(
          service.renew(W, 'u1', S, K, 3, { expectedDue: '2027-02-28' }),
        )
      ).code,
    ).toBe('UNEXPECTED_DUE_DATE');
    prisma.workspaceSubscription.findFirst.mockResolvedValue({
      ...subscription,
      status: 'PAUSED',
    });
    expect(
      (
        await problem(
          service.renew(W, 'u1', S, K, 3, { expectedDue: '2027-01-31' }),
        )
      ).code,
    ).toBe('NOT_ACTIVE');
    expect(tx.subscriptionRenewal.create).not.toHaveBeenCalled();
  });
});
