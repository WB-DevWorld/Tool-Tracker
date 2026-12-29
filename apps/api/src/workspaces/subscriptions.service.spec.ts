import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PrismaService } from '../prisma/index.js';
import { Prisma } from '../generated/prisma/client.js';

import type { SubscriptionInput } from './dto.js';
import { Problem } from './problem.js';
import {
  SubscriptionsService,
  calendarDate,
  currencyDigits,
  subscriptionBody,
} from './subscriptions.service.js';
import type { WorkspacesService } from './workspaces.service.js';

const W = '11111111-1111-4111-8111-111111111111';
const S = '44444444-4444-4444-8444-444444444444';
const input = {
  name: 'Dispatch phone service',
  category: 'Utilities',
  status: 'Active',
  cost: { amount: '250.00', currency: 'GHS' },
  cycle: 'Monthly',
  renewal: '2027-01-31',
  plan: 'Business',
  seats: 3,
} satisfies SubscriptionInput;
const row = {
  id: S,
  workspaceId: W,
  toolId: null,
  revision: 1,
  name: 'Dispatch phone service',
  description: '',
  category: 'Utilities',
  department: null,
  status: 'ACTIVE',
  costAmount: new Prisma.Decimal('250'),
  currency: 'GHS',
  cycle: 'MONTHLY',
  renewal: new Date('2027-01-31T00:00:00Z'),
  anchorDay: 31,
  cancelBy: null,
  trialEnds: null,
  autoRenew: null,
  plan: 'Business',
  seats: 3,
  basis: 'EXACT',
  upperAmount: null,
  rate: null,
  baseAmount: null,
  departments: [] as string[],
  archivedAt: null,
  assigneeId: null,
  branch: null,
  createdById: 'u1',
  idempotencyKey: S,
  requestHash: '',
  createdAt: new Date('2026-12-17T00:00:00Z'),
  updatedAt: new Date('2026-12-17T00:00:00Z'),
} as const;

async function problem(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(Problem);
    return error as Problem;
  }
  throw new Error('expected a problem');
}

describe('subscription helpers', () => {
  it('knows currency precision and real calendar dates', () => {
    expect(currencyDigits('GHS')).toBe(2);
    expect(currencyDigits('JPY')).toBe(0);
    expect(currencyDigits('BHD')).toBe(3);
    expect(currencyDigits('ZZZ')).toBeUndefined();
    expect(calendarDate('2028-02-29')?.toISOString()).toBe(
      '2028-02-29T00:00:00.000Z',
    );
    expect(calendarDate('2027-02-29')).toBeUndefined();
  });

  it('shapes a subscription with the currency’s minor units', () => {
    expect(subscriptionBody({ ...row })).toMatchObject({
      cost: { amount: '250.00', currency: 'GHS' },
      cycle: 'Monthly',
      status: 'Active',
      renewal: '2027-01-31',
      anchorDay: 31,
      toolId: null,
    });
  });
});

describe('SubscriptionsService', () => {
  const prisma = {
    $transaction: vi.fn(),
    workspaceActivity: { create: vi.fn() },
    workspaceFavorite: { findMany: vi.fn() },
    workspaceTool: { findFirst: vi.fn() },
    workspaceSubscription: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
    },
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
  const service = new SubscriptionsService(
    prisma as unknown as PrismaService,
    workspaces as unknown as WorkspacesService,
  );
  beforeEach(() => {
    vi.resetAllMocks();
    prisma.$transaction.mockImplementation(
      (run: (client: typeof prisma) => Promise<unknown>) => run(prisma),
    );
  });

  it('rejects bad precision, impossible dates and tools from elsewhere', async () => {
    prisma.workspaceTool.findFirst.mockResolvedValue(null);
    const error = await problem(
      service.create(W, 'u1', S, {
        ...input,
        cost: { amount: '250.001', currency: 'GHS' },
        renewal: '2027-02-30',
        toolId: S,
      }),
    );
    expect(error.getStatus()).toBe(422);
    expect(error.errors).toEqual([
      { pointer: '/cost/amount', code: 'precision' },
      { pointer: '/renewal', code: 'invalidDate' },
      { pointer: '/toolId', code: 'unknownTool' },
    ]);
    expect(
      (
        await problem(
          service.create(W, 'u1', S, {
            ...input,
            cost: { amount: '1', currency: 'ZZZ' },
          }),
        )
      ).errors,
    ).toEqual([{ pointer: '/cost/currency', code: 'unknownCurrency' }]);
    expect(prisma.workspaceSubscription.create).not.toHaveBeenCalled();
  });

  it('anchors the schedule on the renewal day', async () => {
    prisma.workspaceSubscription.findUnique.mockResolvedValue(null);
    prisma.workspaceSubscription.create.mockResolvedValue(row);
    await service.create(W, 'u1', S, input);
    expect(prisma.workspaceSubscription.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        anchorDay: 31,
        costAmount: new Prisma.Decimal('250.00'),
        currency: 'GHS',
        cycle: 'MONTHLY',
        toolId: null,
      }),
    });
  });

  it('keeps the anchor unless the renewal date changes', async () => {
    prisma.workspaceSubscription.findFirst.mockResolvedValue({
      ...row,
      renewal: new Date('2027-02-28T00:00:00Z'),
      anchorDay: 31,
    });
    prisma.workspaceSubscription.updateMany.mockResolvedValue({ count: 1 });
    await service.update(W, 'u1', S, 1, { ...input, renewal: '2027-02-28' });
    expect(prisma.workspaceSubscription.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ anchorDay: 31 }),
      }),
    );
    await service.update(W, 'u1', S, 1, { ...input, renewal: '2027-03-15' });
    expect(prisma.workspaceSubscription.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ anchorDay: 15 }),
      }),
    );
    expect(
      (await problem(service.update(W, 'u1', S, 4, input))).getStatus(),
    ).toBe(412);
  });
});
