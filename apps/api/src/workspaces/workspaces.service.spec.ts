import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PrismaService } from '../prisma/index.js';

import { Problem } from './problem.js';
import type { ToolInput } from './dto.js';
import { WorkspacesService, toolBody } from './workspaces.service.js';

const W = '11111111-1111-4111-8111-111111111111';
const T = '22222222-2222-4222-8222-222222222222';
const K = '33333333-3333-4333-8333-333333333333';
const input = {
  name: 'Studio calendar',
  category: 'Scheduling',
  access: 'Subscription',
  status: 'Active',
} satisfies ToolInput;
const row = {
  id: T,
  workspaceId: W,
  revision: 1,
  name: 'Studio calendar',
  description: '',
  category: 'Scheduling',
  department: null,
  departments: [] as string[],
  website: null,
  access: 'SUBSCRIPTION',
  status: 'ACTIVE',
  archivedAt: null,
  assigneeId: null,
  branch: null,
  createdById: 'u1',
  idempotencyKey: K,
  requestHash: '',
  createdAt: new Date('2026-12-17T00:00:00Z'),
  updatedAt: new Date('2026-12-17T00:00:00Z'),
} as const;

async function status(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(Problem);
    return (error as Problem).getStatus();
  }
  throw new Error('expected a problem');
}

describe('WorkspacesService', () => {
  const prisma = {
    $transaction: vi.fn(),
    workspaceActivity: { create: vi.fn() },
    workspaceFavorite: { findMany: vi.fn(), deleteMany: vi.fn() },
    workspaceAttachment: { updateMany: vi.fn() },
    workspace: { findUnique: vi.fn(), create: vi.fn() },
    workspaceMember: { findUnique: vi.fn(), findMany: vi.fn() },
    workspaceTool: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
  };
  const service = new WorkspacesService(prisma as unknown as PrismaService);
  const member = (role: string) =>
    prisma.workspaceMember.findUnique.mockResolvedValue({ role });

  beforeEach(() => {
    vi.resetAllMocks();
    prisma.$transaction.mockImplementation(
      (run: (client: typeof prisma) => Promise<unknown>) => run(prisma),
    );
  });

  it('deletes only archived tools at the stated revision', async () => {
    member('STAFF');
    prisma.workspaceTool.findFirst.mockResolvedValue({
      revision: 2,
      archivedAt: null,
    });
    expect(await status(service.deleteTool(W, 'u1', T, 2))).toBe(409);
    expect(await status(service.deleteTool(W, 'u1', T, 1))).toBe(412);
    prisma.workspaceTool.findFirst.mockResolvedValue({
      revision: 2,
      archivedAt: new Date(),
    });
    prisma.workspaceTool.deleteMany.mockResolvedValue({ count: 1 });
    await service.deleteTool(W, 'u1', T, 2);
    expect(prisma.workspaceAttachment.updateMany).toHaveBeenCalledWith({
      where: {
        workspaceId: W,
        targetKind: 'TOOL',
        targetId: T,
        removedAt: null,
      },
      data: { removedAt: expect.any(Date) as Date },
    });
    expect(prisma.workspaceFavorite.deleteMany).toHaveBeenCalledWith({
      where: { workspaceId: W, targetKind: 'TOOL', targetId: T },
    });
    member('VIEWER');
    expect(await status(service.deleteTool(W, 'u1', T, 2))).toBe(403);
  });

  it('shapes a tool for the v2 contract', () => {
    expect(toolBody({ ...row })).toEqual({
      id: T,
      revision: 1,
      updatedAt: '2026-12-17T00:00:00.000Z',
      archivedAt: null,
      name: 'Studio calendar',
      description: '',
      category: 'Scheduling',
      departments: [],
      website: null,
      createdAt: '2026-12-17T00:00:00.000Z',
      access: 'Subscription',
      status: 'Active',
      assigneeId: null,
      branch: null,
    });
  });

  it('creates a personal workspace on first use', async () => {
    prisma.workspace.findUnique.mockResolvedValue(null);
    prisma.workspace.create.mockResolvedValue({ id: W });
    await expect(service.ensurePersonal('u1')).resolves.toBe(W);
    expect(prisma.workspace.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          kind: 'PERSONAL',
          personalOwnerId: 'u1',
          members: { create: { userId: 'u1', role: 'SUPERVISOR' } },
        }),
      }),
    );
  });

  it('hides workspaces from non-members and blocks viewers from writing', async () => {
    prisma.workspaceMember.findUnique.mockResolvedValue(null);
    expect(await status(service.listTools(W, 'u2', {}))).toBe(404);
    member('VIEWER');
    expect(await status(service.createTool(W, 'u2', K, input))).toBe(403);
    expect(await status(service.updateTool(W, 'u2', T, 1, input))).toBe(403);
    expect(prisma.workspaceTool.create).not.toHaveBeenCalled();
  });

  it('replays an identical create and rejects a reused key', async () => {
    member('STAFF');
    prisma.workspaceTool.findUnique.mockResolvedValue(null);
    prisma.workspaceTool.create.mockImplementation(({ data }) => ({
      ...row,
      ...data,
    }));
    const first = await service.createTool(W, 'u1', K, input);
    prisma.workspaceTool.findUnique.mockResolvedValue(first);
    await expect(service.createTool(W, 'u1', K, input)).resolves.toBe(first);
    expect(
      await status(service.createTool(W, 'u1', K, { ...input, name: 'Other' })),
    ).toBe(409);
    expect(prisma.workspaceTool.create).toHaveBeenCalledTimes(1);
  });

  it('updates only the expected revision', async () => {
    member('SUPERVISOR');
    prisma.workspaceTool.updateMany.mockResolvedValue({ count: 0 });
    prisma.workspaceTool.findFirst.mockResolvedValue({ ...row, revision: 2 });
    expect(await status(service.updateTool(W, 'u1', T, 1, input))).toBe(412);
    expect(prisma.workspaceTool.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: T, workspaceId: W, revision: 1 },
        data: expect.objectContaining({
          revision: { increment: 1 },
          department: null,
          website: null,
          description: '',
        }),
      }),
    );
    prisma.workspaceTool.findFirst.mockResolvedValue(null);
    expect(await status(service.updateTool(W, 'u1', T, 2, input))).toBe(404);
  });

  it('pages tools and refuses a cursor from a different search', async () => {
    member('VIEWER');
    prisma.workspaceTool.findMany.mockResolvedValue([
      { ...row, id: 'b' },
      { ...row, id: 'a' },
    ]);
    const page = await service.listTools(W, 'u1', { limit: 1 });
    expect(page.entries).toHaveLength(1);
    expect(page.nextCursor).toBeTypeOf('string');
    await service.listTools(W, 'u1', { limit: 1, cursor: page.nextCursor });
    expect(prisma.workspaceTool.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        take: 2,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      }),
    );
    expect(
      await status(
        service.listTools(W, 'u1', { q: 'x', cursor: page.nextCursor }),
      ),
    ).toBe(400);
    expect(await status(service.listTools(W, 'u1', { cursor: 'nope' }))).toBe(
      400,
    );
  });
});
