import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PrismaService } from '../prisma/index.js';
import { Prisma } from '../generated/prisma/client.js';

import { OverviewService, today } from './overview.service.js';
import { Problem } from './problem.js';
import type { WorkspacesService } from './workspaces.service.js';

const W = '11111111-1111-4111-8111-111111111111';
const D = (value: string) => new Prisma.Decimal(value);

describe('today', () => {
  it('uses the workspace time zone and falls back to UTC', () => {
    const now = new Date('2026-12-31T23:30:00Z');
    expect(today('UTC', now)).toBe('2026-12-31');
    expect(today('Pacific/Auckland', now)).toBe('2027-01-01');
    expect(today('Not/AZone', now)).toBe('2026-12-31');
  });
});

describe('OverviewService', () => {
  const prisma = {
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
    workspace: { findUniqueOrThrow: vi.fn() },
    workspaceTool: { count: vi.fn() },
    workspaceSubscription: { count: vi.fn(), findMany: vi.fn() },
  };
  const workspaces = {
    role: vi.fn(),
    member: vi.fn(async (w: string, u: string) => ({
      userId: u,
      role:
        ((await workspaces.role(w, u)) as string | undefined) ?? 'SUPERVISOR',
      branch: null,
    })),
  };
  const service = new OverviewService(
    prisma as unknown as PrismaService,
    workspaces as unknown as WorkspacesService,
  );
  beforeEach(() => {
    vi.resetAllMocks();
    prisma.workspace.findUniqueOrThrow.mockResolvedValue({ timeZone: 'UTC' });
  });

  it('sums monthly equivalents per currency before rounding', async () => {
    prisma.$transaction.mockResolvedValue([
      4,
      3,
      [
        { costAmount: D('1200'), currency: 'GHS', cycle: 'YEARLY' },
        { costAmount: D('250'), currency: 'GHS', cycle: 'MONTHLY' },
        { costAmount: D('10'), currency: 'USD', cycle: 'WEEKLY' },
        { costAmount: D('10'), currency: 'USD', cycle: 'WEEKLY' },
        { costAmount: D('900'), currency: 'JPY', cycle: 'QUARTERLY' },
      ],
      1,
      2,
      [
        { currency: 'GHS', period: '2027-01', paid: D('250'), reversed: null },
        {
          currency: 'GHS',
          period: '2027-02',
          paid: D('20'),
          reversed: D('20'),
        },
      ],
    ]);
    const result = await service.overview(W, 'u1', {
      asOf: '2027-02-01',
      until: '2027-02-28',
    });
    expect(result).toMatchObject({
      asOf: '2027-02-01',
      until: '2027-02-28',
      tools: 4,
      subscriptions: 3,
      activeSubscriptions: 5,
      overdue: 1,
      dueSoon: 2,
      records: 0,
    });
    expect(result.byCurrency).toEqual([
      {
        currency: 'GHS',
        monthlyEquivalent: '350.00',
        loggedPayments: '270.00',
        loggedReversals: '20.00',
      },
      {
        currency: 'JPY',
        monthlyEquivalent: '300',
        loggedPayments: '0',
        loggedReversals: '0',
      },
      {
        currency: 'USD',
        // 2 × 10 × 52 / 12 = 86.666… rounded once, after summing.
        monthlyEquivalent: '86.67',
        loggedPayments: '0.00',
        loggedReversals: '0.00',
      },
    ]);
    expect(result.months).toEqual([
      {
        currency: 'GHS',
        period: '2027-01',
        loggedPayments: '250.00',
        loggedReversals: '0.00',
      },
      {
        currency: 'GHS',
        period: '2027-02',
        loggedPayments: '20.00',
        loggedReversals: '20.00',
      },
    ]);
  });

  it('rejects impossible or oversized windows', async () => {
    for (const window of [
      { asOf: '2027-02-30' },
      { asOf: '2027-02-01', until: '2027-01-31' },
      { asOf: '2027-01-01', until: '2028-06-01' },
    ]) {
      const error = await service.overview(W, 'u1', window).catch((e) => e);
      expect(error).toBeInstanceOf(Problem);
      expect((error as Problem).getStatus()).toBe(400);
    }
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
