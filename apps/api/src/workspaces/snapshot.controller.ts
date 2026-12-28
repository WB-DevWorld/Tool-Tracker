import {
  Controller,
  Get,
  Header,
  Headers,
  Param,
  Res,
  UseFilters,
} from '@nestjs/common';
import type { Response } from 'express';

import { Session } from '@thallesp/nestjs-better-auth';
import type { UserSession } from '@thallesp/nestjs-better-auth';

import { digest } from './paging.js';
import { uuid } from './pipes.js';
import { ProblemFilter } from './problem.js';
import { SnapshotService } from './snapshot.service.js';

const tag = (value: string) => value.trim().replace(/^W\//, '');

// Everything a page needs to open a workspace, in one answer. A page that
// already has it sends the ETag back and gets an empty 304 while nothing
// changed. Express would do that by itself, but not for a request marked
// no-cache, and both the browser and the tracker's server mark it so.
@Controller('api/v2/workspaces/:workspaceId/snapshot')
@UseFilters(ProblemFilter)
export class SnapshotController {
  constructor(private readonly snapshots: SnapshotService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  async read(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Headers('if-none-match') known: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ) {
    const body = await this.snapshots.read(workspaceId, session.user.id);
    // Made from the content, so no change can be missed: roles, branches,
    // names and stars count as much as the items do.
    const etag = `"${digest(body)}"`;
    response.setHeader('ETag', `W/${etag}`);
    if (known?.split(',').some((value) => tag(value) === etag)) {
      response.status(304);
      return undefined;
    }
    return body;
  }
}
