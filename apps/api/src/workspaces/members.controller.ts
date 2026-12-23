import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseFilters,
} from '@nestjs/common';

import { Session } from '@thallesp/nestjs-better-auth';
import type { UserSession } from '@thallesp/nestjs-better-auth';

import {
  AcceptInput,
  InvitationInput,
  MemberInput,
  BranchesInput,
  MemberRemovalQuery,
  WorkspaceInput,
} from './dto.js';
import { MembersService, workspaceBody } from './members.service.js';
import { body, query, uuid } from './pipes.js';
import { ProblemFilter } from './problem.js';

// Organization workspaces: creation, members, roles and invitation links.
// Personal workspaces always have exactly one member.
@Controller('api/v2')
@UseFilters(ProblemFilter)
export class MembersController {
  constructor(private readonly members: MembersService) {}

  @Post('workspaces')
  @HttpCode(201)
  @Header('Cache-Control', 'private, no-store')
  async create(
    @Session() session: UserSession,
    @Body(body) input: WorkspaceInput,
  ) {
    return workspaceBody(await this.members.create(session.user.id, input));
  }

  @Get('workspaces/:workspaceId/members')
  @Header('Cache-Control', 'private, no-store')
  list(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
  ) {
    return this.members.members(workspaceId, session.user.id);
  }

  @Patch('workspaces/:workspaceId/members/:userId')
  @Header('Cache-Control', 'private, no-store')
  changeRole(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('userId') memberId: string,
    @Body(body) input: MemberInput,
  ) {
    return this.members.changeRole(
      workspaceId,
      session.user.id,
      memberId,
      input,
    );
  }

  @Put('workspaces/:workspaceId/branches')
  @Header('Cache-Control', 'private, no-store')
  branches(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Body(body) input: BranchesInput,
  ) {
    return this.members.setBranches(
      workspaceId,
      session.user.id,
      input.branches,
    );
  }

  @Delete('workspaces/:workspaceId/members/:userId')
  @HttpCode(204)
  async remove(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('userId') memberId: string,
    @Query(query) options: MemberRemovalQuery,
  ) {
    await this.members.remove(
      workspaceId,
      session.user.id,
      memberId,
      options.handTo,
    );
  }

  @Post('workspaces/:workspaceId/invitations')
  @HttpCode(201)
  @Header('Cache-Control', 'private, no-store')
  invite(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Body(body) input: InvitationInput,
  ) {
    return this.members.invite(workspaceId, session.user.id, input);
  }

  @Get('workspaces/:workspaceId/invitations')
  @Header('Cache-Control', 'private, no-store')
  invitations(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
  ) {
    return this.members.invitations(workspaceId, session.user.id);
  }

  @Delete('workspaces/:workspaceId/invitations/:invitationId')
  @HttpCode(204)
  async revoke(
    @Session() session: UserSession,
    @Param('workspaceId', uuid) workspaceId: string,
    @Param('invitationId', uuid) invitationId: string,
  ) {
    await this.members.revoke(workspaceId, session.user.id, invitationId);
  }

  @Post('invitations/accept')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  async accept(
    @Session() session: UserSession,
    @Body(body) input: AcceptInput,
  ) {
    return workspaceBody(
      await this.members.accept(session.user.id, input.token),
    );
  }
}
