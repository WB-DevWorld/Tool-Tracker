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
  CollectionCommentInput,
  CollectionInput,
  CollectionItemInput,
  ShareInput,
} from './dto.js';
import { unavailable } from './paging.js';
import { Problem } from './problem.js';
import { WorkspacesService } from './workspaces.service.js';

type Row = Prisma.WorkspaceCollectionGetPayload<{ include: { items: true } }>;

const onlySupervisors = () =>
  new Problem(403, 'FORBIDDEN', 'Only a supervisor can create a collection.');
const onlyOwner = () =>
  new Problem(
    403,
    'FORBIDDEN',
    'Only the collection owner can change it or remove items from it.',
  );
const closed = () =>
  new Problem(
    403,
    'CONTRIBUTIONS_OFF',
    'The owner has not opened this collection to additions.',
  );
const commentsOff = () =>
  new Problem(
    403,
    'COMMENTS_OFF',
    'The owner has not switched on comments for this collection.',
  );
const nameTaken = () =>
  new Problem(409, 'NAME_TAKEN', 'Choose a unique collection name.');

type Owned = { createdById: string };
type Open = Owned & {
  listed: boolean;
  allowContributions: boolean;
  commentsEnabled: boolean;
};

// The supervisor who created a collection owns it. When that person is no
// longer a supervisor of the workspace, every supervisor stands in, so a
// collection is never left without someone who can manage it.
export function owns(
  member: Pick<Member, 'userId' | 'role'>,
  collection: Owned,
  supervisors: ReadonlySet<string>,
) {
  return (
    member.role === WorkspaceRole.SUPERVISOR &&
    (collection.createdById === member.userId ||
      !supervisors.has(collection.createdById))
  );
}

