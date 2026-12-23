import { Injectable } from '@nestjs/common';

import { PrismaService } from '../prisma/index.js';
import { Prisma, WorkspaceRole } from '../generated/prisma/client.js';

import { canSee } from './access.js';
import { recordActivity } from './activity.js';
import {
  PAGE_DEFAULT,
  type PageQuery,
  type ReversalInput,
  type SettlementInput,
} from './dto.js';
import {
  activeRecord,
  billOf,
  isExpense,
  movedRecord,
  recordLedger,
} from './expenses.js';
import { reversal, settle, today } from './ledger.js';
import {
  dateKey,
  decodeCursor,
  digest,
  encodeCursor,
  unavailable,
} from './paging.js';
import { actionFromDb, cycleName } from './payments.service.js';
import { Problem, type ProblemField } from './problem.js';
import { snapshot } from './records.service.js';
import { calendarDate, currencyDigits } from './subscriptions.service.js';
import { WorkspacesService } from './workspaces.service.js';

type PaymentRow = Prisma.WorkspaceRecordPaymentGetPayload<object>;
type RecordRow = Prisma.WorkspaceRecordGetPayload<object>;

const day = (date: Date) => date.toISOString().slice(0, 10);
const money = (amount: Prisma.Decimal, currency: string) => ({
  amount: amount.toFixed(currencyDigits(currency) ?? 2),
  currency,
});

export function recordPaymentBody(row: PaymentRow) {
  return {
    id: row.id,
    recordId: row.recordId,
    createdAt: row.createdAt.toISOString(),
    actorId: row.actorId,
    date: day(row.date),
    amount: money(row.amount, row.currency),
    ...((row.reason ?? row.note) ? { note: row.reason ?? row.note } : {}),
    ...(row.reversesId ? { reversesId: row.reversesId } : {}),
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
  };
}

const invalid = (errors: ProblemField[]) =>
  new Problem(422, 'VALIDATION_FAILED', 'Some fields need attention.', errors);

