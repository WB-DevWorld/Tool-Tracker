import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';

import { profiles } from '../auth/public.js';
import { DonLoft, DonLoftError, donloftConfig, sha256 } from '../donloft.js';
import {
  Prisma,
  ReviewState,
  TargetKind,
  WorkspaceRole,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/index.js';

import { type Member, canSee, checkChange } from './access.js';
import { type Kind, kindFromDb, kindToDb, recordActivity } from './activity.js';
import { fileName } from './attachments.js';
import { unavailable } from './paging.js';
import { Problem } from './problem.js';
import { WorkspacesService } from './workspaces.service.js';

// Small enough to arrive within a minute on a slow phone connection, which is
// how long the servers' proxy waits for a request.
export const MAX_BYTES = 10 * 1024 * 1024;
export const MAX_FILES = 20;
const MAX_WORKSPACE_BYTES = 250 * 1024 * 1024;
// Files held in memory at once.
const MAX_AT_ONCE = 5;
const HOUR = 3_600_000;

type Row = Prisma.WorkspaceAttachmentGetPayload<object>;
type Entry = {
  branch: string | null;
  assigneeId: string | null;
  archivedAt: Date | null;
  review?: ReviewState;
};
export type AttachmentTarget = { kind: Kind; id: string; paymentId?: string };

const off = () =>
  new Problem(503, 'ATTACHMENTS_OFF', 'File storage is not set up.');

// Who may add or remove files: whoever may change the item. A submitted
// record is closed, an approved one takes only payment receipts, and only a
// supervisor keeps a subscription's payments, as for the entries themselves.
function checkAttach(
  member: Member,
  entry: Entry,
  kind: TargetKind,
  paymentId?: string | null,
) {
  checkChange(member, entry);
  if (entry.archivedAt)
    throw new Problem(409, 'IN_TRASH', 'Restore this item first.');
  if (
    entry.review === ReviewState.SUBMITTED ||
    (entry.review === ReviewState.APPROVED && !paymentId)
  )
    throw new Problem(
      409,
      'RECORD_LOCKED',
      'This record is waiting for approval or approved.',
    );
  if (
    kind === TargetKind.SUBSCRIPTION &&
    paymentId &&
    member.role !== WorkspaceRole.SUPERVISOR
  )
    throw new Problem(403);
}

const allowed = (check: () => void) => {
  try {
    check();
    return true;
  } catch (error) {
    if (error instanceof Problem) return false;
    throw error;
  }
};

// Files on tools, subscriptions, records and their payments. The bytes live
// in DonLoft, which knows this app but not its users, so every request is
// checked here against the item the file belongs to.
@Injectable()
export class AttachmentsService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger('Attachments');
  private readonly config = donloftConfig();
  private readonly donloft = this.config && new DonLoft(this.config);
  private uploads = 0;
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly workspaces: WorkspacesService,
  ) {}

  onApplicationBootstrap() {
    if (!this.donloft) return;
    const every = Number(process.env.ATTACHMENT_SWEEP_EVERY_MS) || HOUR;
    this.timer = setInterval(() => this.sweepSoon(), every);
    this.timer.unref();
    setTimeout(() => this.sweepSoon(), Math.min(every, 30_000)).unref();
  }

  async onApplicationShutdown() {
    clearInterval(this.timer);
    await this.running;
  }

  private async entry(
    workspaceId: string,
    member: Member,
    kind: TargetKind,
    id: string,
  ): Promise<Entry> {
    const where = { id, workspaceId };
    const select = {
      branch: true,
      assigneeId: true,
      archivedAt: true,
    } as const;
    const entry: Entry | null =
      kind === TargetKind.TOOL
        ? await this.prisma.workspaceTool.findFirst({ where, select })
        : kind === TargetKind.SUBSCRIPTION
          ? await this.prisma.workspaceSubscription.findFirst({ where, select })
          : await this.prisma.workspaceRecord.findFirst({
              where,
              select: { ...select, review: true },
            });
    if (!entry || !canSee(member, entry)) throw unavailable();
    return entry;
  }

  private async checkPayment(kind: TargetKind, id: string, paymentId: string) {
    const found =
      kind === TargetKind.SUBSCRIPTION
        ? await this.prisma.subscriptionPayment.count({
            where: { id: paymentId, subscriptionId: id },
          })
        : kind === TargetKind.RECORD
          ? await this.prisma.workspaceRecordPayment.count({
              where: { id: paymentId, recordId: id },
            })
          : 0;
    if (!found) throw unavailable();
  }

  // Staff remove what they added; supervisors remove any file.
  private canRemove(member: Member, entry: Entry, row: Row) {
    return (
      (member.role === WorkspaceRole.SUPERVISOR ||
        row.createdById === member.userId) &&
      allowed(() => checkAttach(member, entry, row.targetKind, row.paymentId))
    );
  }

  private body(row: Row, member: Member, entry: Entry, by?: string) {
    return {
      id: row.id,
      name: row.name,
      bytes: row.bytes,
      createdAt: row.createdAt.toISOString(),
      ...(by ? { addedBy: by } : {}),
      ...(row.paymentId ? { paymentId: row.paymentId } : {}),
      canRemove: this.canRemove(member, entry, row),
    };
  }

  async list(workspaceId: string, userId: string, target: AttachmentTarget) {
    const member = await this.workspaces.member(workspaceId, userId);
    const targetKind = kindToDb[target.kind];
    const entry = await this.entry(workspaceId, member, targetKind, target.id);
    const rows = await this.prisma.workspaceAttachment.findMany({
      where: {
        workspaceId,
        targetKind,
        targetId: target.id,
        removedAt: null,
        versionId: { not: null },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    const people = rows.length
      ? await profiles(
          this.prisma,
          rows.map((row) => row.createdById),
        )
      : undefined;
    return {
      enabled: !!this.donloft,
      maxBytes: MAX_BYTES,
      canAdd: allowed(() => checkAttach(member, entry, targetKind)),
      canAddReceipt:
        targetKind !== TargetKind.TOOL &&
        allowed(() => checkAttach(member, entry, targetKind, 'any')),
      entries: rows.map((row) =>
        this.body(row, member, entry, people?.get(row.createdById)?.name),
      ),
    };
  }

  // Checks the person's rights before `read` takes in the file, and again
  // when it is written down.
  async add(
    workspaceId: string,
    userId: string,
    idempotencyKey: string,
    target: AttachmentTarget,
    rawName: string,
    read: () => Promise<Buffer<ArrayBuffer>>,
  ) {
    const donloft = this.donloft;
    if (!donloft) throw off();
    const targetKind = kindToDb[target.kind];
    const check = async () => {
      const member = await this.workspaces.member(workspaceId, userId);
      const entry = await this.entry(
        workspaceId,
        member,
        targetKind,
        target.id,
      );
      checkAttach(member, entry, targetKind, target.paymentId);
      if (target.paymentId)
        await this.checkPayment(targetKind, target.id, target.paymentId);
      return { member, entry };
    };
    await check();
    const name = fileName(rawName);
    if (this.uploads >= MAX_AT_ONCE)
      throw new Problem(503, 'ATTACHMENTS_BUSY', 'Try again in a moment.');
    this.uploads++;
    try {
      const data = await read();
      if (!data.length)
        throw new Problem(422, 'EMPTY_FILE', 'This file is empty.');
      const { member, entry } = await check();
      let row = await this.reserve({
        workspaceId,
        createdById: userId,
        idempotencyKey,
        targetKind,
        targetId: target.id,
        paymentId: target.paymentId ?? null,
        name,
        bytes: data.length,
        sha256: sha256(data),
      });
      if (!row.versionId) row = await this.store(donloft, row, data);
      return this.body(row, member, entry);
    } finally {
      this.uploads--;
    }
  }

  // Writes the row that owns the upload, or finds it on a repeat.
  private async reserve(
    data: Prisma.WorkspaceAttachmentUncheckedCreateInput,
  ): Promise<Row> {
    const { workspaceId, targetKind, targetId, createdById, idempotencyKey } =
      data;
    const earlier = await this.prisma.workspaceAttachment.findUnique({
      where: {
        workspaceId_createdById_idempotencyKey: {
          workspaceId,
          createdById,
          idempotencyKey,
        },
      },
    });
    if (earlier) {
      if (
        earlier.targetId !== targetId ||
        earlier.paymentId !== data.paymentId ||
        earlier.name !== data.name ||
        earlier.sha256 !== data.sha256
      )
        throw new Problem(
          409,
          'IDEMPOTENCY_KEY_REUSED',
          'This Idempotency-Key was already used for a different request.',
        );
      if (earlier.removedAt)
        throw new Problem(409, 'UPLOAD_ENDED', 'Start this upload again.');
      return earlier;
    }
    const [count, used] = await Promise.all([
      this.prisma.workspaceAttachment.count({
        where: { workspaceId, targetKind, targetId, removedAt: null },
      }),
      this.prisma.workspaceAttachment.aggregate({
        where: { workspaceId, removedAt: null },
        _sum: { bytes: true },
      }),
    ]);
    if (count >= MAX_FILES)
      throw new Problem(
        409,
        'TOO_MANY_FILES',
        `An item can have up to ${MAX_FILES} files.`,
      );
    if ((used._sum.bytes ?? 0) + data.bytes > MAX_WORKSPACE_BYTES)
      throw new Problem(409, 'STORAGE_FULL', 'File storage is full.');
    try {
      return await this.prisma.workspaceAttachment.create({ data });
    } catch (error) {
      // The same request, sent twice at once.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        throw new Problem(503, 'ATTACHMENTS_BUSY', 'Try again in a moment.');
      throw error;
    }
  }

  private async store(
    donloft: DonLoft,
    row: Row,
    data: Buffer<ArrayBuffer>,
  ): Promise<Row> {
    let file;
    try {
      file = await donloft.put(storedName(row), data, row.id);
    } catch (error) {
      // An upload that DonLoft refused can't be repeated; one whose answer
      // was lost can.
      if (
        error instanceof DonLoftError &&
        [409, 410, 413, 422].includes(error.status)
      )
        await this.prisma.workspaceAttachment.updateMany({
          where: { id: row.id, versionId: null },
          data: { removedAt: new Date() },
        });
      throw this.explain(error);
    }
    const saved = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.workspaceAttachment.updateMany({
        where: { id: row.id, removedAt: null, versionId: null },
        data: file,
      });
      if (count)
        await recordActivity(
          tx,
          row.workspaceId,
          row.createdById,
          'attachment.added',
          { kind: kindFromDb[row.targetKind], id: row.targetId },
        );
      return tx.workspaceAttachment.findUnique({ where: { id: row.id } });
    });
    if (saved && !saved.removedAt) return saved;
    // The item was deleted while its file was on the way.
    await donloft.remove(file.fileId).catch((error: unknown) => {
      this.logger.error(`A file was left in DonLoft: ${reason(error)}`);
    });
    throw unavailable();
  }

  private async find(workspaceId: string, userId: string, id: string) {
    const member = await this.workspaces.member(workspaceId, userId);
    const row = await this.prisma.workspaceAttachment.findFirst({
      where: { id, workspaceId, removedAt: null, versionId: { not: null } },
    });
    if (!row) throw unavailable();
    const entry = await this.entry(
      workspaceId,
      member,
      row.targetKind,
      row.targetId,
    );
    return { member, row, entry };
  }

  async open(
    workspaceId: string,
    userId: string,
    id: string,
    signal: AbortSignal,
  ) {
    const { row } = await this.find(workspaceId, userId, id);
    if (!this.donloft) throw off();
    try {
      const response = await this.donloft.get(
        { fileId: row.fileId!, versionId: row.versionId! },
        signal,
      );
      return { row, response };
    } catch (error) {
      throw this.explain(error);
    }
  }

  async remove(workspaceId: string, userId: string, id: string) {
    const { member, row, entry } = await this.find(workspaceId, userId, id);
    checkAttach(member, entry, row.targetKind, row.paymentId);
    if (!this.canRemove(member, entry, row))
      throw new Problem(
        403,
        'ADDED_BY_ANOTHER',
        'Only a supervisor can remove a file someone else added.',
      );
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.workspaceAttachment.updateMany({
        where: { id, removedAt: null },
        data: { removedAt: new Date() },
      });
      if (count)
        await recordActivity(tx, workspaceId, userId, 'attachment.removed', {
          kind: kindFromDb[row.targetKind],
          id: row.targetId,
        });
    });
    this.sweepSoon();
  }

  private sweepSoon() {
    this.running ??= this.sweep()
      .catch((error: unknown) => {
        this.logger.error(`Clearing up files failed: ${reason(error)}`);
      })
      .finally(() => (this.running = undefined));
  }

  // Moves the files of removed attachments to DonLoft's Trash, and clears up
  // uploads that never finished. What fails stays for the next run.
  private async sweep() {
    const donloft = this.donloft;
    if (!donloft) return;
    const stale = new Date(Date.now() - HOUR);
    await this.prisma.workspaceAttachment.updateMany({
      where: { removedAt: null, versionId: null, createdAt: { lt: stale } },
      data: { removedAt: new Date() },
    });
    const rows = await this.prisma.workspaceAttachment.findMany({
      where: {
        removedAt: { not: null },
        // A younger one without a file may still be arriving.
        OR: [{ fileId: { not: null } }, { createdAt: { lt: stale } }],
      },
      orderBy: { removedAt: 'asc' },
      take: 100,
    });
    let failed: unknown;
    for (const row of rows)
      try {
        const fileId =
          row.fileId ??
          (await donloft.settle(
            storedName(row),
            row.bytes,
            row.sha256,
            row.id,
          ));
        if (fileId) await donloft.remove(fileId);
        await this.prisma.workspaceAttachment.delete({ where: { id: row.id } });
      } catch (error) {
        failed = error;
      }
    if (failed) throw failed;
  }

  // Turns a storage failure into something the person can act on. The log
  // gets the kind of failure, never a file's name.
  private explain(error: unknown) {
    if (error instanceof DonLoftError && error.code === 'quota_exceeded')
      return new Problem(409, 'STORAGE_FULL', 'File storage is full.');
    const safety =
      error instanceof DonLoftError ? safetyProblems[error.code] : undefined;
    if (safety) return new Problem(409, ...safety);
    this.logger.error(`File storage failed: ${reason(error)}`);
    return error instanceof DonLoftError && [401, 403].includes(error.status)
      ? new Problem(503, 'ATTACHMENTS_SETUP', 'File storage needs attention.')
      : new Problem(503, 'ATTACHMENTS_BUSY', 'File storage is not answering.');
  }
}

// DonLoft's file safety checks: what each answer means for the person.
const safetyProblems: Record<string, [code: string, message: string]> = {
  being_checked: ['FILE_CHECKING', 'This file is being checked for viruses.'],
  file_blocked: ['FILE_BLOCKED', 'This file did not pass the virus check.'],
  disguised_program: ['FILE_REFUSED', 'This file is not safe to keep.'],
  archive_bomb: ['FILE_REFUSED', 'This file is not safe to keep.'],
};

// Names are unique in DonLoft's folder, so each starts with its own id.
const storedName = (row: Row) => `${row.id}-${row.name}`;
const reason = (error: unknown) =>
  error instanceof DonLoftError
    ? error.message
    : error instanceof Error
      ? error.name
      : 'unknown';
