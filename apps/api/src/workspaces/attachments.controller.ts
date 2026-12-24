import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';

import {
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseFilters,
} from '@nestjs/common';
import type { Request, Response } from 'express';

import { Session } from '@thallesp/nestjs-better-auth';
import type { UserSession } from '@thallesp/nestjs-better-auth';

import { readFile } from './attachments.js';
import { AttachmentsService, MAX_BYTES } from './attachments.service.js';
import { AttachmentQuery, AttachmentUploadQuery } from './dto.js';
import { idempotencyKey, query, uuid } from './pipes.js';
import { Problem, ProblemFilter } from './problem.js';

// Files kept with a tool, subscription or record, or with one of its payments.
@Controller('api/v2/workspaces/:workspaceId/attachments')
@UseFilters(ProblemFilter)
export class AttachmentsController {
  constructor(private readonly attachments: AttachmentsService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Query(query) target: AttachmentQuery,
  ) {
    return this.attachments.list(workspaceId, session.user.id, target);
  }

  // The body is the file itself.
  @Post()
  @HttpCode(201)
  @Header('Cache-Control', 'private, no-store')
  add(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Query(query) target: AttachmentUploadQuery,
    @Req() request: Request,
  ) {
    if (!request.is('application/octet-stream'))
      throw new Problem(
        415,
        'UNSUPPORTED_TYPE',
        'Send the file as application/octet-stream.',
      );
    return this.attachments.add(
      workspaceId,
      session.user.id,
      idempotencyKey(key),
      target,
      target.name,
      () => readFile(request, MAX_BYTES),
    );
  }

  // Always a download: a stored file never runs as a page of this site.
  @Get(':attachmentId/content')
  async content(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('attachmentId', uuid) attachmentId: string,
    @Res() response: Response,
  ) {
    const gone = new AbortController();
    response.on('close', () => gone.abort());
    const { row, response: file } = await this.attachments.open(
      workspaceId,
      session.user.id,
      attachmentId,
      gone.signal,
    );
    response.attachment(row.name);
    response.set({
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(row.bytes),
      'Content-Security-Policy': "sandbox; default-src 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    });
    // A break on either side ends the response early, which the browser
    // reports as a failed download.
    await pipeline(
      Readable.fromWeb(file.body as ReadableStream),
      response,
    ).catch(() => response.destroy());
  }

  @Delete(':attachmentId')
  @HttpCode(204)
  async remove(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('attachmentId', uuid) attachmentId: string,
  ) {
    await this.attachments.remove(workspaceId, session.user.id, attachmentId);
  }
}
