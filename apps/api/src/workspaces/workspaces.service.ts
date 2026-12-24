import { Injectable } from '@nestjs/common';

import { PrismaService } from '../prisma/index.js';
import {
  AccessType,
  Prisma,
  TargetKind,
  TrackerToolStatus,
  WorkspaceKind,
  WorkspaceRole,
} from '../generated/prisma/client.js';

import {
  type Access,
  PAGE_DEFAULT,
  type PageQuery,
  type Status,
  type ToolInput,
  type ToolListQuery,
} from './dto.js';
import {
  type Member,
  canSee,
  checkAssignee,
  checkBranch,
  checkChange,
  seen,
} from './access.js';
import { dropAttachments, recordActivity } from './activity.js';
import { Problem } from './problem.js';
import {
  dateKey,
  decodeCursor,
  digest,
  encodeCursor,
  unavailable,
} from './paging.js';

const accessToDb: Record<Access, AccessType> = {
  Free: AccessType.FREE,
  Licensed: AccessType.LICENSED,
  Subscription: AccessType.SUBSCRIPTION,
};
const accessFromDb: Record<AccessType, Access> = {
  FREE: 'Free',
  LICENSED: 'Licensed',
  SUBSCRIPTION: 'Subscription',
};
const roleName = {
  SUPERVISOR: 'Supervisor',
  STAFF: 'Staff',
  VIEWER: 'Viewer',
} as const;
const statusToDb: Record<Status, TrackerToolStatus> = {
  Active: TrackerToolStatus.ACTIVE,
  Inactive: TrackerToolStatus.INACTIVE,
};

type ToolRow = Prisma.WorkspaceToolGetPayload<object>;

export function toolBody(tool: ToolRow) {
  return {
    id: tool.id,
    revision: tool.revision,
    updatedAt: tool.updatedAt.toISOString(),
    archivedAt: tool.archivedAt?.toISOString() ?? null,
    name: tool.name,
    description: tool.description,
    category: tool.category,
    ...(tool.department ? { department: tool.department } : {}),
    departments: tool.departments,
    website: tool.website,
    createdAt: tool.createdAt.toISOString(),
    access: accessFromDb[tool.access],
    status: tool.status === TrackerToolStatus.ACTIVE ? 'Active' : 'Inactive',
    assigneeId: tool.assigneeId,
    branch: tool.branch,
  };
}

// PUT replaces every editable field, so omitted optional fields are cleared.
function fields(input: ToolInput) {
  return {
    name: input.name,
    description: input.description ?? '',
    category: input.category,
    department: input.departments?.length
      ? input.departments[0]
      : (input.department ?? null),
    departments: input.departments?.length
      ? [...new Set(input.departments)]
      : input.department
        ? [input.department]
        : [],
    website: input.website ?? null,
    access: accessToDb[input.access],
    status: statusToDb[input.status],
  };
}

@Injectable()
export class WorkspacesService {
  constructor(private readonly prisma: PrismaService) {}

