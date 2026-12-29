import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/index.js';
import { LinksService } from '../links/index.js';
import type { CollectionDto } from './collection.dto.js';

const OWNER_ONLY = 'Only the collection owner can change or delete it.';
const COMMENTS_OFF = 'The owner has turned off comments for this collection.';
const NOT_YOUR_COMMENT =
  'Only the comment author or the collection owner can delete it.';

// Comments are open while the owner allows them on a public collection. The
// owner can always comment on their own collection.
export function canComment(
  collection: { userId: string; visibility: string; commentsEnabled: boolean },
  userId: string,
) {
  return (
    collection.userId === userId ||
    (collection.visibility === 'PUBLIC' && collection.commentsEnabled)
  );
}

// Others may add tools only while the owner opens a public collection to them.
export function canContribute(
  collection: {
    userId: string;
    visibility: string;
    allowContributions: boolean;
  },
  userId: string,
) {
  return (
    collection.userId === userId ||
    (collection.visibility === 'PUBLIC' && collection.allowContributions)
  );
}

@Injectable()
export class CollectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly links: LinksService,
  ) {}

  list(userId: string) {
    return this.prisma.collection.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  listPublic() {
    return this.prisma.$transaction(
      async (tx) => {
        const collections = await tx.collection.findMany({
          where: { visibility: 'PUBLIC' },
          orderBy: { createdAt: 'desc' },
        });
        const counts = await this.links.countForCollections(
          collections.map(({ id }) => id),
          tx,
        );
        return collections.map((collection) => ({
          ...collection,
          toolCount: counts.get(collection.id) ?? 0,
        }));
      },
      // Read visibility and link counts from the same snapshot.
      { isolationLevel: 'RepeatableRead' },
    );
  }

  create(userId: string, dto: CollectionDto) {
    return this.prisma.collection.create({
      data: {
        userId,
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        visibility: dto.visibility,
        allowContributions: dto.allowContributions,
        commentsEnabled: dto.commentsEnabled,
      },
    });
  }

  async findOne(
    userId: string,
    id: string,
    tx?: Prisma.TransactionClient,
    publicOnly = false,
  ) {
    if (tx) {
      // Serialize linked reads and mutations with visibility changes and deletion.
      const rows = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM collections WHERE id = ${id}::uuid FOR SHARE
      `;
      if (!rows.length) throw new NotFoundException('Collection not found.');
    }
    const collection = await (tx ?? this.prisma).collection.findFirst({
      where: {
        id,
        ...(publicOnly ? { visibility: 'PUBLIC' } : this.accessibleBy(userId)),
      },
    });
    if (!collection) throw new NotFoundException('Collection not found.');
    return collection;
  }

  async update(userId: string, id: string, dto: Partial<CollectionDto>) {
    // Only the owner changes a collection. Public means readable, not editable.
    const [collection] = await this.prisma.collection.updateManyAndReturn({
      where: { id, userId },
      data: {
        name: dto.name?.trim(),
        description:
          dto.description === undefined
            ? undefined
            : dto.description?.trim() || null,
        visibility: dto.visibility,
        allowContributions: dto.allowContributions,
        commentsEnabled: dto.commentsEnabled,
      },
    });
    if (!collection) {
      await this.findOne(userId, id);
      throw new ForbiddenException(OWNER_ONLY);
    }
    return collection;
  }

  remove(userId: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const result = await tx.collection.deleteMany({
        where: { id, userId },
      });
      if (!result.count) {
        await this.findOne(userId, id, tx);
        throw new ForbiddenException(OWNER_ONLY);
      }
      await this.links.removeForCollection(id, tx);
    });
  }

  /** Deletes everything a person had here, when their account goes. */
  async removeAll(userId: string, tx: Prisma.TransactionClient) {
    const owned = await tx.collection.findMany({
      where: { userId },
      select: { id: true },
    });
    await this.links.removeForOwned(
      { collectionIds: owned.map((x) => x.id) },
      tx,
    );
    await this.links.forgetAdder(userId, tx);
    await tx.collectionComment.deleteMany({ where: { userId } });
    await tx.collection.deleteMany({ where: { userId } });
  }

  private accessibleBy(userId: string): Prisma.CollectionWhereInput {
    return { OR: [{ userId }, { visibility: 'PUBLIC' }] };
  }

  async comments(userId: string, id: string) {
    const collection = await this.findOne(userId, id);
    const rows = await this.prisma.collectionComment.findMany({
      where: { collectionId: id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: 500,
    });
    return {
      enabled: canComment(collection, userId),
      comments: rows.map((row) =>
        presentComment(row, userId, collection.userId),
      ),
    };
  }

  addComment(userId: string, authorName: string, id: string, body: string) {
    return this.prisma.$transaction(async (tx) => {
      const collection = await this.findOne(userId, id, tx);
      if (!canComment(collection, userId))
        throw new ForbiddenException(COMMENTS_OFF);
      const row = await tx.collectionComment.create({
        data: {
          collectionId: id,
          userId,
          authorName: authorName.trim().slice(0, 120) || 'ToolTrack user',
          body,
        },
      });
      return presentComment(row, userId, collection.userId);
    });
  }

  removeComment(userId: string, id: string, commentId: string) {
    return this.prisma.$transaction(async (tx) => {
      const collection = await this.findOne(userId, id, tx);
      const comment = await tx.collectionComment.findFirst({
        where: { id: commentId, collectionId: id },
      });
      if (!comment) throw new NotFoundException('Comment not found.');
      if (comment.userId !== userId && collection.userId !== userId)
        throw new ForbiddenException(NOT_YOUR_COMMENT);
      await tx.collectionComment.delete({ where: { id: commentId } });
    });
  }
}

function presentComment(
  row: {
    id: string;
    userId: string;
    authorName: string;
    body: string;
    createdAt: Date;
  },
  actorId: string,
  ownerId: string,
) {
  return {
    id: row.id,
    authorName: row.authorName,
    body: row.body,
    createdAt: row.createdAt,
    isAuthor: row.userId === actorId,
    canDelete: row.userId === actorId || ownerId === actorId,
  };
}
