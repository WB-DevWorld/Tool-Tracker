import { createHash, randomBytes } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import { profiles } from '../auth/public.js';
import { PrismaService } from '../prisma/index.js';
import {
  Prisma,
  WorkspaceKind,
  WorkspaceRole,
} from '../generated/prisma/client.js';

import { recordActivity } from './activity.js';
import type {
  InvitationInput,
  MemberInput,
  RoleName,
  WorkspaceInput,
} from './dto.js';
import { unavailable } from './paging.js';
import { Problem } from './problem.js';
import { assignable, releaseAssignments } from './records.service.js';
import { currencyDigits } from './subscriptions.service.js';
import { WorkspacesService } from './workspaces.service.js';

const INVITATION_DAYS = 7;
const roleToDb: Record<RoleName, WorkspaceRole> = {
  Supervisor: WorkspaceRole.SUPERVISOR,
  Staff: WorkspaceRole.STAFF,
  Viewer: WorkspaceRole.VIEWER,
};
const roleFromDb: Record<WorkspaceRole, RoleName> = {
  SUPERVISOR: 'Supervisor',
  STAFF: 'Staff',
  VIEWER: 'Viewer',
};
const hash = (token: string) =>
  createHash('sha256').update(token).digest('hex');

export function validTimeZone(zone: string) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

export function workspaceBody(workspace: {
  id: string;
  name: string;
  kind: WorkspaceKind;
  timeZone: string;
  defaultCurrency: string;
}) {
  return {
    id: workspace.id,
    name: workspace.name,
    kind:
      workspace.kind === WorkspaceKind.PERSONAL ? 'personal' : 'organization',
    timeZone: workspace.timeZone,
    defaultCurrency: workspace.defaultCurrency,
  };
}

async function knownBranch(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  branch: string | null | undefined,
) {
  if (!branch) return;
  const workspace = await tx.workspace.findUniqueOrThrow({
    where: { id: workspaceId },
    select: { branches: true },
  });
  if (!workspace.branches.includes(branch))
    throw new Problem(422, 'VALIDATION_FAILED', 'Some fields need attention.', [
      { pointer: '/branch', code: 'unknownBranch' },
    ]);
}

function invitationBody(row: {
  id: string;
  role: WorkspaceRole;
  name: string;
  email: string | null;
  branch: string | null;
  department: string | null;
  createdAt: Date;
  expiresAt: Date;
}) {
  return {
    id: row.id,
    role: roleFromDb[row.role],
    ...(row.name ? { name: row.name } : {}),
    ...(row.email ? { email: row.email } : {}),
    ...(row.branch ? { branch: row.branch } : {}),
    ...(row.department ? { department: row.department } : {}),
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
  };
}

// Takes a member out of a workspace. Their open work goes to `handTo` when
// given, otherwise to the supervisor queue.
export async function leave(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  memberId: string,
  byUserId: string,
  handTo?: string,
) {
  const { count } = await tx.workspaceMember.deleteMany({
    where: { workspaceId, userId: memberId },
  });
  if (!count) throw unavailable();
  await releaseAssignments(
    tx,
    workspaceId,
    memberId,
    byUserId,
    memberId === byUserId ? 'Member left' : 'Member removed',
    handTo,
  );
  // Favorites are personal and leave with the member.
  await tx.workspaceFavorite.deleteMany({
    where: { workspaceId, userId: memberId },
  });
  await recordActivity(
    tx,
    workspaceId,
    byUserId,
    memberId === byUserId ? 'member.left' : 'member.removed',
  );
}

const lastSupervisor = () =>
  new Problem(
    409,
    'LAST_SUPERVISOR',
    'A workspace needs at least one supervisor. Promote someone else first.',
  );

