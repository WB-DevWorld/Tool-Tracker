import { createHash } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import { PrismaService } from '../prisma/index.js';
import {
  AccessType,
  Prisma,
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
import { Problem } from './problem.js';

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
    website: tool.website,
    access: accessFromDb[tool.access],
    status: tool.status === TrackerToolStatus.ACTIVE ? 'Active' : 'Inactive',
  };
}

// PUT replaces every editable field, so omitted optional fields are cleared.
function fields(input: ToolInput) {
  return {
    name: input.name,
    description: input.description ?? '',
    category: input.category,
    department: input.department ?? null,
    website: input.website ?? null,
    access: accessToDb[input.access],
    status: statusToDb[input.status],
  };
}

const digest = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');

// Opaque cursor bound to the actor, workspace, filters and order, so a cursor
// cannot be replayed against a different search.
function encodeCursor(scope: string, key: [string, string]) {
  return Buffer.from(JSON.stringify([scope, ...key])).toString('base64url');
}
function decodeCursor(cursor: string, scope: string): [string, string] {
  try {
    const value: unknown = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    );
    if (
      Array.isArray(value) &&
      value.length === 3 &&
      value.every((part) => typeof part === 'string') &&
      value[0] === scope
    )
      return [value[1], value[2]];
  } catch {
    /* reported below */
  }
  throw new Problem(400, 'INVALID_CURSOR', 'Start the search again.');
}
function dateKey(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime()))
    throw new Problem(400, 'INVALID_CURSOR', 'Start the search again.');
  return date;
}

const unavailable = () =>
  new Problem(404, 'NOT_FOUND', 'This item is unavailable.');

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
      entries: page.map(({ workspace }) => ({
        id: workspace.id,
        name: workspace.name,
        kind:
          workspace.kind === WorkspaceKind.PERSONAL
            ? 'personal'
            : 'organization',
        timeZone: workspace.timeZone,
        defaultCurrency: workspace.defaultCurrency,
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

  private async editor(workspaceId: string, userId: string) {
    if ((await this.role(workspaceId, userId)) === WorkspaceRole.VIEWER)
      throw new Problem(403);
  }

  async listTools(workspaceId: string, userId: string, query: ToolListQuery) {
    await this.role(workspaceId, userId);
    const limit = query.limit ?? PAGE_DEFAULT;
    const sort = query.sort ?? 'modified';
    const filters: Prisma.WorkspaceToolWhereInput[] = [
      { workspaceId },
      { archivedAt: query.archived ? { not: null } : null },
    ];
    if (query.q)
      filters.push({
        OR: [
          { name: { contains: query.q, mode: 'insensitive' } },
          { description: { contains: query.q, mode: 'insensitive' } },
        ],
      });
    if (query.category) filters.push({ category: query.category });
    if (query.department) filters.push({ department: query.department });
    if (query.access) filters.push({ access: accessToDb[query.access] });
    if (query.status) filters.push({ status: statusToDb[query.status] });
    const { q, category, department, archived, access, status } = query;
    const search = { q, category, department, archived, access, status, sort };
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
    await this.role(workspaceId, userId);
    const tool = await this.prisma.workspaceTool.findFirst({
      where: { id: toolId, workspaceId },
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
    await this.editor(workspaceId, userId);
    const data = fields(input);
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
      return await this.prisma.workspaceTool.create({
        data: {
          ...data,
          workspaceId,
          createdById: userId,
          idempotencyKey,
          requestHash,
        },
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
    await this.editor(workspaceId, userId);
    const { count } = await this.prisma.workspaceTool.updateMany({
      where: { id: toolId, workspaceId, revision: expectedRevision },
      data: { ...fields(input), revision: { increment: 1 } },
    });
    const tool = await this.prisma.workspaceTool.findFirst({
      where: { id: toolId, workspaceId },
    });
    if (!tool) throw unavailable();
    if (!count) throw new Problem(412);
    return tool;
  }
}
