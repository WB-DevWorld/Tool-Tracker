import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Res,
  UseFilters,
} from '@nestjs/common';
import type { Response } from 'express';

import { Session } from '@thallesp/nestjs-better-auth';
import type { UserSession } from '@thallesp/nestjs-better-auth';

import {
  PageQuery,
  RecordInput,
  RecordListQuery,
  ReviewInput,
  TemplateArchiveInput,
  TemplateCreateInput,
  TemplateInput,
  TemplateListQuery,
} from './dto.js';
import { Problem, ProblemFilter } from './problem.js';
import { body, etag, idempotencyKey, query, revision, uuid } from './pipes.js';
import { RecordsService, recordBody, templateBody } from './records.service.js';

const version = new ParseIntPipe({
  exceptionFactory: () =>
    new Problem(404, 'NOT_FOUND', 'This item is unavailable.'),
});

// Tracker v2: form templates and the records filled in from them. Every route
// checks membership and role on the server.
@Controller('api/v2/workspaces/:workspaceId')
@UseFilters(ProblemFilter)
export class RecordsController {
  constructor(private readonly records: RecordsService) {}

  @Get('templates')
  @Header('Cache-Control', 'private, no-store')
  templates(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Query(query) search: TemplateListQuery,
  ) {
    return this.records.listTemplates(workspaceId, session.user.id, search);
  }

  @Post('templates')
  @HttpCode(201)
  @Header('Cache-Control', 'private, no-store')
  async createTemplate(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body(body) input: TemplateCreateInput,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.records.createTemplate(
      workspaceId,
      session.user.id,
      idempotencyKey(key),
      input,
    );
    etag(response, result.template.revision);
    return templateBody(result.template, result.version);
  }

  @Get('templates/:templateId')
  @Header('Cache-Control', 'private, no-store')
  async template(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('templateId', uuid) templateId: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.records.getTemplate(
      workspaceId,
      session.user.id,
      templateId,
    );
    etag(response, result.template.revision);
    return templateBody(result.template, result.version);
  }

  @Get('templates/:templateId/versions/:version')
  @Header('Cache-Control', 'private, no-store')
  async templateVersion(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('templateId', uuid) templateId: string,
    @Param('version', version) number: number,
  ) {
    const result = await this.records.getTemplate(
      workspaceId,
      session.user.id,
      templateId,
      number,
    );
    return templateBody(result.template, result.version);
  }

  @Post('templates/:templateId/versions')
  @HttpCode(201)
  @Header('Cache-Control', 'private, no-store')
  async addVersion(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('templateId', uuid) templateId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Headers('if-match') ifMatch: string | undefined,
    @Body(body) input: TemplateInput,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.records.addVersion(
      workspaceId,
      session.user.id,
      templateId,
      revision(ifMatch),
      idempotencyKey(key),
      input,
    );
    etag(response, result.template.revision);
    return templateBody(result.template, result.version);
  }

  @Put('templates/:templateId/archived')
  @Header('Cache-Control', 'private, no-store')
  async archiveTemplate(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('templateId', uuid) templateId: string,
    @Headers('if-match') ifMatch: string | undefined,
    @Body(body) input: TemplateArchiveInput,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.records.archiveTemplate(
      workspaceId,
      session.user.id,
      templateId,
      revision(ifMatch),
      input.archived,
    );
    etag(response, result.template.revision);
    return templateBody(result.template, result.version);
  }

  @Delete('records/:recordId')
  @HttpCode(204)
  async remove(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('recordId', uuid) recordId: string,
    @Headers('if-match') ifMatch: string | undefined,
  ) {
    await this.records.removeRecord(
      workspaceId,
      session.user.id,
      recordId,
      revision(ifMatch),
    );
  }

  @Get('records')
  @Header('Cache-Control', 'private, no-store')
  list(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Query(query) search: RecordListQuery,
  ) {
    return this.records.listRecords(workspaceId, session.user.id, search);
  }

  @Post('records')
  @HttpCode(201)
  @Header('Cache-Control', 'private, no-store')
  async create(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body(body) input: RecordInput,
    @Res({ passthrough: true }) response: Response,
  ) {
    const record = await this.records.createRecord(
      workspaceId,
      session.user.id,
      idempotencyKey(key),
      input,
    );
    etag(response, record.revision);
    return recordBody(record);
  }

  @Get('records/:recordId')
  @Header('Cache-Control', 'private, no-store')
  async get(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('recordId', uuid) recordId: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const record = await this.records.getRecord(
      workspaceId,
      session.user.id,
      recordId,
    );
    etag(response, record.revision);
    return recordBody(record);
  }

  @Put('records/:recordId')
  @Header('Cache-Control', 'private, no-store')
  async update(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('recordId', uuid) recordId: string,
    @Headers('if-match') ifMatch: string | undefined,
    @Body(body) input: RecordInput,
    @Res({ passthrough: true }) response: Response,
  ) {
    const record = await this.records.updateRecord(
      workspaceId,
      session.user.id,
      recordId,
      revision(ifMatch),
      input,
    );
    etag(response, record.revision);
    return recordBody(record);
  }

  @Post('records/:recordId/reviews')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  async review(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('recordId', uuid) recordId: string,
    @Headers('if-match') ifMatch: string | undefined,
    @Body(body) input: ReviewInput,
    @Res({ passthrough: true }) response: Response,
  ) {
    const record = await this.records.reviewRecord(
      workspaceId,
      session.user.id,
      recordId,
      revision(ifMatch),
      input,
    );
    etag(response, record.revision);
    return recordBody(record);
  }

  @Get('records/:recordId/revisions')
  @Header('Cache-Control', 'private, no-store')
  revisions(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('recordId', uuid) recordId: string,
    @Query(query) page: PageQuery,
  ) {
    return this.records.revisions(workspaceId, session.user.id, recordId, page);
  }
}
