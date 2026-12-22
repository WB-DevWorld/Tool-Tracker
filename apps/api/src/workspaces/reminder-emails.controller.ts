import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseEnumPipe,
  Put,
  UseFilters,
} from '@nestjs/common';

import { Session } from '@thallesp/nestjs-better-auth';
import type { UserSession } from '@thallesp/nestjs-better-auth';

import { TargetKind } from '../generated/prisma/client.js';

import { ReminderDefaultsInput, ReminderSettingInput } from './dto.js';
import { body, uuid } from './pipes.js';
import { Problem, ProblemFilter } from './problem.js';
import { ReminderEmailsService } from './reminder-emails.service.js';

const KINDS = {
  record: TargetKind.RECORD,
  subscription: TargetKind.SUBSCRIPTION,
};
const kind = new ParseEnumPipe(
  { record: 'record', subscription: 'subscription' },
  {
    exceptionFactory: () =>
      new Problem(404, 'NOT_FOUND', 'This item is unavailable.'),
  },
);

// The signed-in person's email reminder defaults.
@Controller('api/v2/me/reminder-emails')
@UseFilters(ProblemFilter)
export class ReminderDefaultsController {
  constructor(private readonly reminders: ReminderEmailsService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  get(@Session() session: UserSession) {
    return this.reminders.defaults(session.user.id);
  }

  @Put()
  @Header('Cache-Control', 'private, no-store')
  put(
    @Session() session: UserSession,
    @Body(body) input: ReminderDefaultsInput,
  ) {
    return this.reminders.saveDefaults(session.user.id, input);
  }
}

// The signed-in person's choices for single reminders in a workspace.
@Controller('api/v2/workspaces/:workspaceId/reminder-emails')
@UseFilters(ProblemFilter)
export class ReminderSettingsController {
  constructor(private readonly reminders: ReminderEmailsService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
  ) {
    return this.reminders.settings(workspaceId, session.user.id);
  }

  @Put(':kind/:targetId')
  @Header('Cache-Control', 'private, no-store')
  put(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('kind', kind) target: keyof typeof KINDS,
    @Param('targetId', uuid) targetId: string,
    @Body(body) input: ReminderSettingInput,
  ) {
    return this.reminders.saveSetting(
      workspaceId,
      session.user.id,
      KINDS[target],
      targetId,
      input,
    );
  }
}
