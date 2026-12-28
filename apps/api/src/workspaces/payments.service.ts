import { Injectable } from '@nestjs/common';

import { PrismaService } from '../prisma/index.js';
import {
  Prisma,
  SubscriptionStatus,
  WorkspaceRole,
} from '../generated/prisma/client.js';

import {
  type MoneyInput,
  PAGE_DEFAULT,
  type PageQuery,
  type PaymentInput,
  type RenewalInput,
  type ReversalInput,
  type SettlementInput,
} from './dto.js';
import { reversal, settle, today, type LedgerEntry } from './ledger.js';
import {
  dateKey,
  decodeCursor,
  digest,
  encodeCursor,
  unavailable,
} from './paging.js';
import { canSee, checkChange } from './access.js';
import { recordActivity } from './activity.js';
import { Problem, type ProblemField } from './problem.js';
import { moveCancelBy, nextDue } from './schedule.js';
import { calendarDate, currencyDigits } from './subscriptions.service.js';
import { WorkspacesService } from './workspaces.service.js';

type PaymentRow = Prisma.SubscriptionPaymentGetPayload<{
  include: { renewal: { select: { id: true } } };
}>;
type RenewalRow = Prisma.SubscriptionRenewalGetPayload<object>;

const day = (date: Date) => date.toISOString().slice(0, 10);
const money = (amount: Prisma.Decimal, currency: string) => ({
  amount: amount.toFixed(currencyDigits(currency) ?? 2),
  currency,
});

export function paymentBody(row: PaymentRow) {
  return {
    id: row.id,
    subscriptionId: row.subscriptionId,
    createdAt: row.createdAt.toISOString(),
    actorId: row.actorId,
    date: day(row.date),
    amount: money(row.amount, row.currency),
    // A reversal's reason is shown as its note.
    ...((row.reason ?? row.note) ? { note: row.reason ?? row.note } : {}),
    ...(row.reversesId ? { reversesId: row.reversesId } : {}),
    ...(row.renewal ? { renewalId: row.renewal.id } : {}),
    sequence: row.sequence,
    action: actionFromDb[row.action],
    ...(row.dueOn ? { dueOn: day(row.dueOn) } : {}),
    ...(row.actualAmount
      ? { actual: money(row.actualAmount, row.currency) }
      : {}),
    ...(row.waivedAmount
      ? { waived: money(row.waivedAmount, row.currency) }
      : {}),
    ...(row.movedTo ? { movedTo: day(row.movedTo) } : {}),
    ...(row.billBase ? { billBase: money(row.billBase, row.currency) } : {}),
    ...(row.billRate ? { billRate: row.billRate.toFixed(2) } : {}),
    ...(row.cycleAtEntry ? { cycleAtEntry: cycleName[row.cycleAtEntry] } : {}),
    ...(row.originalAnchor ? { originalAnchor: row.originalAnchor } : {}),
    ...(row.planName ? { planName: row.planName } : {}),
    ...(row.planLabel ? { planLabel: row.planLabel } : {}),
  };
}

export const actionFromDb = {
  PAYMENT: 'Payment',
  WAIVER: 'Waiver',
  REVERSAL: 'Reversal',
} as const;
export const cycleName = {
  WEEKLY: 'Weekly',
  MONTHLY: 'Monthly',
  QUARTERLY: 'Quarterly',
  YEARLY: 'Yearly',
} as const;

// The next place in a subscription's ledger. Callers hold the revision
// lock, so two writers cannot take the same number.
async function nextSequence(
  tx: Prisma.TransactionClient,
  subscriptionId: string,
) {
  const last = await tx.subscriptionPayment.aggregate({
    where: { subscriptionId },
    _max: { sequence: true },
  });
  return (last._max.sequence ?? 0) + 1;
}

export const ledgerSelect = {
  id: true,
  sequence: true,
  action: true,
  amount: true,
  actualAmount: true,
  dueOn: true,
  movedTo: true,
  reversesId: true,
  cycleAtEntry: true,
  originalAnchor: true,
  waivedAmount: true,
} as const;
async function ledger(
  tx: Prisma.TransactionClient,
  subscriptionId: string,
): Promise<LedgerEntry[]> {
  return tx.subscriptionPayment.findMany({
    where: { subscriptionId },
    select: ledgerSelect,
    orderBy: [{ sequence: 'asc' }, { createdAt: 'asc' }],
  });
}

