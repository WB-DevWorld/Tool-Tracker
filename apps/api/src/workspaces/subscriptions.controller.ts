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
  Query,
  Res,
  UseFilters,
} from '@nestjs/common';
import type { Response } from 'express';

import { Session } from '@thallesp/nestjs-better-auth';
import type { UserSession } from '@thallesp/nestjs-better-auth';

import { SubscriptionInput, SubscriptionListQuery } from './dto.js';
import { body, etag, idempotencyKey, query, revision, uuid } from './pipes.js';
import { ProblemFilter } from './problem.js';
import {
  SubscriptionsService,
  subscriptionBody,
} from './subscriptions.service.js';

// Subscriptions inside a workspace. Recording payments and renewals comes in
// a later slice; nothing here charges or cancels a vendor service.
@Controller('api/v2/workspaces/:workspaceId/subscriptions')
@UseFilters(ProblemFilter)
export class SubscriptionsController {
  constructor(private readonly subscriptions: SubscriptionsService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Query(query) search: SubscriptionListQuery,
  ) {
    return this.subscriptions.list(workspaceId, session.user.id, search);
  }

  @Post()
  @HttpCode(201)
  @Header('Cache-Control', 'private, no-store')
  async create(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body(body) input: SubscriptionInput,
    @Res({ passthrough: true }) response: Response,
  ) {
    const row = await this.subscriptions.create(
      workspaceId,
      session.user.id,
      idempotencyKey(key),
      input,
    );
    etag(response, row.revision);
    return subscriptionBody(row);
  }

  @Get(':subscriptionId')
  @Header('Cache-Control', 'private, no-store')
  async get(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('subscriptionId', uuid) id: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const row = await this.subscriptions.get(workspaceId, session.user.id, id);
    etag(response, row.revision);
    return subscriptionBody(row);
  }

  @Put(':subscriptionId')
  @Header('Cache-Control', 'private, no-store')
  async update(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('subscriptionId', uuid) id: string,
    @Headers('if-match') ifMatch: string | undefined,
    @Body(body) input: SubscriptionInput,
    @Res({ passthrough: true }) response: Response,
  ) {
    const row = await this.subscriptions.update(
      workspaceId,
      session.user.id,
      id,
      revision(ifMatch),
      input,
    );
    etag(response, row.revision);
    return subscriptionBody(row);
  }

  // Deletes an archived subscription for good. One with payment history
  // stays in Trash so the money record is never lost.
  @Delete(':subscriptionId')
  @HttpCode(204)
  async remove(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('subscriptionId', uuid) subscriptionId: string,
    @Headers('if-match') ifMatch: string | undefined,
  ) {
    await this.subscriptions.remove(
      workspaceId,
      session.user.id,
      subscriptionId,
      revision(ifMatch),
    );
  }
}
