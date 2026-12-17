import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Res,
  UseFilters,
  ValidationPipe,
} from '@nestjs/common';
import type { Response } from 'express';

import { Session } from '@thallesp/nestjs-better-auth';
import type { UserSession } from '@thallesp/nestjs-better-auth';

import { PageQuery, ToolInput, ToolListQuery } from './dto.js';
import { Problem, ProblemFilter, fieldErrors } from './problem.js';
import { WorkspacesService, toolBody } from './workspaces.service.js';

const options = {
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
};
const query = new ValidationPipe({
  ...options,
  exceptionFactory: (errors) =>
    new Problem(
      400,
      'INVALID_REQUEST',
      'The request is not valid.',
      fieldErrors(errors),
    ),
});
const body = new ValidationPipe({
  ...options,
  exceptionFactory: (errors) =>
    new Problem(
      422,
      'VALIDATION_FAILED',
      'Some fields need attention.',
      fieldErrors(errors),
    ),
});
const uuid = new ParseUUIDPipe({
  exceptionFactory: () =>
    new Problem(404, 'NOT_FOUND', 'This item is unavailable.'),
});
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function etag(response: Response, revision: number) {
  response.setHeader('ETag', `"${revision}"`);
}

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
    if (!key || !UUID.test(key))
      throw new Problem(
        400,
        'IDEMPOTENCY_KEY_REQUIRED',
        'Send a UUID Idempotency-Key header.',
      );
    const tool = await this.workspaces.createTool(
      workspaceId,
      session.user.id,
      key.toLowerCase(),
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
    if (!ifMatch) throw new Problem(428);
    const match = /^"([0-9]{1,9})"$/.exec(ifMatch);
    if (!match)
      throw new Problem(
        400,
        'INVALID_IF_MATCH',
        'If-Match must be a quoted revision, such as "5".',
      );
    const tool = await this.workspaces.updateTool(
      workspaceId,
      session.user.id,
      toolId,
      Number(match[1]),
      input,
    );
    etag(response, tool.revision);
    return toolBody(tool);
  }
}