export function renewalBody(row: RenewalRow) {
  return {
    id: row.id,
    subscriptionId: row.subscriptionId,
    createdAt: row.createdAt.toISOString(),
    actorId: row.actorId,
    due: day(row.due),
    nextDue: day(row.nextDue),
    expected: money(row.expectedAmount, row.currency),
    ...(row.paymentId ? { paymentId: row.paymentId } : {}),
  };
}

const withRenewal = { renewal: { select: { id: true } } } as const;
const reused = () =>
  new Problem(
    409,
    'IDEMPOTENCY_KEY_REUSED',
    'This Idempotency-Key was already used for a different request.',
  );
const invalid = (errors: ProblemField[]) =>
  new Problem(422, 'VALIDATION_FAILED', 'Some fields need attention.', errors);

function checkMoney(value: MoneyInput, pointer: string): ProblemField[] {
  const digits = currencyDigits(value.currency);
  if (digits === undefined)
    return [{ pointer: `${pointer}/currency`, code: 'unknownCurrency' }];
  if ((value.amount.split('.')[1] ?? '').length > digits)
    return [{ pointer: `${pointer}/amount`, code: 'precision' }];
  if (new Prisma.Decimal(value.amount).lte(0))
    return [{ pointer: `${pointer}/amount`, code: 'positive' }];
  return [];
}