// `shown` holds the ids of the items this member can see.
export function collectionBody(
  row: Row,
  isOwner: boolean,
  shown: ReadonlySet<string>,
) {
  return {
    id: row.id,
    // The id the creating page gave it, so links to it keep working.
    key: row.idempotencyKey,
    name: row.name,
    color: row.color,
    listed: row.listed,
    allowContributions: row.allowContributions,
    commentsEnabled: row.commentsEnabled,
    isOwner,
    // Only the owner sees its link.
    ...(isOwner && row.shareToken ? { shareToken: row.shareToken } : {}),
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

const visibleTo = (member: Member, collection: { listed: boolean }) =>
  member.role === WorkspaceRole.SUPERVISOR || collection.listed;

// The owner's rules (17 December 2026): only the owner edits a collection,
// removes items from it or deletes it. Listing shows it to every member. Two
// separate switches, both off at first, let members add tools they can work
// on and let anyone who sees the collection comment.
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

  private async supervisors(
    workspaceId: string,
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    const rows = await tx.workspaceMember.findMany({
      where: { workspaceId, role: WorkspaceRole.SUPERVISOR },
      select: { userId: true },
    });
    return new Set(rows.map((row) => row.userId));
  }

  // Reads a collection the member can see, and whether they own it. The lock
  // holds its settings still until the caller's change is saved.
  private async locked(
    tx: Prisma.TransactionClient,
    member: Member,
    workspaceId: string,
    collectionId: string,
  ) {
    await tx.$queryRaw`
      SELECT id FROM workspace_collections
      WHERE id = ${collectionId}::uuid FOR SHARE
    `;
    const row = await tx.workspaceCollection.findFirst({
      where: { id: collectionId, workspaceId },
      select: {
        createdById: true,
        listed: true,
        allowContributions: true,
        commentsEnabled: true,
      },
    });
    if (!row || !visibleTo(member, row)) throw unavailable();
    return {
      row: row satisfies Open,
      owner: owns(member, row, await this.supervisors(workspaceId, tx)),
    };
  }

  private async body(
    member: Member,
    workspaceId: string,
    row: Row,
    supervisors: ReadonlySet<string>,
  ) {
    return collectionBody(
      row,
      owns(member, row, supervisors),
      await this.visible(member, workspaceId, row.items),
    );
  }

  // Stops anyone but the collection's owner.
  private async owner(
    workspaceId: string,
    userId: string,
    collectionId: string,
  ) {
    const member = await this.workspaces.member(workspaceId, userId);
    const row = await this.prisma.workspaceCollection.findFirst({
      where: { id: collectionId, workspaceId },
      select: { createdById: true, listed: true },
    });
    if (!row || !visibleTo(member, row)) throw unavailable();
    if (!owns(member, row, await this.supervisors(workspaceId)))
      throw onlyOwner();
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
    const supervisors = await this.supervisors(workspaceId);
    return {
      entries: await Promise.all(
        rows.map((row) => this.body(member, workspaceId, row, supervisors)),
      ),
    };
  }

  async get(workspaceId: string, userId: string, collectionId: string) {
    const member = await this.workspaces.member(workspaceId, userId);
    const row = await this.prisma.workspaceCollection.findFirst({
      where: { id: collectionId, workspaceId },
      include: { items: { orderBy: { createdAt: 'asc' } } },
    });
    if (!row || !visibleTo(member, row)) throw unavailable();
    return this.body(
      member,
      workspaceId,
      row,
      await this.supervisors(workspaceId),
    );
  }

  async create(
    workspaceId: string,
    userId: string,
    idempotencyKey: string,
    input: CollectionInput,
  ) {
    const member = await this.workspaces.member(workspaceId, userId);
    if (member.role !== WorkspaceRole.SUPERVISOR) throw onlySupervisors();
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
          allowContributions: input.allowContributions ?? false,
          commentsEnabled: input.commentsEnabled ?? false,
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
    await this.owner(workspaceId, userId, collectionId);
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
          // Prisma leaves a setting alone when it is not sent.
          listed: input.listed,
          allowContributions: input.allowContributions,
          commentsEnabled: input.commentsEnabled,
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
    await this.owner(workspaceId, userId, collectionId);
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
    await this.owner(workspaceId, userId, collectionId);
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
    const targetKind = kindToDb[input.target.kind];
    const targetId = input.target.id;
    await this.prisma.$transaction(async (tx) => {
      const { row, owner } = await this.locked(
        tx,
        member,
        workspaceId,
        collectionId,
      );
      const target = await this.target(
        tx,
        member,
        workspaceId,
        targetKind,
        targetId,
      );
      if (!target) throw unavailable();
      if (!owner) {
        // Others only ever add, and only tools they can work on.
        if (!input.included) throw onlyOwner();
        if (!row.listed || !row.allowContributions) throw closed();
        if (input.target.kind !== 'tool') throw onlyOwner();
        checkChange(member, target);
      }
      const item = { collectionId, targetKind, targetId };
      const { count } = input.included
        ? await tx.workspaceCollectionItem.createMany({
            data: [{ ...item, contributedBy: owner ? null : userId }],
            skipDuplicates: true,
          })
        : await tx.workspaceCollectionItem.deleteMany({ where: item });
      if (!count) return;
      await recordActivity(
        tx,
        workspaceId,
        userId,
        input.included ? 'collection.item_added' : 'collection.item_removed',
        { kind: input.target.kind, id: targetId },
      );
    });
  }

  // The newest 500 comments, oldest first. Earlier comments stay readable
  // after the owner switches comments off.
  async comments(workspaceId: string, userId: string, collectionId: string) {
    const member = await this.workspaces.member(workspaceId, userId);
    return this.prisma.$transaction(async (tx) => {
      const { row, owner } = await this.locked(
        tx,
        member,
        workspaceId,
        collectionId,
      );
      const rows = await tx.workspaceCollectionComment.findMany({
        where: { collectionId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 500,
      });
      return {
        enabled: row.listed && row.commentsEnabled,
        comments: rows
          .reverse()
          .map((comment) => commentBody(comment, userId, owner)),
      };
    });
  }

  // Anyone who can see the collection, viewers included, may comment while
  // the owner has comments on.
  async addComment(
    workspaceId: string,
    userId: string,
    authorName: string,
    collectionId: string,
    input: CollectionCommentInput,
  ) {
    const member = await this.workspaces.member(workspaceId, userId);
    return this.prisma.$transaction(async (tx) => {
      const { row, owner } = await this.locked(
        tx,
        member,
        workspaceId,
        collectionId,
      );
      if (!row.listed || !row.commentsEnabled) throw commentsOff();
      const comment = await tx.workspaceCollectionComment.create({
        data: {
          collectionId,
          userId,
          authorName: authorName.trim().slice(0, 120) || 'Tool Tracker user',
          body: input.body,
        },
      });
      await recordActivity(tx, workspaceId, userId, 'collection.commented');
      return commentBody(comment, userId, owner);
    });
  }

  // People delete their own comments; the owner deletes any.
  async removeComment(
    workspaceId: string,
    userId: string,
    collectionId: string,
    commentId: string,
  ) {
    const member = await this.workspaces.member(workspaceId, userId);
    await this.prisma.$transaction(async (tx) => {
      const { owner } = await this.locked(
        tx,
        member,
        workspaceId,
        collectionId,
      );
      const comment = await tx.workspaceCollectionComment.findFirst({
        where: { id: commentId, collectionId },
        select: { userId: true },
      });
      if (!comment) throw unavailable();
      if (comment.userId !== userId && !owner)
        throw new Problem(
          403,
          'FORBIDDEN',
          'Only the comment author or the collection owner can delete it.',
        );
      await tx.workspaceCollectionComment.deleteMany({
        where: { id: commentId },
      });
      await recordActivity(
        tx,
        workspaceId,
        userId,
        'collection.comment_removed',
      );
    });
  }

  private async target(
    tx: Prisma.TransactionClient,
    member: Member,
    workspaceId: string,
    kind: TargetKind,
    id: string,
  ) {
    const where = { id, workspaceId, ...seen(member) };
    const select = { assigneeId: true } as const;
    if (kind === TargetKind.TOOL)
      return tx.workspaceTool.findFirst({ where, select });
    if (kind === TargetKind.SUBSCRIPTION)
      return tx.workspaceSubscription.findFirst({ where, select });
    return tx.workspaceRecord.findFirst({ where, select });
  }
}

function commentBody(
  row: {
    id: string;
    userId: string;
    authorName: string;
    body: string;
    createdAt: Date;
  },
  userId: string,
  owner: boolean,
) {
  return {
    id: row.id,
    authorName: row.authorName,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
    isAuthor: row.userId === userId,
    canDelete: owner || row.userId === userId,
  };
}
