import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PrismaService } from '../prisma/index.js';

import { OrganizeService } from './organize.service.js';
import { Problem } from './problem.js';
import type { WorkspacesService } from './workspaces.service.js';

const W = '11111111-1111-4111-8111-111111111111';
const T = '22222222-2222-4222-8222-222222222222';
const K = '33333333-3333-4333-8333-333333333333';

async function problem(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(Problem);
    return error as Problem;
  }
  throw new Error('expected a problem');
}

describe('OrganizeService', () => {
  const prisma = {
    $transaction: vi.fn(),
    workspaceOperation: { findUnique: vi.fn(), create: vi.fn() },
    workspaceActivity: { create: vi.fn() },
    workspaceTool: { updateMany: vi.fn(), findFirst: vi.fn() },
    workspaceSubscription: { updateMany: vi.fn(), findFirst: vi.fn() },
    workspaceFavorite: { upsert: vi.fn(), deleteMany: vi.fn() },
    workspaceRecord: { updateMany: vi.fn(), findFirst: vi.fn() },
    workspaceRecordRevision: { create: vi.fn() },
  };
  const workspaces = {
    role: vi.fn(),
    editor: vi.fn(),
    // The member's role is whatever editor() or role() is set to return.
    member: vi.fn(async (w: string, u: string) => ({
      userId: u,
      role:
        ((await workspaces.editor(w, u)) as string | undefined) ??
        ((await workspaces.role(w, u)) as string | undefined) ??
        'SUPERVISOR',
      branch: null,
    })),
  };
  const service = new OrganizeService(
    prisma as unknown as PrismaService,
    workspaces as unknown as WorkspacesService,
  );
  beforeEach(() => {
    vi.resetAllMocks();
    prisma.$transaction.mockImplementation(
      (run: (client: typeof prisma) => Promise<unknown>) => run(prisma),
    );
    prisma.workspaceOperation.findUnique.mockResolvedValue(null);
  });

  it('archives every target with an audit event and a receipt', async () => {
    prisma.workspaceTool.updateMany.mockResolvedValue({ count: 1 });
    await service.archive(W, 'u1', K, {
      action: 'archive',
      targets: [{ kind: 'tool', id: T, revision: 2 }],
    });
    expect(prisma.workspaceTool.updateMany).toHaveBeenCalledWith({
      where: { id: T, workspaceId: W, revision: 2, archivedAt: null },
      data: { archivedAt: expect.any(Date), revision: { increment: 1 } },
    });
    expect(prisma.workspaceActivity.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'tool.archived',
        targetKind: 'TOOL',
        targetId: T,
      }),
    });
    expect(prisma.workspaceOperation.create).toHaveBeenCalled();
  });

  it('rejects duplicates, stale revisions and items already archived', async () => {
    const target = { kind: 'tool' as const, id: T, revision: 2 };
    expect(
      (
        await problem(
          service.archive(W, 'u1', K, {
            action: 'archive',
            targets: [target, { ...target, id: T.toUpperCase() }],
          }),
        )
      ).getStatus(),
    ).toBe(422);
    prisma.workspaceTool.updateMany.mockResolvedValue({ count: 0 });
    prisma.workspaceTool.findFirst.mockResolvedValue({ revision: 3 });
    expect(
      (
        await problem(
          service.archive(W, 'u1', K, { action: 'archive', targets: [target] }),
        )
      ).getStatus(),
    ).toBe(412);
    prisma.workspaceTool.findFirst.mockResolvedValue({ revision: 2 });
    expect(
      (
        await problem(
          service.archive(W, 'u1', K, { action: 'archive', targets: [target] }),
        )
      ).code,
    ).toBe('ALREADY_ARCHIVED');
    expect(prisma.workspaceOperation.create).not.toHaveBeenCalled();
  });

  it('lets staff move only unassigned records and their own to Trash', async () => {
    const target = { kind: 'record' as const, id: T, revision: 4 };
    workspaces.editor.mockResolvedValue('STAFF');
    prisma.workspaceRecord.findFirst.mockResolvedValue({
      revision: 4,
      assigneeId: 'u2',
      values: {},
      status: 'DRAFT',
      departments: [],
      occurrences: [],
    });
    expect(
      (
        await problem(
          service.archive(W, 'u1', K, { action: 'archive', targets: [target] }),
        )
      ).code,
    ).toBe('ASSIGNED_ELSEWHERE');
    expect(prisma.workspaceRecord.updateMany).not.toHaveBeenCalled();
    prisma.workspaceRecord.findFirst.mockResolvedValue({
      revision: 4,
      assigneeId: null,
      values: {},
      status: 'DRAFT',
      departments: [],
      occurrences: [],
    });
    prisma.workspaceRecord.updateMany.mockResolvedValue({ count: 1 });
    await service.archive(W, 'u1', K, { action: 'archive', targets: [target] });
    expect(prisma.workspaceRecordRevision.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ recordId: T, revision: 5 }),
      }),
    );
  });

  it('only marks items that exist in the workspace', async () => {
    prisma.workspaceTool.findFirst.mockResolvedValue(null);
    expect(
      (
        await problem(
          service.favorite(W, 'u1', {
            target: { kind: 'tool', id: T },
            favorite: true,
          }),
        )
      ).getStatus(),
    ).toBe(404);
    expect(prisma.workspaceFavorite.upsert).not.toHaveBeenCalled();
  });
});
