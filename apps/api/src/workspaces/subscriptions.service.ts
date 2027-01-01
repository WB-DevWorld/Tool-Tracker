import { Injectable } from '@nestjs/common';

import { PrismaService } from '../prisma/index.js';
import {
  AmountBasis,
  BillingCycle,
  Prisma,
  TargetKind,
  SubscriptionStatus,
} from '../generated/prisma/client.js';

import {
  type AmountBasisName,
  type Cycle,
  PAGE_DEFAULT,
  type SubscriptionInput,
  type SubscriptionListQuery,
  type SubscriptionStatusName,
} from './dto.js';
import {
  dateKey,
  decodeCursor,
  digest,
  encodeCursor,
  unavailable,
} from './paging.js';
import { dropAttachments, recordActivity } from './activity.js';
import { Problem, type ProblemField } from './problem.js';
import {
  type Member,
  canSee,
  checkAssignee,
  checkBranch,
  checkChange,
  seen,
} from './access.js';
import { moveCancelBy } from './schedule.js';
import { WorkspacesService } from './workspaces.service.js';

const statusToDb: Record<SubscriptionStatusName, SubscriptionStatus> = {
  Active: SubscriptionStatus.ACTIVE,
  Paused: SubscriptionStatus.PAUSED,
  Cancelled: SubscriptionStatus.CANCELLED,
};
const statusFromDb: Record<SubscriptionStatus, SubscriptionStatusName> = {
  ACTIVE: 'Active',
  PAUSED: 'Paused',
  CANCELLED: 'Cancelled',
};
const cycleToDb: Record<Cycle, BillingCycle> = {
  Weekly: BillingCycle.WEEKLY,
  Monthly: BillingCycle.MONTHLY,
  Quarterly: BillingCycle.QUARTERLY,
  Yearly: BillingCycle.YEARLY,
};
const cycleFromDb: Record<BillingCycle, Cycle> = {
  WEEKLY: 'Weekly',
  MONTHLY: 'Monthly',
  QUARTERLY: 'Quarterly',
  YEARLY: 'Yearly',
};

const basisToDb: Record<AmountBasisName, AmountBasis> = {
  Exact: AmountBasis.EXACT,
  Estimate: AmountBasis.ESTIMATE,
  Variable: AmountBasis.VARIABLE,
  Range: AmountBasis.RANGE,
  Unknown: AmountBasis.UNKNOWN,
  Percentage: AmountBasis.PERCENTAGE,
};
const basisFromDb = Object.fromEntries(
  Object.entries(basisToDb).map(([name, value]) => [value, name]),
) as Record<AmountBasis, AmountBasisName>;

const currencies = new Set(Intl.supportedValuesOf('currency'));

// Kept, because working one out is slow and every amount in a list needs it.
const digitsOf = new Map<string, number | undefined>();

// Minor-unit digits for an ISO 4217 currency, or undefined when unknown.
export function currencyDigits(code: string) {
  if (!currencies.has(code)) return undefined;
  if (!digitsOf.has(code))
    digitsOf.set(
      code,
      new Intl.NumberFormat('en', {
        style: 'currency',
        currency: code,
      }).resolvedOptions().maximumFractionDigits,
    );
  return digitsOf.get(code);
}

// A calendar date as stored in a DATE column (UTC midnight).
export function calendarDate(value: string) {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
    ? undefined
    : date;
}

const fixed = (value: Prisma.Decimal, currency: string) =>
  value.toFixed(currencyDigits(currency) ?? 2);

type SubscriptionRow = Prisma.WorkspaceSubscriptionGetPayload<object>;

export function subscriptionBody(row: SubscriptionRow) {
  return {
    id: row.id,
    revision: row.revision,
    updatedAt: row.updatedAt.toISOString(),
    archivedAt: row.archivedAt?.toISOString() ?? null,
    name: row.name,
    description: row.description,
    category: row.category,
    ...(row.department ? { department: row.department } : {}),
    toolId: row.toolId,
    status: statusFromDb[row.status],
    cost: {
      amount: row.costAmount.toFixed(currencyDigits(row.currency) ?? 2),
      currency: row.currency,
    },
    cycle: cycleFromDb[row.cycle],
    renewal: row.renewal.toISOString().slice(0, 10),
    cancelBy: row.cancelBy?.toISOString().slice(0, 10) ?? null,
    trialEnds: row.trialEnds?.toISOString().slice(0, 10) ?? null,
    autoRenew: row.autoRenew,
    plan: row.plan,
    seats: row.seats,
    anchorDay: row.anchorDay,
    basis: basisFromDb[row.basis],
    ...(row.upperAmount ? { upper: fixed(row.upperAmount, row.currency) } : {}),
    ...(row.rate ? { rate: row.rate.toFixed(2) } : {}),
    ...(row.baseAmount
      ? { baseAmount: fixed(row.baseAmount, row.currency) }
      : {}),
    departments: row.departments,
    createdAt: row.createdAt.toISOString(),
    assigneeId: row.assigneeId,
    branch: row.branch,
  };
}

