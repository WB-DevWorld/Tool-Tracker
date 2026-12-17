import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  UseFilters,
} from '@nestjs/common';

import { Session } from '@thallesp/nestjs-better-auth';
import type { UserSession } from '@thallesp/nestjs-better-auth';

import { ArchiveInput, FavoriteInput, PageQuery } from './dto.js';
import { OrganizeService } from './organize.service.js';
import { body, idempotencyKey, query, uuid } from './pipes.js';
import { ProblemFilter } from './problem.js';

// Activity, personal favorites and bulk archive or restore in a workspace.
@Controller('api/v2/workspaces/:workspaceId')
@UseFilters(ProblemFilter)
export class OrganizeController {
  constructor(private readonly organize: OrganizeService) {}

  @Get('activity')
  @Header('Cache-Control', 'private, no-store')
  activity(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Query(query) page: PageQuery,
  ) {
    return this.organize.activity(workspaceId, session.user.id, page);
  }

  @Put('favorites')
  @HttpCode(204)
  @Header('Cache-Control', 'private, no-store')
  async favorite(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Body(body) input: FavoriteInput,
  ) {
    await this.organize.favorite(workspaceId, session.user.id, input);
  }

  @Post('archive')
  @HttpCode(204)
  @Header('Cache-Control', 'private, no-store')
  async archive(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body(body) input: ArchiveInput,
  ) {
    await this.organize.archive(
      workspaceId,
      session.user.id,
      idempotencyKey(key),
      input,
    );
  }
}
