import {
  Controller,
  Delete,
  Get,
  Header,
  Put,
  UseFilters,
} from '@nestjs/common';

import { Session } from '@thallesp/nestjs-better-auth';
import type { UserSession } from '@thallesp/nestjs-better-auth';

import { ProblemFilter } from '../workspaces/index.js';

import { DeletionService } from './deletion.service.js';

// The signed-in person's wish to have their account deleted.
@Controller('api/v2/me/deletion')
@UseFilters(ProblemFilter)
export class DeletionController {
  constructor(private readonly deletions: DeletionService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  get(@Session() session: UserSession) {
    return this.deletions.status(session.user.id);
  }

  @Put()
  @Header('Cache-Control', 'private, no-store')
  ask(@Session() session: UserSession) {
    return this.deletions.ask(session.user.id);
  }

  @Delete()
  @Header('Cache-Control', 'private, no-store')
  withdraw(@Session() session: UserSession) {
    return this.deletions.withdraw(session.user.id);
  }
}