@Injectable()
export class SubscriptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workspaces: WorkspacesService,
  ) {}

  // Checks the parts class-validator cannot: currency precision, real
  // calendar dates and that a linked tool is one the member can see. The tool
  // it was linked to already (linkedId) may have moved out of their sight.
  private async fields(
    workspaceId: string,
    member: Member,
    input: SubscriptionInput,
    linkedId?: string | null,
  ) {
    const errors: ProblemField[] = [];
    const digits = currencyDigits(input.cost.currency);
    if (digits === undefined)
      errors.push({ pointer: '/cost/currency', code: 'unknownCurrency' });
    else if ((input.cost.amount.split('.')[1] ?? '').length > digits)
      errors.push({ pointer: '/cost/amount', code: 'precision' });
    const renewal = calendarDate(input.renewal);
    if (!renewal) errors.push({ pointer: '/renewal', code: 'invalidDate' });
    const basis = input.basis ?? 'Exact';
    const precise = (value: string | undefined, pointer: string) => {
      if (
        value !== undefined &&
        digits !== undefined &&
        (value.split('.')[1] ?? '').length > digits
      )
        errors.push({ pointer, code: 'precision' });
    };
    precise(input.upper, '/upper');
    precise(input.baseAmount, '/baseAmount');
    let cost = new Prisma.Decimal(input.cost.amount);
    let upper: Prisma.Decimal | null = null;
    let rate: Prisma.Decimal | null = null;
    let baseAmount: Prisma.Decimal | null = null;
    if (basis === 'Range') {
      if (input.upper === undefined)
        errors.push({ pointer: '/upper', code: 'required' });
      else if (new Prisma.Decimal(input.upper).lt(cost))
        errors.push({ pointer: '/upper', code: 'belowMinimum' });
      else upper = new Prisma.Decimal(input.upper);
    }
    if (basis === 'Percentage') {
      if (input.rate === undefined || new Prisma.Decimal(input.rate).lte(0))
        errors.push({ pointer: '/rate', code: 'required' });
      if (input.baseAmount === undefined)
        errors.push({ pointer: '/baseAmount', code: 'required' });
      if (input.rate !== undefined && input.baseAmount !== undefined) {
        rate = new Prisma.Decimal(input.rate);
        baseAmount = new Prisma.Decimal(input.baseAmount);
        cost = baseAmount
          .mul(rate)
          .div(100)
          .toDecimalPlaces(digits ?? 2, Prisma.Decimal.ROUND_HALF_UP);
      }
    }
    if (basis === 'Unknown') cost = new Prisma.Decimal(0);
    const departments = [
      ...new Set(
        input.departments ?? (input.department ? [input.department] : []),
      ),
    ];
    const toolId = input.toolId?.toLowerCase() ?? null;
    if (
      toolId &&
      !(await this.prisma.workspaceTool.findFirst({
        where: {
          id: toolId,
          workspaceId,
          ...(toolId === linkedId ? {} : seen(member)),
        },
        select: { id: true },
      }))
    )
      errors.push({ pointer: '/toolId', code: 'unknownTool' });
    if (errors.length || !renewal)
      throw new Problem(
        422,
        'VALIDATION_FAILED',
        'Some fields need attention.',
        errors,
      );
    return {
      name: input.name,
      description: input.description ?? '',
      category: input.category,
      department: departments[0] ?? null,
      departments,
      toolId,
      status: statusToDb[input.status],
      costAmount: cost,
      basis: basisToDb[basis],
      upperAmount: upper,
      rate,
      baseAmount,
      currency: input.cost.currency,
      cycle: cycleToDb[input.cycle],
      renewal,
      plan: input.plan,
      seats: input.seats,
    };
  }

  // The dates to decide by. What the request leaves out stays as it is, so
  // an app that does not know these fields cannot clear them.
  private decision(
    input: SubscriptionInput,
    renewal: Date,
    current?: SubscriptionRow,
  ) {
    const errors: ProblemField[] = [];
    const read = (
      key: 'cancelBy' | 'trialEnds',
      kept: Date | null,
    ): Date | null => {
      const value = input[key];
      if (value === undefined) return kept;
      if (value === null) return null;
      const date = calendarDate(value);
      if (!date) errors.push({ pointer: `/${key}`, code: 'invalidDate' });
      return date ?? null;
    };
    const cancelBy = read(
      'cancelBy',
      current ? moveCancelBy(current.cancelBy, current.renewal, renewal) : null,
    );
    const trialEnds = read('trialEnds', current?.trialEnds ?? null);
    if (cancelBy && cancelBy > renewal)
      errors.push({ pointer: '/cancelBy', code: 'afterRenewal' });
    if (errors.length)
      throw new Problem(
        422,
        'VALIDATION_FAILED',
        'Some fields need attention.',
        errors,
      );
    return {
      cancelBy,
      trialEnds,
      autoRenew:
        input.autoRenew === undefined
          ? (current?.autoRenew ?? null)
          : input.autoRenew,
    };
  }

  async list(
    workspaceId: string,
    userId: string,
    query: SubscriptionListQuery,
  ) {
    const member = await this.workspaces.member(workspaceId, userId);
    const limit = query.limit ?? PAGE_DEFAULT;
    const sort = query.sort ?? 'modified';
    const filters: Prisma.WorkspaceSubscriptionWhereInput[] = [
      { workspaceId },
      seen(member),
      { archivedAt: query.archived ? { not: null } : null },
    ];
    if (query.q)
      filters.push({
        OR: [
          { name: { contains: query.q, mode: 'insensitive' } },
          { description: { contains: query.q, mode: 'insensitive' } },
          { plan: { contains: query.q, mode: 'insensitive' } },
        ],
      });
    if (query.favorite !== undefined) {
      const marked = await this.prisma.workspaceFavorite.findMany({
        where: { workspaceId, userId, targetKind: TargetKind.SUBSCRIPTION },
        select: { targetId: true },
      });
      const ids = marked.map(({ targetId }) => targetId);
      filters.push({ id: query.favorite ? { in: ids } : { notIn: ids } });
    }
    if (query.category) filters.push({ category: query.category });
    if (query.department) filters.push({ department: query.department });
    if (query.toolId) filters.push({ toolId: query.toolId });
    if (query.status) filters.push({ status: statusToDb[query.status] });
    if (query.currency) filters.push({ currency: query.currency });
    if (query.dueBy) {
      const dueBy = calendarDate(query.dueBy);
      if (!dueBy)
        throw new Problem(400, 'INVALID_REQUEST', 'The request is not valid.', [
          { pointer: '/dueBy', code: 'invalidDate' },
        ]);
      filters.push({ renewal: { lte: dueBy } });
    }
    const {
      q,
      category,
      department,
      archived,
      favorite,
      toolId,
      status,
      dueBy,
      currency,
    } = query;
    const scope = digest([
      'subscriptions',
      userId,
      workspaceId,
      {
        q,
        category,
        department,
        archived,
        favorite,
        toolId,
        status,
        dueBy,
        currency,
        sort,
      },
    ]).slice(0, 24);
    if (query.cursor) {
      const [key, id] = decodeCursor(query.cursor, scope);
      filters.push(
        sort === 'name'
          ? { OR: [{ name: { gt: key } }, { name: key, id: { gt: id } }] }
          : {
              OR: [
                { updatedAt: { lt: dateKey(key) } },
                { updatedAt: dateKey(key), id: { lt: id } },
              ],
            },
      );
    }
    const rows = await this.prisma.workspaceSubscription.findMany({
      where: { AND: filters },
      orderBy:
        sort === 'name'
          ? [{ name: 'asc' }, { id: 'asc' }]
          : [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      entries: page.map(subscriptionBody),
      ...(rows.length > limit && last
        ? {
            nextCursor: encodeCursor(scope, [
              sort === 'name' ? last.name : last.updatedAt.toISOString(),
              last.id,
            ]),
          }
        : {}),
    };
  }

  async get(workspaceId: string, userId: string, id: string) {
    const member = await this.workspaces.member(workspaceId, userId);
    const row = await this.prisma.workspaceSubscription.findFirst({
      where: { id, workspaceId, ...seen(member) },
    });
    if (!row) throw unavailable();
    return row;
  }

  async create(
    workspaceId: string,
    userId: string,
    idempotencyKey: string,
    input: SubscriptionInput,
  ) {
    const member = await this.workspaces.member(workspaceId, userId);
    checkChange(member, { assigneeId: null });
    const fields = await this.fields(workspaceId, member, input);
    const data = {
      ...fields,
      ...this.decision(input, fields.renewal),
      branch: input.branch ?? null,
      assigneeId: input.assigneeId ?? null,
    };
    const requestHash = digest({
      ...data,
      costAmount: data.costAmount.toString(),
    });
    const key = {
      workspaceId_createdById_idempotencyKey: {
        workspaceId,
        createdById: userId,
        idempotencyKey,
      },
    };
    const replay = async () => {
      const earlier = await this.prisma.workspaceSubscription.findUnique({
        where: key,
      });
      if (earlier && earlier.requestHash !== requestHash)
        throw new Problem(
          409,
          'IDEMPOTENCY_KEY_REUSED',
          'This Idempotency-Key was already used for a different request.',
        );
      return earlier ?? undefined;
    };
    const earlier = await replay();
    if (earlier) return earlier;
    try {
      return await this.prisma.$transaction(async (tx) => {
        await checkBranch(tx, workspaceId, member, data.branch);
        await checkAssignee(tx, workspaceId, member, data.assigneeId);
        const row = await tx.workspaceSubscription.create({
          data: {
            ...data,
            anchorDay: data.renewal.getUTCDate(),
            workspaceId,
            createdById: userId,
            idempotencyKey,
            requestHash,
          },
        });
        await recordActivity(tx, workspaceId, userId, 'subscription.created', {
          kind: 'subscription',
          id: row.id,
        });
        return row;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const raced = await replay();
        if (raced) return raced;
      }
      throw error;
    }
  }

  async update(
    workspaceId: string,
    userId: string,
    id: string,
    expectedRevision: number,
    input: SubscriptionInput,
  ) {
    const member = await this.workspaces.member(workspaceId, userId);
    checkChange(member, { assigneeId: null });
    const current = await this.prisma.workspaceSubscription.findFirst({
      where: { id, workspaceId },
    });
    if (!current || !canSee(member, current)) throw unavailable();
    checkChange(member, current);
    if (current.revision !== expectedRevision) throw new Problem(412);
    const branch = input.branch === undefined ? current.branch : input.branch;
    const assigneeId =
      input.assigneeId === undefined ? current.assigneeId : input.assigneeId;
    const fields = await this.fields(
      workspaceId,
      member,
      input,
      current.toolId,
    );
    const data = {
      ...fields,
      ...this.decision(input, fields.renewal, current),
      branch,
      assigneeId,
    };
    // Setting a new renewal date explicitly also sets a new anchor day.
    const anchorDay =
      data.renewal.getTime() === current.renewal.getTime()
        ? current.anchorDay
        : data.renewal.getUTCDate();
    const count = await this.prisma.$transaction(async (tx) => {
      await checkBranch(tx, workspaceId, member, branch, current.branch);
      await checkAssignee(
        tx,
        workspaceId,
        member,
        assigneeId,
        current.assigneeId,
      );
      const result = await tx.workspaceSubscription.updateMany({
        where: { id, workspaceId, revision: expectedRevision },
        data: { ...data, anchorDay, revision: { increment: 1 } },
      });
      if (result.count)
        await recordActivity(tx, workspaceId, userId, 'subscription.updated', {
          kind: 'subscription',
          id,
        });
      return result.count;
    });
    if (!count) throw new Problem(412);
    return this.get(workspaceId, userId, id);
  }

  async remove(
    workspaceId: string,
    userId: string,
    id: string,
    expectedRevision: number,
  ) {
    const member = await this.workspaces.member(workspaceId, userId);
    checkChange(member, { assigneeId: null });
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.workspaceSubscription.findFirst({
        where: { id, workspaceId },
        select: {
          revision: true,
          archivedAt: true,
          branch: true,
          assigneeId: true,
          _count: { select: { payments: true } },
        },
      });
      if (!row || !canSee(member, row)) throw unavailable();
      checkChange(member, row);
      if (row.revision !== expectedRevision) throw new Problem(412);
      if (!row.archivedAt)
        throw new Problem(
          409,
          'NOT_ARCHIVED',
          'Move the subscription to Trash before deleting it.',
        );
      if (row._count.payments)
        throw new Problem(
          409,
          'HAS_PAYMENTS',
          'A subscription with payment history stays in Trash so its records are kept.',
        );
      const { count } = await tx.workspaceSubscription.deleteMany({
        where: { id, workspaceId, revision: expectedRevision },
      });
      if (!count) throw new Problem(412);
      await tx.workspaceFavorite.deleteMany({
        where: {
          workspaceId,
          targetKind: TargetKind.SUBSCRIPTION,
          targetId: id,
        },
      });
      await dropAttachments(tx, workspaceId, TargetKind.SUBSCRIPTION, id);
      await recordActivity(tx, workspaceId, userId, 'subscription.deleted');
    });
  }
}