// Payments against expense records. As for subscriptions, these are records
// only: nothing here charges, refunds or contacts a vendor. Whoever may work
// on the record may log its payments, as in the tracker.
@Injectable()
export class RecordPaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workspaces: WorkspacesService,
  ) {}

  private async record(workspaceId: string, userId: string, id: string) {
    const member = await this.workspaces.member(workspaceId, userId);
    const record = await this.prisma.workspaceRecord.findFirst({
      where: { id, workspaceId },
    });
    if (!record || !canSee(member, record)) throw unavailable();
    return { role: member.role, record };
  }

  private checkLogger(role: WorkspaceRole, userId: string, record: RecordRow) {
    if (role === WorkspaceRole.VIEWER) throw new Problem(403);
    if (
      role === WorkspaceRole.STAFF &&
      record.assigneeId &&
      record.assigneeId !== userId
    )
      throw new Problem(
        403,
        'ASSIGNED_ELSEWHERE',
        'This record is assigned to someone else.',
      );
  }

  async payments(
    workspaceId: string,
    userId: string,
    recordId: string,
    query: PageQuery,
  ) {
    await this.record(workspaceId, userId, recordId);
    const limit = query.limit ?? PAGE_DEFAULT;
    const scope = digest(['record-payments', userId, recordId]).slice(0, 24);
    let after = {};
    if (query.cursor) {
      const [key, id] = decodeCursor(query.cursor, scope);
      after = {
        OR: [
          { createdAt: { lt: dateKey(key) } },
          { createdAt: dateKey(key), id: { lt: id } },
        ],
      };
    }
    const rows = await this.prisma.workspaceRecordPayment.findMany({
      where: { recordId, ...after },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      entries: page.map(recordPaymentBody),
      ...(rows.length > limit && last
        ? {
            nextCursor: encodeCursor(scope, [
              last.createdAt.toISOString(),
              last.id,
            ]),
          }
        : {}),
    };
  }

  private async replay(
    recordId: string,
    actorId: string,
    idempotencyKey: string,
    requestHash: string,
  ) {
    const earlier = await this.prisma.workspaceRecordPayment.findUnique({
      where: {
        recordId_actorId_idempotencyKey: { recordId, actorId, idempotencyKey },
      },
    });
    if (earlier && earlier.requestHash !== requestHash)
      throw new Problem(
        409,
        'IDEMPOTENCY_KEY_REUSED',
        'This Idempotency-Key was already used for a different request.',
      );
    return earlier ?? undefined;
  }

  // Moves the record on with its ledger, under the same revision check as
  // an edit, and keeps the result in its revision history.
  private async moveRecord(
    tx: Prisma.TransactionClient,
    record: RecordRow,
    revision: number,
    userId: string,
    data: ReturnType<typeof movedRecord>,
  ) {
    const { count } = await tx.workspaceRecord.updateMany({
      where: { id: record.id, workspaceId: record.workspaceId, revision },
      data: {
        values: data.values as Prisma.InputJsonValue,
        followUp: (data.followUp ?? Prisma.DbNull) as Prisma.InputJsonValue,
        progress: (data.progress ?? Prisma.DbNull) as Prisma.InputJsonValue,
        revision: { increment: 1 },
      },
    });
    if (!count) throw new Problem(412);
    const saved = await tx.workspaceRecord.findUniqueOrThrow({
      where: { id: record.id },
    });
    await tx.workspaceRecordRevision.create({
      data: {
        recordId: record.id,
        revision: revision + 1,
        actorId: userId,
        snapshot: snapshot(saved, saved.assigneeId),
      },
    });
  }

  private async nextSequence(tx: Prisma.TransactionClient, recordId: string) {
    const last = await tx.workspaceRecordPayment.aggregate({
      where: { recordId },
      _max: { sequence: true },
    });
    return (last._max.sequence ?? 0) + 1;
  }

  private async timeZone(workspaceId: string) {
    const workspace = await this.prisma.workspace.findUniqueOrThrow({
      where: { id: workspaceId },
      select: { timeZone: true },
    });
    return workspace.timeZone;
  }

  // Pays toward or waives the bill that is due, moving the record's
  // follow-up on once the period is settled.
  async settle(
    workspaceId: string,
    userId: string,
    recordId: string,
    idempotencyKey: string,
    revision: number,
    input: SettlementInput,
  ) {
    const { role, record } = await this.record(workspaceId, userId, recordId);
    this.checkLogger(role, userId, record);
    const date = calendarDate(input.date);
    const errors: ProblemField[] = date
      ? []
      : [{ pointer: '/date', code: 'invalidDate' }];
    for (const [key, value] of [
      ['amount', input.amount],
      ['actual', input.actual],
      ['billBase', input.billBase],
    ] as const)
      if (value !== undefined && (value.split('.')[1] ?? '').length > 2)
        errors.push({ pointer: `/${key}`, code: 'precision' });
    if (errors.length || !date) throw invalid(errors);
    const requestHash = digest(['record-settlement', input]);
    const earlier = await this.replay(
      recordId,
      userId,
      idempotencyKey,
      requestHash,
    );
    if (earlier) return earlier;
    const timeZone = await this.timeZone(workspaceId);
    const D = Prisma.Decimal;
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.workspaceRecord.findUniqueOrThrow({
        where: { id: recordId },
      });
      if (current.revision !== revision) throw new Problem(412);
      const entries = await recordLedger(tx, recordId);
      const { bill } = await billOf(tx, current, entries, timeZone);
      if (!bill.payable)
        throw new Problem(
          409,
          'NOT_PAYABLE',
          'This bill is unavailable or has already closed.',
        );
      const { nextRenewal, ...line } = settle(
        bill.plan,
        entries,
        {
          date,
          amount: new D(input.amount),
          actual: input.actual === undefined ? undefined : new D(input.actual),
          billBase:
            input.billBase === undefined ? undefined : new D(input.billBase),
          waive: input.waive ?? false,
          note: input.note ?? '',
        },
        today(timeZone),
        currencyDigits(bill.currency) ?? 2,
      );
      await this.moveRecord(
        tx,
        current,
        revision,
        userId,
        movedRecord(current, bill, {
          reversal: false,
          moved: !!line.movedTo,
          renewal: nextRenewal,
          anchorDay: bill.plan.anchorDay,
        }),
      );
      await recordActivity(
        tx,
        workspaceId,
        userId,
        input.waive ? 'payment.waived' : 'payment.recorded',
        { kind: 'record', id: recordId },
      );
      return tx.workspaceRecordPayment.create({
        data: {
          ...line,
          recordId,
          actorId: userId,
          date,
          amount: new D(input.amount),
          currency: bill.currency,
          note: input.note ?? '',
          idempotencyKey,
          requestHash,
          sequence: await this.nextSequence(tx, recordId),
        },
      });
    });
  }

  // Undoes the latest line and returns the follow-up to the period it paid.
  async reverse(
    workspaceId: string,
    userId: string,
    recordId: string,
    paymentId: string,
    idempotencyKey: string,
    revision: number,
    input: ReversalInput,
  ) {
    const { role, record } = await this.record(workspaceId, userId, recordId);
    this.checkLogger(role, userId, record);
    const date = calendarDate(input.date);
    if (!date) throw invalid([{ pointer: '/date', code: 'invalidDate' }]);
    const requestHash = digest([
      'record-reversal',
      paymentId,
      input.date,
      input.reason,
    ]);
    const earlier = await this.replay(
      recordId,
      userId,
      idempotencyKey,
      requestHash,
    );
    if (earlier) return earlier;
    const original = await this.prisma.workspaceRecordPayment.findFirst({
      where: { id: paymentId, recordId },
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
    const timeZone = await this.timeZone(workspaceId);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const current = await tx.workspaceRecord.findUniqueOrThrow({
          where: { id: recordId },
        });
        if (current.revision !== revision) throw new Problem(412);
        const entries = await recordLedger(tx, recordId);
        const { definition, bill } = await billOf(
          tx,
          current,
          entries,
          timeZone,
        );
        if (!isExpense(definition) || !activeRecord(current))
          throw new Problem(
            409,
            'NOT_PAYABLE',
            'This bill is unavailable or has already closed.',
          );
        const restore = reversal(bill.plan, entries, original.id);
        await this.moveRecord(
          tx,
          current,
          revision,
          userId,
          movedRecord(current, bill, {
            reversal: true,
            moved: true,
            renewal: restore.renewal,
            anchorDay: restore.anchorDay,
          }),
        );
        await recordActivity(tx, workspaceId, userId, 'payment.reversed', {
          kind: 'record',
          id: recordId,
        });
        return tx.workspaceRecordPayment.create({
          data: {
            recordId,
            actorId: userId,
            date,
            amount: original.amount,
            currency: original.currency,
            reversesId: original.id,
            reason: input.reason,
            idempotencyKey,
            requestHash,
            sequence: await this.nextSequence(tx, recordId),
            action: 'REVERSAL',
            dueOn: original.dueOn,
            actualAmount: original.actualAmount,
            waivedAmount: original.waivedAmount,
            cycleAtEntry: original.cycleAtEntry,
            originalAnchor: original.originalAnchor,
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
          'ALREADY_REVERSED',
          'This payment has already been reversed.',
        );
      throw error;
    }
  }
}
