import { Injectable } from '@nestjs/common';

import { PrismaService } from '../prisma/index.js';
import {
  BillingCycle,
  Prisma,
  WorkspaceRole,
  SubscriptionStatus,
} from '../generated/prisma/client.js';

import type { OverviewQuery } from './dto.js';
import { Problem } from './problem.js';
import { calendarDate, currencyDigits } from './subscriptions.service.js';
import { type Member, seen } from './access.js';
import { WorkspacesService } from './workspaces.service.js';

const DAY = 24 * 60 * 60 * 1000;
const MAX_WINDOW_DAYS = 366;

// Monthly equivalent of one billing cycle's cost.
const perMonth: Record<BillingCycle, Prisma.Decimal> = {
  WEEKLY: new Prisma.Decimal(52).div(12),
  MONTHLY: new Prisma.Decimal(1),
  QUARTERLY: new Prisma.Decimal(1).div(3),
  YEARLY: new Prisma.Decimal(1).div(12),
};

// Today's calendar date in the workspace's time zone.
export function today(timeZone: string, now = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

// Rounds only for display, after summing, to the currency's minor units.
const display = (value: Prisma.Decimal, currency: string) =>
  value.toFixed(currencyDigits(currency) ?? 2);

const badWindow = (pointer: string, code: string) =>
  new Problem(400, 'INVALID_REQUEST', 'The request is not valid.', [
    { pointer, code },
  ]);

type Actuals = {
  currency: string;
  period: string;
  paid: Prisma.Decimal | null;
  reversed: Prisma.Decimal | null;
};

// Staff and viewers count, and choose from, only what they can see: seen() in
// access.ts for queries written by hand. The table is called s.
const visibleRows = (member: Member) =>
  member.role === WorkspaceRole.SUPERVISOR
    ? Prisma.empty
    : member.branch
      ? Prisma.sql`AND (s.branch IS NULL OR s.branch = ${member.branch})`
      : Prisma.sql`AND s.branch IS NULL`;

@Injectable()
export class OverviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workspaces: WorkspacesService,
  ) {}

  async overview(workspaceId: string, userId: string, query: OverviewQuery) {
    const member = await this.workspaces.member(workspaceId, userId);
    const inBranch = visibleRows(member);
    const workspace = await this.prisma.workspace.findUniqueOrThrow({
      where: { id: workspaceId },
      select: { timeZone: true },
    });
    const asOfText = query.asOf ?? today(workspace.timeZone);
    const asOf = calendarDate(asOfText);
    if (!asOf) throw badWindow('/asOf', 'invalidDate');
    const until = query.until
      ? calendarDate(query.until)
      : new Date(asOf.getTime() + 30 * DAY);
    if (!until) throw badWindow('/until', 'invalidDate');
    if (until < asOf) throw badWindow('/until', 'beforeAsOf');
    if (until.getTime() - asOf.getTime() > MAX_WINDOW_DAYS * DAY)
      throw badWindow('/until', 'windowTooLong');
    // Actuals cover the twelve calendar months ending with until's month.
    const from = new Date(
      Date.UTC(until.getUTCFullYear(), until.getUTCMonth() - 11, 1),
    );

    const live = { workspaceId, archivedAt: null, ...seen(member) };
    const active = { ...live, status: SubscriptionStatus.ACTIVE };
    const [tools, subscriptions, agreements, overdue, dueSoon, actuals] =
      await this.prisma.$transaction(
        [
          this.prisma.workspaceTool.count({ where: live }),
          this.prisma.workspaceSubscription.count({ where: live }),
          this.prisma.workspaceSubscription.findMany({
            where: active,
            select: { costAmount: true, currency: true, cycle: true },
          }),
          this.prisma.workspaceSubscription.count({
            where: { ...active, renewal: { lt: asOf } },
          }),
          this.prisma.workspaceSubscription.count({
            where: { ...active, renewal: { gte: asOf, lte: until } },
          }),
          this.prisma.$queryRaw<Actuals[]>`
            SELECT p.currency,
                   to_char(p.date, 'YYYY-MM') AS period,
                   sum(p.amount) FILTER (WHERE p."reversesId" IS NULL) AS paid,
                   sum(p.amount) FILTER (WHERE p."reversesId" IS NOT NULL) AS reversed
            FROM subscription_payments p
            JOIN workspace_subscriptions s ON s.id = p."subscriptionId"
            WHERE s."workspaceId" = ${workspaceId}::uuid
              ${inBranch}
              AND p.date BETWEEN ${from}::date AND ${until}::date
            GROUP BY p.currency, period
            ORDER BY period, p.currency
          `,
        ],
        { isolationLevel: 'RepeatableRead' },
      );

    const zero = new Prisma.Decimal(0);
    const totals = new Map<
      string,
      {
        monthly: Prisma.Decimal;
        paid: Prisma.Decimal;
        reversed: Prisma.Decimal;
      }
    >();
    const entry = (currency: string) => {
      let total = totals.get(currency);
      if (!total) {
        total = { monthly: zero, paid: zero, reversed: zero };
        totals.set(currency, total);
      }
      return total;
    };
    for (const agreement of agreements) {
      const total = entry(agreement.currency);
      total.monthly = total.monthly.add(
        agreement.costAmount.mul(perMonth[agreement.cycle]),
      );
    }
    const months = actuals.map((row) => {
      const paid = new Prisma.Decimal(row.paid ?? 0);
      const reversed = new Prisma.Decimal(row.reversed ?? 0);
      const total = entry(row.currency);
      total.paid = total.paid.add(paid);
      total.reversed = total.reversed.add(reversed);
      return {
        currency: row.currency,
        period: row.period,
        loggedPayments: display(paid, row.currency),
        loggedReversals: display(reversed, row.currency),
      };
    });
    return {
      asOf: asOfText,
      until: until.toISOString().slice(0, 10),
      tools,
      subscriptions,
      // Records arrive in a later slice.
      records: 0,
      activeSubscriptions: agreements.length,
      overdue,
      dueSoon,
      byCurrency: [...totals.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([currency, total]) => ({
          currency,
          monthlyEquivalent: display(total.monthly, currency),
          loggedPayments: display(total.paid, currency),
          loggedReversals: display(total.reversed, currency),
        })),
      months,
    };
  }

  // Labels already used on items the member can see, for pickers.
  async options(workspaceId: string, userId: string) {
    const inBranch = visibleRows(
      await this.workspaces.member(workspaceId, userId),
    );
    const rows = await this.prisma.$queryRaw<
      { kind: 'category' | 'department'; label: string }[]
    >`
      SELECT 'category' AS kind, category AS label FROM workspace_tools s WHERE s."workspaceId" = ${workspaceId}::uuid ${inBranch}
      UNION
      SELECT 'category', category FROM workspace_subscriptions s WHERE s."workspaceId" = ${workspaceId}::uuid ${inBranch}
      UNION
      SELECT 'department', department FROM workspace_tools s WHERE s."workspaceId" = ${workspaceId}::uuid ${inBranch} AND department IS NOT NULL
      UNION
      SELECT 'department', department FROM workspace_subscriptions s WHERE s."workspaceId" = ${workspaceId}::uuid ${inBranch} AND department IS NOT NULL
      ORDER BY 2
      LIMIT 1000
    `;
    const pick = (kind: string) =>
      rows
        .filter((row) => row.kind === kind)
        .map((row) => row.label)
        .slice(0, 500);
    return { categories: pick('category'), departments: pick('department') };
  }
}
