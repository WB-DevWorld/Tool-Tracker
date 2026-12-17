import { Injectable } from '@nestjs/common';

import { PrismaService } from '../prisma/index.js';
import { Prisma, TargetKind } from '../generated/prisma/client.js';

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
import { WorkspacesService } from './workspaces.service.js';

const noRecords = () =>
  new Problem(422, 'VALIDATION_FAILED', 'Some fields need attention.', [
    { pointer: '/target/kind', code: 'unsupported' },
  ]);

@Injectable()
export class OrganizeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workspaces: WorkspacesService,
  ) {}

  private async exists(
    workspaceId: string,
    kind: TargetKind,
    id: string,
  ): Promise<boolean> {
    const where = { id, workspaceId };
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
    return false;
  }

  async activity(workspaceId: string, userId: string, query: PageQuery) {
    await this.workspaces.role(workspaceId, userId);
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
      where: { workspaceId, ...after },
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
    await this.workspaces.role(workspaceId, userId);
    if (input.target.kind === 'record') throw noRecords();
    const targetKind = kindToDb[input.target.kind];
    const targetId = input.target.id;
    if (!(await this.exists(workspaceId, targetKind, targetId)))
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

  // Archives or restores the whole selection or nothing. Every target must
  // be in this workspace, at the stated revision and in the opposite state.
  async archive(
    workspaceId: string,
    userId: string,
    idempotencyKey: string,
    input: ArchiveInput,
  ) {
    await this.workspaces.editor(workspaceId, userId);
    const seen = new Set<string>();
    for (const [index, target] of input.targets.entries()) {
      if (target.kind === 'record')
        throw new Problem(
          422,
          'VALIDATION_FAILED',
          'Some fields need attention.',
          [{ pointer: `/targets/${index}/kind`, code: 'unsupported' }],
        );
      const key = `${target.kind}:${target.id.toLowerCase()}`;
      if (seen.has(key))
        throw new Problem(
          422,
          'VALIDATION_FAILED',
          'Some fields need attention.',
          [{ pointer: `/targets/${index}`, code: 'duplicate' }],
        );
      seen.add(key);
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
          const { count } =
            target.kind === 'tool'
              ? await tx.workspaceTool.updateMany({ where, data })
              : await tx.workspaceSubscription.updateMany({ where, data });
          if (!count) {
            const current =
              target.kind === 'tool'
                ? await tx.workspaceTool.findFirst({
                    where: { id: target.id, workspaceId },
                  })
                : await tx.workspaceSubscription.findFirst({
                    where: { id: target.id, workspaceId },
                  });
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
