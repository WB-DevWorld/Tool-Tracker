import { Injectable } from '@nestjs/common';

import { PrismaService } from '../prisma/index.js';
import {
  Prisma,
  TargetKind,
  WorkspaceRole,
} from '../generated/prisma/client.js';

import { kindFromDb, kindToDb, recordActivity } from './activity.js';
import {
  type ArchiveInput,
  type FavoriteInput,
  PAGE_DEFAULT,
  type PageQuery,
} from './dto.js';
import {
  dateKey,
  decodeCursor,
  digest,
  encodeCursor,
  unavailable,
} from './paging.js';
import { Problem } from './problem.js';
import { snapshot } from './records.service.js';
import { type Member, canSee, checkChange, seen } from './access.js';
import { WorkspacesService } from './workspaces.service.js';

@Injectable()
export class OrganizeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workspaces: WorkspacesService,
  ) {}

  private async exists(
    member: Member,
    workspaceId: string,
    kind: TargetKind,
    id: string,
  ): Promise<boolean> {
    const where = { id, workspaceId, ...seen(member) };
    if (kind === TargetKind.TOOL)
      return !!(await this.prisma.workspaceTool.findFirst({
        where,
        select: { id: true },
      }));
    if (kind === TargetKind.SUBSCRIPTION)
      return !!(await this.prisma.workspaceSubscription.findFirst({
        where,
        select: { id: true },
      }));
    return !!(await this.prisma.workspaceRecord.findFirst({
      where,
      select: { id: true },
    }));
  }

  // Entries a member outside their branch can't see, for the activity feed.
  private async hidden(workspaceId: string, member: Member) {
    if (member.role === WorkspaceRole.SUPERVISOR) return [];
    const where = {
      workspaceId,
      NOT: seen(member),
    };
    const select = { id: true } as const;
    const rows = await Promise.all([
      this.prisma.workspaceTool.findMany({ where, select }),
      this.prisma.workspaceSubscription.findMany({ where, select }),
      this.prisma.workspaceRecord.findMany({ where, select }),
    ]);
    return rows.flat().map((row) => row.id);
  }

  async activity(workspaceId: string, userId: string, query: PageQuery) {
    const member = await this.workspaces.member(workspaceId, userId);
    const hidden = await this.hidden(workspaceId, member);
    const limit = query.limit ?? PAGE_DEFAULT;
    const scope = digest(['activity', userId, workspaceId]).slice(0, 24);
    let after: Prisma.WorkspaceActivityWhereInput = {};
    if (query.cursor) {
      const [key, id] = decodeCursor(query.cursor, scope);
      after = {
        OR: [
          { createdAt: { lt: dateKey(key) } },
          { createdAt: dateKey(key), id: { lt: id } },
        ],
      };
    }
    const rows = await this.prisma.workspaceActivity.findMany({
      where: {
        workspaceId,
        ...after,
        ...(hidden.length
          ? { OR: [{ targetId: null }, { targetId: { notIn: hidden } }] }
          : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      entries: page.map((row) => ({
        id: row.id,
        createdAt: row.createdAt.toISOString(),
        actorId: row.actorId,
        action: row.action,
        ...(row.targetKind && row.targetId
          ? { target: { kind: kindFromDb[row.targetKind], id: row.targetId } }
          : {}),
      })),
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

  // A personal mark. Any member who can see the item may mark it.
  async favorite(workspaceId: string, userId: string, input: FavoriteInput) {
    const member = await this.workspaces.member(workspaceId, userId);
    const targetKind = kindToDb[input.target.kind];
    const targetId = input.target.id;
    if (!(await this.exists(member, workspaceId, targetKind, targetId)))
      throw unavailable();
    const key = { workspaceId, userId, targetKind, targetId };
    if (input.favorite)
      await this.prisma.workspaceFavorite.upsert({
        where: { workspaceId_userId_targetKind_targetId: key },
        create: key,
        update: {},
      });
    else await this.prisma.workspaceFavorite.deleteMany({ where: key });
  }

  // Staff move only unassigned records and their own. A record's history gets
  // the revision that the move creates, so it has no gaps.
  private async recordArchived(
    tx: Prisma.TransactionClient,
    userId: string,
    role: WorkspaceRole,
    id: string,
    where: Prisma.WorkspaceRecordWhereInput,
  ) {
    const record = await tx.workspaceRecord.findFirst({ where });
    if (!record) return;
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
    await tx.workspaceRecordRevision.create({
      data: {
        recordId: id,
        revision: record.revision + 1,
        actorId: userId,
        snapshot: snapshot(record, record.assigneeId),
      },
    });
  }

  // Archives or restores the whole selection or nothing. Every target must
  // be in this workspace, at the stated revision and in the opposite state.
  async archive(
    workspaceId: string,
    userId: string,
    idempotencyKey: string,
    input: ArchiveInput,
  ) {
    const member = await this.workspaces.member(workspaceId, userId);
    if (member.role === WorkspaceRole.VIEWER) throw new Problem(403);
    const role = member.role;
    const listed = new Set<string>();
    for (const [index, target] of input.targets.entries()) {
      const key = `${target.kind}:${target.id.toLowerCase()}`;
      if (listed.has(key))
        throw new Problem(
          422,
          'VALIDATION_FAILED',
          'Some fields need attention.',
          [{ pointer: `/targets/${index}`, code: 'duplicate' }],
        );
      listed.add(key);
    }
    const requestHash = digest([
      'archive',
      input.action,
      input.targets.map(({ kind, id, revision }) => [
        kind,
        id.toLowerCase(),
        revision,
      ]),
    ]);
    const receipt = {
      workspaceId_actorId_idempotencyKey: {
        workspaceId,
        actorId: userId,
        idempotencyKey,
      },
    };
    const replay = async () => {
      const earlier = await this.prisma.workspaceOperation.findUnique({
        where: receipt,
      });
      if (earlier && earlier.requestHash !== requestHash)
        throw new Problem(
          409,
          'IDEMPOTENCY_KEY_REUSED',
          'This Idempotency-Key was already used for a different request.',
        );
      return !!earlier;
    };
    if (await replay()) return;
    const archive = input.action === 'archive';
    try {
      await this.prisma.$transaction(async (tx) => {
        const archivedAt = archive ? new Date() : null;
        for (const target of input.targets) {
          const where = {
            id: target.id,
            workspaceId,
            revision: target.revision,
            archivedAt: archive ? null : { not: null },
          };
          const data = { archivedAt, revision: { increment: 1 } };
          // Out of the member's branch is unknown; someone else's is theirs.
          const placement = {
            where: { id: target.id, workspaceId },
            select: { branch: true, assigneeId: true },
          };
          const placed =
            target.kind === 'tool'
              ? await tx.workspaceTool.findFirst(placement)
              : target.kind === 'subscription'
                ? await tx.workspaceSubscription.findFirst(placement)
                : await tx.workspaceRecord.findFirst(placement);
          if (placed && !canSee(member, placed)) throw unavailable();
          if (placed) checkChange(member, placed);
          if (target.kind === 'record')
            await this.recordArchived(tx, userId, role, target.id, where);
          const { count } =
            target.kind === 'tool'
              ? await tx.workspaceTool.updateMany({ where, data })
              : target.kind === 'subscription'
                ? await tx.workspaceSubscription.updateMany({ where, data })
                : await tx.workspaceRecord.updateMany({ where, data });
          if (!count) {
            const lookup = { where: { id: target.id, workspaceId } };
            const current =
              target.kind === 'tool'
                ? await tx.workspaceTool.findFirst(lookup)
                : target.kind === 'subscription'
                  ? await tx.workspaceSubscription.findFirst(lookup)
                  : await tx.workspaceRecord.findFirst(lookup);
            if (!current) throw unavailable();
            if (current.revision !== target.revision) throw new Problem(412);
            throw new Problem(
              409,
              archive ? 'ALREADY_ARCHIVED' : 'NOT_ARCHIVED',
              archive
                ? 'An item in the selection is already archived.'
                : 'An item in the selection is not archived.',
            );
          }
          await recordActivity(
            tx,
            workspaceId,
            userId,
            `${target.kind}.${archive ? 'archived' : 'restored'}`,
            { kind: target.kind, id: target.id },
          );
        }
        await tx.workspaceOperation.create({
          data: { workspaceId, actorId: userId, idempotencyKey, requestHash },
        });
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002' &&
        (await replay())
      )
        return;
      throw error;
    }
  }
}
