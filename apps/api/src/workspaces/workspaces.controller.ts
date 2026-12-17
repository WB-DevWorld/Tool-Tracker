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
  Res,
  UseFilters,
} from '@nestjs/common';
import type { Response } from 'express';

import { Session } from '@thallesp/nestjs-better-auth';
import type { UserSession } from '@thallesp/nestjs-better-auth';

import { PageQuery, ToolInput, ToolListQuery } from './dto.js';
import { ProblemFilter } from './problem.js';
import { body, etag, idempotencyKey, query, revision, uuid } from './pipes.js';
import { WorkspacesService, toolBody } from './workspaces.service.js';

// Tracker v2: workspace-scoped tools for the v0.3 frontend. Every route checks
// membership on the server; the client never names the acting user.
@Controller('api/v2/workspaces')
@UseFilters(ProblemFilter)
export class WorkspacesController {
  constructor(private readonly workspaces: WorkspacesService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(@Session() session: UserSession, @Query(query) page: PageQuery) {
    return this.workspaces.listWorkspaces(session.user.id, page);
  }

  @Get(':workspaceId/tools')
  @Header('Cache-Control', 'private, no-store')
  tools(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Query(query) search: ToolListQuery,
  ) {
    return this.workspaces.listTools(workspaceId, session.user.id, search);
  }

  @Post(':workspaceId/tools')
  @HttpCode(201)
  @Header('Cache-Control', 'private, no-store')
  async create(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body(body) input: ToolInput,
    @Res({ passthrough: true }) response: Response,
  ) {
    const tool = await this.workspaces.createTool(
      workspaceId,
      session.user.id,
      idempotencyKey(key),
      input,
    );
    etag(response, tool.revision);
    return toolBody(tool);
  }

  @Get(':workspaceId/tools/:toolId')
  @Header('Cache-Control', 'private, no-store')
  async get(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('toolId', uuid) toolId: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const tool = await this.workspaces.getTool(
      workspaceId,
      session.user.id,
      toolId,
    );
    etag(response, tool.revision);
    return toolBody(tool);
  }

  @Put(':workspaceId/tools/:toolId')
  @Header('Cache-Control', 'private, no-store')
  async update(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('toolId', uuid) toolId: string,
    @Headers('if-match') ifMatch: string | undefined,
    @Body(body) input: ToolInput,
    @Res({ passthrough: true }) response: Response,
  ) {
    const tool = await this.workspaces.updateTool(
      workspaceId,
      session.user.id,
      toolId,
      revision(ifMatch),
      input,
    );
    etag(response, tool.revision);
    return toolBody(tool);
  }
}
