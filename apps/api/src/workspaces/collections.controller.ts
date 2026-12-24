import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  Post,
  Put,
  Res,
  UseFilters,
} from '@nestjs/common';
import type { Response } from 'express';

import { Session } from '@thallesp/nestjs-better-auth';
import type { UserSession } from '@thallesp/nestjs-better-auth';

import { CollectionsService } from './collections.service.js';
import { AllowAnonymous } from '@thallesp/nestjs-better-auth';

import {
  CollectionCommentInput,
  CollectionInput,
  CollectionItemInput,
  ShareInput,
} from './dto.js';
import { body, etag, idempotencyKey, revision, uuid } from './pipes.js';
import { ProblemFilter } from './problem.js';

// A workspace's collections and the items in them.
@Controller('api/v2/workspaces/:workspaceId/collections')
@UseFilters(ProblemFilter)
export class CollectionsController {
  constructor(private readonly collections: CollectionsService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
  ) {
    return this.collections.list(workspaceId, session.user.id);
  }

  @Post()
  @HttpCode(201)
  @Header('Cache-Control', 'private, no-store')
  async create(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body(body) input: CollectionInput,
    @Res({ passthrough: true }) response: Response,
  ) {
    const made = await this.collections.create(
      workspaceId,
      session.user.id,
      idempotencyKey(key),
      input,
    );
    etag(response, made.revision);
    return made;
  }

  @Get(':collectionId')
  @Header('Cache-Control', 'private, no-store')
  async get(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('collectionId', uuid) collectionId: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const row = await this.collections.get(
      workspaceId,
      session.user.id,
      collectionId,
    );
    etag(response, row.revision);
    return row;
  }

  @Put(':collectionId')
  @Header('Cache-Control', 'private, no-store')
  async update(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('collectionId', uuid) collectionId: string,
    @Headers('if-match') ifMatch: string | undefined,
    @Body(body) input: CollectionInput,
    @Res({ passthrough: true }) response: Response,
  ) {
    const row = await this.collections.update(
      workspaceId,
      session.user.id,
      collectionId,
      revision(ifMatch),
      input,
    );
    etag(response, row.revision);
    return row;
  }

  @Delete(':collectionId')
  @HttpCode(204)
  async remove(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('collectionId', uuid) collectionId: string,
    @Headers('if-match') ifMatch: string | undefined,
  ) {
    await this.collections.remove(
      workspaceId,
      session.user.id,
      collectionId,
      revision(ifMatch),
    );
  }

  @Put(':collectionId/share')
  @Header('Cache-Control', 'private, no-store')
  share(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('collectionId', uuid) collectionId: string,
    @Body(body) input: ShareInput,
  ) {
    return this.collections.share(
      workspaceId,
      session.user.id,
      collectionId,
      input,
    );
  }

  @Put(':collectionId/items')
  @HttpCode(204)
  @Header('Cache-Control', 'private, no-store')
  async setItem(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('collectionId', uuid) collectionId: string,
    @Body(body) input: CollectionItemInput,
  ) {
    await this.collections.setItem(
      workspaceId,
      session.user.id,
      collectionId,
      input,
    );
  }

  @Get(':collectionId/comments')
  @Header('Cache-Control', 'private, no-store')
  comments(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('collectionId', uuid) collectionId: string,
  ) {
    return this.collections.comments(
      workspaceId,
      session.user.id,
      collectionId,
    );
  }

  @Post(':collectionId/comments')
  @HttpCode(201)
  @Header('Cache-Control', 'private, no-store')
  addComment(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('collectionId', uuid) collectionId: string,
    @Body(body) input: CollectionCommentInput,
  ) {
    return this.collections.addComment(
      workspaceId,
      session.user.id,
      session.user.name,
      collectionId,
      input,
    );
  }

  @Delete(':collectionId/comments/:commentId')
  @HttpCode(204)
  async removeComment(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('collectionId', uuid) collectionId: string,
    @Param('commentId', uuid) commentId: string,
  ) {
    await this.collections.removeComment(
      workspaceId,
      session.user.id,
      collectionId,
      commentId,
    );
  }
}

// A collection's read-only link. Anyone with the link may read it, signed in
// or not; unknown and revoked links look the same.
@Controller('api/v2/shared-collections')
@UseFilters(ProblemFilter)
@AllowAnonymous()
export class SharedCollectionsController {
  constructor(private readonly collections: CollectionsService) {}

  @Get(':token')
  @Header('Cache-Control', 'no-store')
  @Header('Referrer-Policy', 'no-referrer')
  read(@Param('token', uuid) token: string) {
    return this.collections.shared(token);
  }
}