@Injectable()
export class MembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workspaces: WorkspacesService,
  ) {}

  private async supervisor(workspaceId: string, userId: string) {
    const role = await this.workspaces.role(workspaceId, userId);
    if (role !== WorkspaceRole.SUPERVISOR)
      throw new Problem(
        403,
        'FORBIDDEN',
        'Only a supervisor can manage members.',
      );
  }

  // Membership of a personal workspace never changes.
  private async organization(workspaceId: string) {
    const workspace = await this.prisma.workspace.findUniqueOrThrow({
      where: { id: workspaceId },
      select: { kind: true },
    });
    if (workspace.kind !== WorkspaceKind.ORGANIZATION)
      throw new Problem(
        409,
        'PERSONAL_WORKSPACE',
        'A personal workspace has no other members.',
      );
  }

  async create(userId: string, input: WorkspaceInput) {
    const timeZone = input.timeZone ?? 'UTC';
    const defaultCurrency = input.defaultCurrency ?? 'USD';
    const errors = [
      ...(validTimeZone(timeZone)
        ? []
        : [{ pointer: '/timeZone', code: 'unknownTimeZone' }]),
      ...(currencyDigits(defaultCurrency) === undefined
        ? [{ pointer: '/defaultCurrency', code: 'unknownCurrency' }]
        : []),
    ];
    if (errors.length)
      throw new Problem(
        422,
        'VALIDATION_FAILED',
        'Some fields need attention.',
        errors,
      );
    return this.prisma.$transaction(async (tx) => {
      const workspace = await tx.workspace.create({
        data: {
          name: input.name,
          kind: WorkspaceKind.ORGANIZATION,
          timeZone,
          defaultCurrency,
          members: { create: { userId, role: WorkspaceRole.SUPERVISOR } },
        },
      });
      await recordActivity(tx, workspace.id, userId, 'workspace.created');
      return workspace;
    });
  }

  async members(workspaceId: string, userId: string) {
    const role = await this.workspaces.role(workspaceId, userId);
    const rows = await this.prisma.workspaceMember.findMany({
      where: { workspaceId },
      orderBy: [{ createdAt: 'asc' }, { userId: 'asc' }],
      take: 1000,
    });
    const people = await profiles(
      this.prisma,
      rows.map((row) => row.userId),
    );
    // Only supervisors see email addresses.
    const showEmail = role === WorkspaceRole.SUPERVISOR;
    return {
      entries: rows.map((row) => {
        const person = people.get(row.userId);
        return {
          userId: row.userId,
          name: person?.name ?? 'Former user',
          ...(showEmail && person ? { email: person.email } : {}),
          role: roleFromDb[row.role],
          ...(row.branch ? { branch: row.branch } : {}),
          ...(row.department ? { department: row.department } : {}),
          joinedAt: row.createdAt.toISOString(),
          isYou: row.userId === userId,
        };
      }),
    };
  }

  // Locks the member rows so two supervisors cannot demote each other at
  // once and leave the workspace with none.
  private async supervisors(tx: Prisma.TransactionClient, workspaceId: string) {
    const rows = await tx.$queryRaw<{ userId: string }[]>`
      SELECT "userId" FROM workspace_members
      WHERE "workspaceId" = ${workspaceId}::uuid AND role = 'SUPERVISOR'
      FOR UPDATE
    `;
    return rows.map((row) => row.userId);
  }

  async changeRole(
    workspaceId: string,
    userId: string,
    memberId: string,
    input: MemberInput,
  ) {
    const role = input.role;
    await this.supervisor(workspaceId, userId);
    await this.organization(workspaceId);
    return this.prisma.$transaction(async (tx) => {
      const supervisors = await this.supervisors(tx, workspaceId);
      const member = await tx.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId, userId: memberId } },
      });
      if (!member) throw unavailable();
      await knownBranch(tx, workspaceId, input.branch);
      if (input.branch !== undefined || input.department !== undefined)
        await tx.workspaceMember.update({
          where: { workspaceId_userId: { workspaceId, userId: memberId } },
          data: {
            ...(input.branch !== undefined ? { branch: input.branch } : {}),
            ...(input.department !== undefined
              ? { department: input.department }
              : {}),
          },
        });
      if (!role) {
        await recordActivity(tx, workspaceId, userId, 'member.updated');
        return { userId: memberId, role: roleFromDb[member.role] };
      }
      if (
        role !== 'Supervisor' &&
        supervisors.length === 1 &&
        supervisors[0] === memberId
      )
        throw lastSupervisor();
      await tx.workspaceMember.update({
        where: { workspaceId_userId: { workspaceId, userId: memberId } },
        data: { role: roleToDb[role] },
      });
      // A viewer cannot act, so their open records go to the supervisor queue.
      if (role === 'Viewer')
        await releaseAssignments(
          tx,
          workspaceId,
          memberId,
          userId,
          'Role changed to Viewer',
        );
      await recordActivity(tx, workspaceId, userId, 'member.role_changed');
      return { userId: memberId, role };
    });
  }

  // A supervisor names the workspace's branches. A branch still used by a
  // member or an entry can't be removed.
  async setBranches(workspaceId: string, userId: string, branches: string[]) {
    await this.supervisor(workspaceId, userId);
    await this.organization(workspaceId);
    const next = [...new Set(branches)];
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.workspace.findUniqueOrThrow({
        where: { id: workspaceId },
        select: { branches: true },
      });
      const gone = current.branches.filter((b) => !next.includes(b));
      if (gone.length) {
        const where = { workspaceId, branch: { in: gone } };
        const used = await Promise.all([
          tx.workspaceMember.count({ where }),
          tx.workspaceTool.count({ where }),
          tx.workspaceSubscription.count({ where }),
          tx.workspaceRecord.count({ where }),
          tx.workspaceInvitation.count({
            where: {
              ...where,
              acceptedAt: null,
              revokedAt: null,
              expiresAt: { gt: new Date() },
            },
          }),
        ]);
        if (used.some(Boolean))
          throw new Problem(
            409,
            'BRANCH_IN_USE',
            'Move members and items out of a branch before removing it.',
          );
      }
      await tx.workspace.update({
        where: { id: workspaceId },
        data: { branches: next },
      });
      await recordActivity(tx, workspaceId, userId, 'workspace.branches');
      return { branches: next };
    });
  }

  // A supervisor removes anyone; any member can leave.
  // Their open records go to `handTo` when given, otherwise to the supervisor
  // queue, so no work stays with someone who can no longer act on it.
  async remove(
    workspaceId: string,
    userId: string,
    memberId: string,
    handTo?: string,
  ) {
    if (memberId !== userId) await this.supervisor(workspaceId, userId);
    else await this.workspaces.role(workspaceId, userId);
    await this.organization(workspaceId);
    await this.prisma.$transaction(async (tx) => {
      const supervisors = await this.supervisors(tx, workspaceId);
      if (supervisors.length === 1 && supervisors[0] === memberId)
        throw lastSupervisor();
      if (
        handTo &&
        (handTo === memberId || !(await assignable(tx, workspaceId, handTo)))
      )
        throw new Problem(
          422,
          'VALIDATION_FAILED',
          'Choose a member who can take over this work.',
          [{ pointer: '/handTo', code: 'notAssignable' }],
        );
      await leave(tx, workspaceId, memberId, userId, handTo);
    });
  }

  async invite(workspaceId: string, userId: string, input: InvitationInput) {
    const role = input.role;
    await this.supervisor(workspaceId, userId);
    await this.organization(workspaceId);
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(
      Date.now() + INVITATION_DAYS * 24 * 60 * 60 * 1000,
    );
    const invitation = await this.prisma.$transaction(async (tx) => {
      await knownBranch(tx, workspaceId, input.branch);
      const row = await tx.workspaceInvitation.create({
        data: {
          workspaceId,
          role: roleToDb[role],
          name: input.name ?? '',
          email: input.email?.toLowerCase() ?? null,
          branch: input.branch ?? null,
          department: input.department ?? null,
          tokenHash: hash(token),
          createdById: userId,
          expiresAt,
        },
      });
      await recordActivity(tx, workspaceId, userId, 'invitation.created');
      return row;
    });
    return {
      ...invitationBody(invitation),
      // Shown once. Share it privately; anyone signed in who has it can join.
      token,
    };
  }

  async invitations(workspaceId: string, userId: string) {
    await this.supervisor(workspaceId, userId);
    const rows = await this.prisma.workspaceInvitation.findMany({
      where: {
        workspaceId,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 200,
    });
    return {
      entries: rows.map(invitationBody),
    };
  }

  async revoke(workspaceId: string, userId: string, invitationId: string) {
    await this.supervisor(workspaceId, userId);
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.workspaceInvitation.updateMany({
        where: {
          id: invitationId,
          workspaceId,
          acceptedAt: null,
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });
      if (!count) throw unavailable();
      await recordActivity(tx, workspaceId, userId, 'invitation.revoked');
    });
  }

  // Unknown, used, revoked and expired tokens all get the same 404.
  async accept(userId: string, token: string) {
    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const invitation = await tx.workspaceInvitation.findUnique({
        where: { tokenHash: hash(token) },
      });
      if (
        !invitation ||
        invitation.acceptedAt ||
        invitation.revokedAt ||
        invitation.expiresAt <= now
      )
        throw unavailable();
      const { count } = await tx.workspaceInvitation.updateMany({
        where: { id: invitation.id, acceptedAt: null, revokedAt: null },
        data: { acceptedAt: now, acceptedById: userId },
      });
      if (!count) throw unavailable();
      const existing = await tx.workspaceMember.findUnique({
        where: {
          workspaceId_userId: { workspaceId: invitation.workspaceId, userId },
        },
      });
      // An existing member keeps their role; the link is still used up.
      if (!existing) {
        await tx.workspaceMember.create({
          data: {
            workspaceId: invitation.workspaceId,
            userId,
            role: invitation.role,
            branch: invitation.branch,
            department: invitation.department,
          },
        });
        await recordActivity(
          tx,
          invitation.workspaceId,
          userId,
          'member.joined',
        );
      }
      return tx.workspace.findUniqueOrThrow({
        where: { id: invitation.workspaceId },
      });
    });
  }
}