// A ledger holds one currency, the subscription's: its lines are added up.
function paymentData(input: PaymentInput, currency: string, pointer = '') {
  const date = calendarDate(input.date);
  const errors = [
    ...checkMoney(input.amount, `${pointer}/amount`),
    ...(input.amount.currency === currency
      ? []
      : [{ pointer: `${pointer}/amount/currency`, code: 'otherCurrency' }]),
    ...(date ? [] : [{ pointer: `${pointer}/date`, code: 'invalidDate' }]),
  ];
  if (errors.length || !date) throw invalid(errors);
  return {
    date,
    amount: new Prisma.Decimal(input.amount.amount),
    currency: input.amount.currency,
    note: input.note ?? '',
  };
}

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workspaces: WorkspacesService,
  ) {}

  // Recording or reversing money needs the Supervisor role.
  private async treasurer(workspaceId: string, userId: string) {
    if (
      (await this.workspaces.role(workspaceId, userId)) !==
      WorkspaceRole.SUPERVISOR
    )
      throw new Problem(
        403,
        'FORBIDDEN',
        'Only a supervisor can record or reverse payments.',
      );
  }

  private async subscription(workspaceId: string, id: string) {
    const row = await this.prisma.workspaceSubscription.findFirst({
      where: { id, workspaceId },
    });
    if (!row) throw unavailable();
    return row;
  }

  // Bumps the subscription revision inside the transaction, so every change
  // to the agreement and its history is checked against If-Match.
  private async claim(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    id: string,
    revision: number,
    data: Prisma.WorkspaceSubscriptionUpdateManyMutationInput = {},
  ) {
    const { count } = await tx.workspaceSubscription.updateMany({
      where: { id, workspaceId, revision },
      data: { ...data, revision: { increment: 1 } },
    });
    if (!count) throw new Problem(412);
  }

  private page<T extends { createdAt: Date; id: string }>(
    rows: T[],
    limit: number,
    scope: string,
  ) {
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      page,
      nextCursor:
        rows.length > limit && last
          ? encodeCursor(scope, [last.createdAt.toISOString(), last.id])
          : undefined,
    };
  }

  private after(cursor: string | undefined, scope: string) {
    if (!cursor) return {};
    const [key, id] = decodeCursor(cursor, scope);
    return {
      OR: [
        { createdAt: { lt: dateKey(key) } },
        { createdAt: dateKey(key), id: { lt: id } },
      ],
    };
  }

  async payments(
    workspaceId: string,
    userId: string,
    subscriptionId: string,
    query: PageQuery,
  ) {
    const member = await this.workspaces.member(workspaceId, userId);
    if (!canSee(member, await this.subscription(workspaceId, subscriptionId)))
      throw unavailable();
    const limit = query.limit ?? PAGE_DEFAULT;
    const scope = digest(['payments', userId, subscriptionId]).slice(0, 24);
    const rows = await this.prisma.subscriptionPayment.findMany({
      where: { subscriptionId, ...this.after(query.cursor, scope) },
      include: withRenewal,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    const { page, nextCursor } = this.page(rows, limit, scope);
    return {
      entries: page.map(paymentBody),
      ...(nextCursor ? { nextCursor } : {}),
    };
  }

  async renewals(
    workspaceId: string,
    userId: string,
    subscriptionId: string,
    query: PageQuery,
  ) {
    const member = await this.workspaces.member(workspaceId, userId);
    if (!canSee(member, await this.subscription(workspaceId, subscriptionId)))
      throw unavailable();
    const limit = query.limit ?? PAGE_DEFAULT;
    const scope = digest(['renewals', userId, subscriptionId]).slice(0, 24);
    const rows = await this.prisma.subscriptionRenewal.findMany({
      where: { subscriptionId, ...this.after(query.cursor, scope) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    const { page, nextCursor } = this.page(rows, limit, scope);
    return {
      entries: page.map(renewalBody),
      ...(nextCursor ? { nextCursor } : {}),
    };
  }

  private async replayPayment(
    subscriptionId: string,
    actorId: string,
    idempotencyKey: string,
    requestHash: string,
  ) {
    const earlier = await this.prisma.subscriptionPayment.findUnique({
      where: {
        subscriptionId_actorId_idempotencyKey: {
          subscriptionId,
          actorId,
          idempotencyKey,
        },
      },
      include: withRenewal,
    });
    if (earlier && earlier.requestHash !== requestHash) throw reused();
    return earlier ?? undefined;
  }

  async recordPayment(
    workspaceId: string,
    userId: string,
    subscriptionId: string,
    idempotencyKey: string,
    revision: number,
    input: PaymentInput,
  ) {
    await this.treasurer(workspaceId, userId);
    const { currency } = await this.subscription(workspaceId, subscriptionId);
    const data = paymentData(input, currency);
    const requestHash = digest([
      'payment',
      { ...data, amount: data.amount.toString() },
    ]);
    const earlier = await this.replayPayment(
      subscriptionId,
      userId,
      idempotencyKey,
      requestHash,
    );
    if (earlier) return earlier;
    return this.prisma.$transaction(async (tx) => {
      await this.claim(tx, workspaceId, subscriptionId, revision);
      await recordActivity(tx, workspaceId, userId, 'payment.recorded', {
        kind: 'subscription',
        id: subscriptionId,
      });
      return tx.subscriptionPayment.create({
        data: {
          ...data,
          subscriptionId,
          actorId: userId,
          idempotencyKey,
          requestHash,
          sequence: await nextSequence(tx, subscriptionId),
        },
        include: withRenewal,
      });
    });
  }

  async reverse(
    workspaceId: string,
    userId: string,
    subscriptionId: string,
    paymentId: string,
    idempotencyKey: string,
    revision: number,
    input: ReversalInput,
  ) {
    await this.treasurer(workspaceId, userId);
    await this.subscription(workspaceId, subscriptionId);
    const date = calendarDate(input.date);
    if (!date) throw invalid([{ pointer: '/date', code: 'invalidDate' }]);
    const requestHash = digest([
      'reversal',
      paymentId,
      input.date,
      input.reason,
    ]);
    const earlier = await this.replayPayment(
      subscriptionId,
      userId,
      idempotencyKey,
      requestHash,
    );
    if (earlier) return earlier;
    const original = await this.prisma.subscriptionPayment.findFirst({
      where: { id: paymentId, subscriptionId },
      include: { reversedBy: { select: { id: true } } },
    });
    if (!original) throw unavailable();
    if (original.reversesId)
      throw new Problem(
        409,
        'NOT_REVERSIBLE',
        'A reversal cannot itself be reversed.',
      );
    if (original.reversedBy)
      throw new Problem(
        409,
        'ALREADY_REVERSED',
        'This payment has already been reversed.',
      );
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.claim(tx, workspaceId, subscriptionId, revision);
        // A settlement line undoes its period: it must be the latest entry,
        // and the schedule it moved returns to the period it paid.
        let restore: { renewal: Date; anchorDay: number } | undefined;
        if (original.dueOn) {
          const plan = await tx.workspaceSubscription.findUniqueOrThrow({
            where: { id: subscriptionId },
          });
          restore = reversal(
            plan,
            await ledger(tx, subscriptionId),
            original.id,
          );
          await tx.workspaceSubscription.update({
            where: { id: subscriptionId },
            data: {
              renewal: restore.renewal,
              anchorDay: restore.anchorDay,
              cancelBy: moveCancelBy(
                plan.cancelBy,
                plan.renewal,
                restore.renewal,
              ),
            },
          });
        }
        await recordActivity(tx, workspaceId, userId, 'payment.reversed', {
          kind: 'subscription',
          id: subscriptionId,
        });
        return tx.subscriptionPayment.create({
          data: {
            subscriptionId,
            actorId: userId,
            date,
            amount: original.amount,
            currency: original.currency,
            reversesId: original.id,
            reason: input.reason,
            idempotencyKey,
            requestHash,
            sequence: await nextSequence(tx, subscriptionId),
            action: 'REVERSAL',
            dueOn: original.dueOn,
            actualAmount: original.actualAmount,
            waivedAmount: original.waivedAmount,
            cycleAtEntry: original.cycleAtEntry,
            originalAnchor: original.originalAnchor,
            planName: original.planName,
            planLabel: original.planLabel,
          },
          include: withRenewal,
        });
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        throw new Problem(
          409,
          'ALREADY_REVERSED',
          'This payment has already been reversed.',
        );
      throw error;
    }
  }

  async renew(
    workspaceId: string,
    userId: string,
    subscriptionId: string,
    idempotencyKey: string,
    revision: number,
    input: RenewalInput,
  ) {
    if (input.payment && input.existingPaymentId)
      throw invalid([{ pointer: '/existingPaymentId', code: 'exclusive' }]);
    if (input.payment) await this.treasurer(workspaceId, userId);
    else await this.workspaces.editor(workspaceId, userId);
    const member = await this.workspaces.member(workspaceId, userId);
    const subscription = await this.subscription(workspaceId, subscriptionId);
    if (!canSee(member, subscription)) throw unavailable();
    checkChange(member, subscription);
    const expectedDue = calendarDate(input.expectedDue);
    if (!expectedDue)
      throw invalid([{ pointer: '/expectedDue', code: 'invalidDate' }]);
    const payment = input.payment
      ? paymentData(input.payment, subscription.currency, '/payment')
      : undefined;
    const requestHash = digest([
      'renewal',
      input.expectedDue,
      payment ? { ...payment, amount: payment.amount.toString() } : null,
      input.existingPaymentId ?? null,
    ]);
    const earlier = await this.prisma.subscriptionRenewal.findUnique({
      where: {
        subscriptionId_actorId_idempotencyKey: {
          subscriptionId,
          actorId: userId,
          idempotencyKey,
        },
      },
    });
    if (earlier) {
      if (earlier.requestHash !== requestHash) throw reused();
      return earlier;
    }
    if (
      subscription.status !== SubscriptionStatus.ACTIVE ||
      subscription.archivedAt
    )
      throw new Problem(
        409,
        'NOT_ACTIVE',
        'Only an active subscription can be renewed.',
      );
    if (subscription.renewal.getTime() !== expectedDue.getTime())
      throw new Problem(
        409,
        'UNEXPECTED_DUE_DATE',
        'The renewal date changed. Review the subscription before confirming.',
      );
    const due = subscription.renewal;
    const next = nextDue(due, subscription.cycle, subscription.anchorDay);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.claim(tx, workspaceId, subscriptionId, revision, {
          renewal: next,
          cancelBy: moveCancelBy(subscription.cancelBy, due, next),
        });
        await recordActivity(tx, workspaceId, userId, 'renewal.confirmed', {
          kind: 'subscription',
          id: subscriptionId,
        });
        let paymentId: string | undefined;
        if (payment) {
          const created = await tx.subscriptionPayment.create({
            data: {
              ...payment,
              subscriptionId,
              actorId: userId,
              requestHash,
              sequence: await nextSequence(tx, subscriptionId),
            },
          });
          paymentId = created.id;
        } else if (input.existingPaymentId) {
          const existing = await tx.subscriptionPayment.findFirst({
            where: { id: input.existingPaymentId, subscriptionId },
            include: {
              renewal: { select: { id: true } },
              reversedBy: { select: { id: true } },
            },
          });
          if (
            !existing ||
            existing.reversesId ||
            existing.reversedBy ||
            existing.renewal ||
            existing.currency !== subscription.currency
          )
            throw invalid([
              { pointer: '/existingPaymentId', code: 'unavailablePayment' },
            ]);
          paymentId = existing.id;
        }
        return tx.subscriptionRenewal.create({
          data: {
            subscriptionId,
            actorId: userId,
            due,
            nextDue: next,
            expectedAmount: subscription.costAmount,
            currency: subscription.currency,
            paymentId,
            idempotencyKey,
            requestHash,
          },
        });
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        throw new Problem(
          409,
          'ALREADY_RENEWED',
          'This period was already confirmed.',
        );
      throw error;
    }
  }

  // Pays part or all of the current period, or waives what is left.
  async settle(
    workspaceId: string,
    userId: string,
    subscriptionId: string,
    idempotencyKey: string,
    revision: number,
    input: SettlementInput,
  ) {
    await this.treasurer(workspaceId, userId);
    const subscription = await this.subscription(workspaceId, subscriptionId);
    const digits = currencyDigits(subscription.currency) ?? 2;
    const date = calendarDate(input.date);
    const errors: ProblemField[] = date
      ? []
      : [{ pointer: '/date', code: 'invalidDate' }];
    for (const [key, value] of [
      ['amount', input.amount],
      ['actual', input.actual],
      ['billBase', input.billBase],
    ] as const)
      if (value !== undefined && (value.split('.')[1] ?? '').length > digits)
        errors.push({ pointer: `/${key}`, code: 'precision' });
    if (errors.length || !date) throw invalid(errors);
    const requestHash = digest(['settlement', input]);
    const earlier = await this.replayPayment(
      subscriptionId,
      userId,
      idempotencyKey,
      requestHash,
    );
    if (earlier) return earlier;
    if (
      subscription.status !== SubscriptionStatus.ACTIVE ||
      subscription.archivedAt
    )
      throw new Problem(
        409,
        'NOT_ACTIVE',
        'Only an active plan can accept a payment.',
      );
    const workspace = await this.prisma.workspace.findUniqueOrThrow({
      where: { id: workspaceId },
      select: { timeZone: true },
    });
    const D = Prisma.Decimal;
    return this.prisma.$transaction(async (tx) => {
      await this.claim(tx, workspaceId, subscriptionId, revision);
      const plan = await tx.workspaceSubscription.findUniqueOrThrow({
        where: { id: subscriptionId },
      });
      const outcome = settle(
        plan,
        await ledger(tx, subscriptionId),
        {
          date,
          amount: new D(input.amount),
          actual: input.actual === undefined ? undefined : new D(input.actual),
          billBase:
            input.billBase === undefined ? undefined : new D(input.billBase),
          waive: input.waive ?? false,
          note: input.note ?? '',
        },
        today(workspace.timeZone),
        digits,
      );
      const { nextRenewal, ...line } = outcome;
      if (nextRenewal.getTime() !== plan.renewal.getTime())
        await tx.workspaceSubscription.update({
          where: { id: subscriptionId },
          data: {
            renewal: nextRenewal,
            cancelBy: moveCancelBy(plan.cancelBy, plan.renewal, nextRenewal),
          },
        });
      await recordActivity(
        tx,
        workspaceId,
        userId,
        input.waive ? 'payment.waived' : 'payment.recorded',
        { kind: 'subscription', id: subscriptionId },
      );
      return tx.subscriptionPayment.create({
        data: {
          ...line,
          subscriptionId,
          actorId: userId,
          date,
          amount: new D(input.amount),
          currency: plan.currency,
          note: input.note ?? '',
          planName: plan.name,
          planLabel: plan.plan,
          idempotencyKey,
          requestHash,
          sequence: await nextSequence(tx, subscriptionId),
        },
        include: withRenewal,
      });
    });
  }
}
