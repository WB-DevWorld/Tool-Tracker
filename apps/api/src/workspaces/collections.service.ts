import { Injectable } from '@nestjs/common';

import { PrismaService } from '../prisma/index.js';
import {
  Prisma,
  TargetKind,
  WorkspaceRole,
} from '../generated/prisma/client.js';

import { kindFromDb, kindToDb, recordActivity } from './activity.js';
import { type Member, checkChange, seen } from './access.js';
import type {
  CollectionInput,
  CollectionItemInput,
  ShareInput,
} from './dto.js';
import { unavailable } from './paging.js';
import { Problem } from './problem.js';
import { WorkspacesService } from './workspaces.service.js';

type Row = Prisma.WorkspaceCollectionGetPayload<{ include: { items: true } }>;

const onlyOwner = () =>
  new Problem(
    403,
    'FORBIDDEN',
    'Only the workspace owner or a supervisor can change this collection.',
  );
const nameTaken = () =>
  new Problem(409, 'NAME_TAKEN', 'Choose a unique collection name.');

// Collections group a workspace's items, as the tracker's collections do.
// Supervisors (in a personal workspace, its owner) create, rename, recolor,
// list and delete them and add or remove any item they can see. Once a
// collection is listed, every member sees it, and staff may add a tool they
// can work on and take back only what they added.
@Injectable()
export class CollectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workspaces: WorkspacesService,
  ) {}

  // The ids of the given items the member can see and that still exist.
  private async visible(
    member: Member,
    workspaceId: string,
    items: { targetKind: TargetKind; targetId: string }[],
  ) {
    const ids = (kind: TargetKind) =>
      items.filter((i) => i.targetKind === kind).map((i) => i.targetId);
    const where = (kind: TargetKind) => ({
      workspaceId,
      id: { in: ids(kind) },
      ...seen(member),
    });
    const select = { id: true } as const;
    const rows = await Promise.all([
      this.prisma.workspaceTool.findMany({
        where: where(TargetKind.TOOL),
        select,
      }),
      this.prisma.workspaceSubscription.findMany({
        where: where(TargetKind.SUBSCRIPTION),
        select,
      }),
      this.prisma.workspaceRecord.findMany({
        where: where(TargetKind.RECORD),
        select,
      }),
    ]);
    return new Set(rows.flat().map((r) => r.id));
  }

  private async body(member: Member, workspaceId: string, row: Row) {
    const shown = await this.visible(member, workspaceId, row.items);
    return {
      id: row.id,
      // The id the creating page gave it, so links to it keep working.
      key: row.idempotencyKey,
      name: row.name,
      color: row.color,
      listed: row.listed,
      // Only those who manage the collection see its link.
      ...(member.role === WorkspaceRole.SUPERVISOR && row.shareToken
        ? { shareToken: row.shareToken }
        : {}),
      revision: row.revision,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      items: row.items
        .filter((i) => shown.has(i.targetId))
        .map((i) => ({
          kind: kindFromDb[i.targetKind],
          id: i.targetId,
          ...(i.contributedBy ? { contributedBy: i.contributedBy } : {}),
        })),
    };
  }

  private async owner(workspaceId: string, userId: string) {
    const member = await this.workspaces.member(workspaceId, userId);
    if (member.role !== WorkspaceRole.SUPERVISOR) throw onlyOwner();
    return member;
  }

  private async unique(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    name: string,
    except?: string,
  ) {
    const clash = await tx.workspaceCollection.findFirst({
      where: {
        workspaceId,
        name: { equals: name, mode: 'insensitive' },
        ...(except ? { id: { not: except } } : {}),
      },
      select: { id: true },
    });
    if (clash) throw nameTaken();
  }

  async list(workspaceId: string, userId: string) {
    const member = await this.workspaces.member(workspaceId, userId);
    const rows = await this.prisma.workspaceCollection.findMany({
      where: {
        workspaceId,
        ...(member.role === WorkspaceRole.SUPERVISOR ? {} : { listed: true }),
      },
      include: { items: { orderBy: { createdAt: 'asc' } } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: 500,
    });
    return {
      entries: await Promise.all(
        rows.map((row) => this.body(member, workspaceId, row)),
      ),
    };
  }

  async get(workspaceId: string, userId: string, collectionId: string) {
    const member = await this.workspaces.member(workspaceId, userId);
    const row = await this.prisma.workspaceCollection.findFirst({
      where: { id: collectionId, workspaceId },
      include: { items: { orderBy: { createdAt: 'asc' } } },
    });
    if (!row || (member.role !== WorkspaceRole.SUPERVISOR && !row.listed))
      throw unavailable();
    return this.body(member, workspaceId, row);
  }

  async create(
    workspaceId: string,
    userId: string,
    idempotencyKey: string,
    input: CollectionInput,
  ) {
    await this.owner(workspaceId, userId);
    const id = await this.prisma.$transaction(async (tx) => {
      const earlier = await tx.workspaceCollection.findUnique({
        where: {
          workspaceId_createdById_idempotencyKey: {
            workspaceId,
            createdById: userId,
            idempotencyKey,
          },
        },
        select: { id: true },
      });
      if (earlier) return earlier.id;
      await this.unique(tx, workspaceId, input.name);
      const row = await tx.workspaceCollection.create({
        data: {
          workspaceId,
          name: input.name,
          color: input.color,
          listed: input.listed ?? false,
          createdById: userId,
          idempotencyKey,
        },
      });
      await recordActivity(tx, workspaceId, userId, 'collection.created');
      return row.id;
    });
    return this.get(workspaceId, userId, id);
  }

  async update(
    workspaceId: string,
    userId: string,
    collectionId: string,
    expectedRevision: number,
    input: CollectionInput,
  ) {
    await this.owner(workspaceId, userId);
    await this.prisma.$transaction(async (tx) => {
      await this.unique(tx, workspaceId, input.name, collectionId);
      const current = await tx.workspaceCollection.findFirst({
        where: { id: collectionId, workspaceId },
        select: { revision: true },
      });
      if (!current) throw unavailable();
      const { count } = await tx.workspaceCollection.updateMany({
        where: { id: collectionId, workspaceId, revision: expectedRevision },
        data: {
          name: input.name,
          color: input.color,
          ...(input.listed !== undefined ? { listed: input.listed } : {}),
          revision: { increment: 1 },
        },
      });
      if (!count) throw new Problem(412);
      await recordActivity(tx, workspaceId, userId, 'collection.updated');
    });
    return this.get(workspaceId, userId, collectionId);
  }

  // The items stay in the workspace; only the grouping goes.
  async remove(
    workspaceId: string,
    userId: string,
    collectionId: string,
    expectedRevision: number,
  ) {
    await this.owner(workspaceId, userId);
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.workspaceCollection.findFirst({
        where: { id: collectionId, workspaceId },
        select: { revision: true },
      });
      if (!current) throw unavailable();
      const { count } = await tx.workspaceCollection.deleteMany({
        where: { id: collectionId, workspaceId, revision: expectedRevision },
      });
      if (!count) throw new Problem(412);
      await recordActivity(tx, workspaceId, userId, 'collection.deleted');
    });
  }

  // Turns the read-only link on or off. A new token replaces the old one.
  async share(
    workspaceId: string,
    userId: string,
    collectionId: string,
    input: ShareInput,
  ) {
    await this.owner(workspaceId, userId);
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.workspaceCollection.updateMany({
        where: { id: collectionId, workspaceId },
        data: { shareToken: input.token ?? null },
      });
      if (!count) throw unavailable();
      await recordActivity(
        tx,
        workspaceId,
        userId,
        input.token ? 'collection.shared' : 'collection.unshared',
      );
    });
    return this.get(workspaceId, userId, collectionId);
  }

  // What anyone with the link sees: the collection's name and its live
  // tools' names and categories, nothing else.
  async shared(token: string) {
    const row = await this.prisma.workspaceCollection.findUnique({
      where: { shareToken: token },
      include: { items: { where: { targetKind: TargetKind.TOOL } } },
    });
    if (!row) throw unavailable();
    const tools = await this.prisma.workspaceTool.findMany({
      where: {
        workspaceId: row.workspaceId,
        id: { in: row.items.map((i) => i.targetId) },
        archivedAt: null,
      },
      select: { name: true, category: true },
      orderBy: { name: 'asc' },
    });
    return { name: row.name, tools };
  }

  async setItem(
    workspaceId: string,
    userId: string,
    collectionId: string,
    input: CollectionItemInput,
  ) {
    const member = await this.workspaces.member(workspaceId, userId);
    const owner = member.role === WorkspaceRole.SUPERVISOR;
    const collection = await this.prisma.workspaceCollection.findFirst({
      where: { id: collectionId, workspaceId },
      select: { listed: true },
    });
    if (!collection || (!owner && !collection.listed)) throw unavailable();
    const targetKind = kindToDb[input.target.kind];
    const targetId = input.target.id;
    const target = await this.target(member, workspaceId, targetKind, targetId);
    if (!target) throw unavailable();
    const key = {
      collectionId_targetKind_targetId: { collectionId, targetKind, targetId },
    };
    const existing = await this.prisma.workspaceCollectionItem.findUnique({
      where: key,
    });
    if (!owner) {
      // Members add tools they can work on, and take back only their own.
      if (input.target.kind !== 'tool') throw onlyOwner();
      checkChange(member, target);
      if (!input.included && existing && existing.contributedBy !== userId)
        throw onlyOwner();
    }
    await this.prisma.$transaction(async (tx) => {
      if (input.included && !existing)
        await tx.workspaceCollectionItem.create({
          data: {
            collectionId,
            targetKind,
            targetId,
            contributedBy: owner ? null : userId,
          },
        });
      else if (!input.included && existing)
        await tx.workspaceCollectionItem.delete({ where: key });
      else return;
      await recordActivity(
        tx,
        workspaceId,
        userId,
        input.included ? 'collection.item_added' : 'collection.item_removed',
        { kind: input.target.kind, id: targetId },
      );
    });
  }

  private async target(
    member: Member,
    workspaceId: string,
    kind: TargetKind,
    id: string,
  ) {
    const where = { id, workspaceId, ...seen(member) };
    const select = { assigneeId: true } as const;
    if (kind === TargetKind.TOOL)
      return this.prisma.workspaceTool.findFirst({ where, select });
    if (kind === TargetKind.SUBSCRIPTION)
      return this.prisma.workspaceSubscription.findFirst({ where, select });
    return this.prisma.workspaceRecord.findFirst({ where, select });
  }
}