  // Every person gets one personal workspace, created on first use.
  async ensurePersonal(userId: string) {
    const existing = await this.prisma.workspace.findUnique({
      where: { personalOwnerId: userId },
      select: { id: true },
    });
    if (existing) return existing.id;
    try {
      const created = await this.prisma.workspace.create({
        data: {
          name: 'Personal',
          kind: WorkspaceKind.PERSONAL,
          personalOwnerId: userId,
          members: { create: { userId, role: WorkspaceRole.SUPERVISOR } },
        },
        select: { id: true },
      });
      return created.id;
    } catch (error) {
      // A parallel request created it first.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const raced = await this.prisma.workspace.findUniqueOrThrow({
          where: { personalOwnerId: userId },
          select: { id: true },
        });
        return raced.id;
      }
      throw error;
    }
  }

  async listWorkspaces(userId: string, query: PageQuery) {
    await this.ensurePersonal(userId);
    const limit = query.limit ?? PAGE_DEFAULT;
    const scope = digest(['workspaces', userId]).slice(0, 24);
    const after = query.cursor ? decodeCursor(query.cursor, scope) : undefined;
    const rows = await this.prisma.workspaceMember.findMany({
      where: {
        userId,
        ...(after
          ? {
              OR: [
                { createdAt: { gt: dateKey(after[0]) } },
                { createdAt: dateKey(after[0]), workspaceId: { gt: after[1] } },
              ],
            }
          : {}),
      },
      include: { workspace: true },
      orderBy: [{ createdAt: 'asc' }, { workspaceId: 'asc' }],
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      entries: page.map(({ workspace, role, branch, department }) => ({
        id: workspace.id,
        name: workspace.name,
        kind:
          workspace.kind === WorkspaceKind.PERSONAL
            ? 'personal'
            : 'organization',
        timeZone: workspace.timeZone,
        defaultCurrency: workspace.defaultCurrency,
        branches: workspace.branches,
        // The signed-in person's place in it.
        you: {
          role: roleName[role],
          ...(branch ? { branch } : {}),
          ...(department ? { department } : {}),
        },
      })),
      ...(rows.length > limit && last
        ? {
            nextCursor: encodeCursor(scope, [
              last.createdAt.toISOString(),
              last.workspaceId,
            ]),
          }
        : {}),
    };
  }

  // Non-members get the same 404 as an unknown workspace.
  async role(workspaceId: string, userId: string) {
    const member = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
      select: { role: true },
    });
    if (!member) throw unavailable();
    return member.role;
  }

  // The member's role and branch. Non-members get a 404.
  async member(workspaceId: string, userId: string): Promise<Member> {
    const member = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
      select: { role: true, branch: true },
    });
    if (!member) throw unavailable();
    return { userId, role: member.role, branch: member.branch };
  }

  async editor(workspaceId: string, userId: string) {
    const role = await this.role(workspaceId, userId);
    if (role === WorkspaceRole.VIEWER) throw new Problem(403);
    return role;
  }

  async listTools(workspaceId: string, userId: string, query: ToolListQuery) {
    const member = await this.member(workspaceId, userId);
    const limit = query.limit ?? PAGE_DEFAULT;
    const sort = query.sort ?? 'modified';
    const filters: Prisma.WorkspaceToolWhereInput[] = [
      { workspaceId },
      seen(member),
      { archivedAt: query.archived ? { not: null } : null },
    ];
    if (query.q)
      filters.push({
        OR: [
          { name: { contains: query.q, mode: 'insensitive' } },
          { description: { contains: query.q, mode: 'insensitive' } },
        ],
      });
    if (query.favorite !== undefined) {
      const marked = await this.prisma.workspaceFavorite.findMany({
        where: { workspaceId, userId, targetKind: TargetKind.TOOL },
        select: { targetId: true },
      });
      const ids = marked.map(({ targetId }) => targetId);
      filters.push({ id: query.favorite ? { in: ids } : { notIn: ids } });
    }
    if (query.category) filters.push({ category: query.category });
    if (query.department) filters.push({ department: query.department });
    if (query.access) filters.push({ access: accessToDb[query.access] });
    if (query.status) filters.push({ status: statusToDb[query.status] });
    const { q, category, department, archived, favorite, access, status } =
      query;
    const search = {
      q,
      category,
      department,
      archived,
      favorite,
      access,
      status,
      sort,
    };
    const scope = digest(['tools', userId, workspaceId, search]).slice(0, 24);
    if (query.cursor) {
      const [key, id] = decodeCursor(query.cursor, scope);
      filters.push(
        sort === 'name'
          ? { OR: [{ name: { gt: key } }, { name: key, id: { gt: id } }] }
          : {
              OR: [
                { updatedAt: { lt: dateKey(key) } },
                { updatedAt: dateKey(key), id: { lt: id } },
              ],
            },
      );
    }
    const orderBy: Prisma.WorkspaceToolOrderByWithRelationInput[] =
      sort === 'name'
        ? [{ name: 'asc' }, { id: 'asc' }]
        : [{ updatedAt: 'desc' }, { id: 'desc' }];
    const rows = await this.prisma.workspaceTool.findMany({
      where: { AND: filters },
      orderBy,
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      entries: page.map(toolBody),
      ...(rows.length > limit && last
        ? {
            nextCursor: encodeCursor(scope, [
              sort === 'name' ? last.name : last.updatedAt.toISOString(),
              last.id,
            ]),
          }
        : {}),
    };
  }

  async getTool(workspaceId: string, userId: string, toolId: string) {
    const member = await this.member(workspaceId, userId);
    const tool = await this.prisma.workspaceTool.findFirst({
      where: { id: toolId, workspaceId, ...seen(member) },
    });
    if (!tool) throw unavailable();
    return tool;
  }

  async createTool(
    workspaceId: string,
    userId: string,
    idempotencyKey: string,
    input: ToolInput,
  ) {
    const member = await this.member(workspaceId, userId);
    checkChange(member, { assigneeId: null });
    const data = {
      ...fields(input),
      branch: input.branch ?? null,
      assigneeId: input.assigneeId ?? null,
    };
    const requestHash = digest(data);
    const key = {
      workspaceId_createdById_idempotencyKey: {
        workspaceId,
        createdById: userId,
        idempotencyKey,
      },
    };
    const replay = async () => {
      const earlier = await this.prisma.workspaceTool.findUnique({
        where: key,
      });
      if (!earlier) return undefined;
      if (earlier.requestHash !== requestHash)
        throw new Problem(
          409,
          'IDEMPOTENCY_KEY_REUSED',
          'This Idempotency-Key was already used for a different request.',
        );
      return earlier;
    };
    const earlier = await replay();
    if (earlier) return earlier;
    try {
      return await this.prisma.$transaction(async (tx) => {
        await checkBranch(tx, workspaceId, member, data.branch);
        await checkAssignee(tx, workspaceId, member, data.assigneeId);
        const tool = await tx.workspaceTool.create({
          data: {
            ...data,
            workspaceId,
            createdById: userId,
            idempotencyKey,
            requestHash,
          },
        });
        await recordActivity(tx, workspaceId, userId, 'tool.created', {
          kind: 'tool',
          id: tool.id,
        });
        return tool;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const raced = await replay();
        if (raced) return raced;
      }
      throw error;
    }
  }

  async updateTool(
    workspaceId: string,
    userId: string,
    toolId: string,
    expectedRevision: number,
    input: ToolInput,
  ) {
    const member = await this.member(workspaceId, userId);
    checkChange(member, { assigneeId: null });
    const count = await this.prisma.$transaction(async (tx) => {
      const current = await tx.workspaceTool.findFirst({
        where: { id: toolId, workspaceId },
        select: { branch: true, assigneeId: true },
      });
      if (!current || !canSee(member, current)) throw unavailable();
      checkChange(member, current);
      const branch = input.branch === undefined ? current.branch : input.branch;
      const assigneeId =
        input.assigneeId === undefined ? current.assigneeId : input.assigneeId;
      await checkBranch(tx, workspaceId, member, branch, current.branch);
      await checkAssignee(
        tx,
        workspaceId,
        member,
        assigneeId,
        current.assigneeId,
      );
      const result = await tx.workspaceTool.updateMany({
        where: { id: toolId, workspaceId, revision: expectedRevision },
        data: {
          ...fields(input),
          branch,
          assigneeId,
          revision: { increment: 1 },
        },
      });
      if (result.count)
        await recordActivity(tx, workspaceId, userId, 'tool.updated', {
          kind: 'tool',
          id: toolId,
        });
      return result.count;
    });
    const tool = await this.prisma.workspaceTool.findFirst({
      where: { id: toolId, workspaceId },
    });
    if (!tool) throw unavailable();
    if (!count) throw new Problem(412);
    return tool;
  }

  async deleteTool(
    workspaceId: string,
    userId: string,
    toolId: string,
    expectedRevision: number,
  ) {
    const member = await this.member(workspaceId, userId);
    checkChange(member, { assigneeId: null });
    await this.prisma.$transaction(async (tx) => {
      const tool = await tx.workspaceTool.findFirst({
        where: { id: toolId, workspaceId },
        select: {
          revision: true,
          archivedAt: true,
          branch: true,
          assigneeId: true,
        },
      });
      if (!tool || !canSee(member, tool)) throw unavailable();
      checkChange(member, tool);
      if (tool.revision !== expectedRevision) throw new Problem(412);
      if (!tool.archivedAt)
        throw new Problem(
          409,
          'NOT_ARCHIVED',
          'Move the tool to Trash before deleting it.',
        );
      const { count } = await tx.workspaceTool.deleteMany({
        where: { id: toolId, workspaceId, revision: expectedRevision },
      });
      if (!count) throw new Problem(412);
      await tx.workspaceFavorite.deleteMany({
        where: { workspaceId, targetKind: TargetKind.TOOL, targetId: toolId },
      });
      await dropAttachments(tx, workspaceId, TargetKind.TOOL, toolId);
      await recordActivity(tx, workspaceId, userId, 'tool.deleted');
    });
  }
}
