import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  UseFilters,
} from '@nestjs/common';

import { Session } from '@thallesp/nestjs-better-auth';
import type { UserSession } from '@thallesp/nestjs-better-auth';

import { DraftsService } from './drafts.service.js';
import { DraftInput } from './dto.js';
import { body, uuid } from './pipes.js';
import { ProblemFilter } from './problem.js';

// "Fill from text": a draft for the add form. Nothing is saved.
@Controller('api/v2')
@UseFilters(ProblemFilter)
export class DraftsController {
  constructor(private readonly drafts: DraftsService) {}

  // Whether the page should offer it.
  @Get('me/drafts')
  @Header('Cache-Control', 'private, no-store')
  status() {
    return this.drafts.status();
  }

  @Post('workspaces/:workspaceId/drafts')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  draft(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Body(body) input: DraftInput,
  ) {
    return this.drafts.draft(
      workspaceId,
      session.user.id,
      input.kind,
      input.text,
    );
  }
}
