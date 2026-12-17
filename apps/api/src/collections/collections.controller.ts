import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  ValidationPipe,
} from '@nestjs/common';
import { Session, type UserSession } from '@thallesp/nestjs-better-auth';
import type { Collection } from '../generated/prisma/client.js';
import { CollectionDto, CommentDto } from './collection.dto.js';
import { CollectionsService } from './collections.service.js';

const createBody = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  groups: ['create'],
});
const updateBody = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  groups: ['update'],
});
const uuid = new ParseUUIDPipe({ version: '4' });
const commentBody = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

function presentCollection(
  { userId, ...collection }: Collection & { toolCount?: number },
  actorId: string,
) {
  const isOwner = userId === actorId;
  return { ...collection, isOwner, ...(isOwner ? { userId } : {}) };
}

@Controller('api/v1/collections')
export class CollectionsController {
  constructor(private readonly collections: CollectionsService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  async list(@Session() session: UserSession) {
    const collections = await this.collections.list(session.user.id);
    return collections.map((collection) =>
      presentCollection(collection, session.user.id),
    );
  }

  @Post()
  async create(
    @Session() session: UserSession,
    @Body(createBody) dto: CollectionDto,
  ) {
    return presentCollection(
      await this.collections.create(session.user.id, dto),
      session.user.id,
    );
  }

  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  async findOne(
    @Session() session: UserSession,
    @Param('id', uuid) id: string,
  ) {
    return presentCollection(
      await this.collections.findOne(session.user.id, id),
      session.user.id,
    );
  }

  @Patch(':id')
  async update(
    @Session() session: UserSession,
    @Param('id', uuid) id: string,
    @Body(updateBody) dto: CollectionDto,
  ) {
    return presentCollection(
      await this.collections.update(session.user.id, id, dto),
      session.user.id,
    );
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Session() session: UserSession, @Param('id', uuid) id: string) {
    await this.collections.remove(session.user.id, id);
  }

  // Readers of a collection see its comments. Posting needs the owner's
  // permission on a public collection; the owner can always post.
  @Get(':id/comments')
  @Header('Cache-Control', 'private, no-store')
  comments(@Session() session: UserSession, @Param('id', uuid) id: string) {
    return this.collections.comments(session.user.id, id);
  }

  @Post(':id/comments')
  addComment(
    @Session() session: UserSession,
    @Param('id', uuid) id: string,
    @Body(commentBody) dto: CommentDto,
  ) {
    return this.collections.addComment(
      session.user.id,
      session.user.name,
      id,
      dto.body,
    );
  }

  @Delete(':id/comments/:commentId')
  @HttpCode(204)
  async removeComment(
    @Session() session: UserSession,
    @Param('id', uuid) id: string,
    @Param('commentId', uuid) commentId: string,
  ) {
    await this.collections.removeComment(session.user.id, id, commentId);
  }
}

@Controller('api/v1/public-collections')
export class PublicCollectionsController {
  constructor(private readonly collections: CollectionsService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  async list(@Session() session: UserSession) {
    const collections = await this.collections.listPublic();
    return collections.map((collection) =>
      presentCollection(collection, session.user.id),
    );
  }

  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  async findOne(
    @Session() session: UserSession,
    @Param('id', uuid) id: string,
  ) {
    return presentCollection(
      await this.collections.findOne(session.user.id, id, undefined, true),
      session.user.id,
    );
  }
}
