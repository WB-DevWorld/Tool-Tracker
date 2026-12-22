import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PrismaService } from '../prisma/index.js';

import { MembersService, validTimeZone } from './members.service.js';
import { Problem } from './problem.js';
import type { WorkspacesService } from './workspaces.service.js';

const W = '11111111-1111-4111-8111-111111111111';

async function problem(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(Problem);
    return error as Problem;
  }
  throw new Error('expected a problem');
}

describe('MembersService', () => {
  const prisma = {
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
    workspace: { findUniqueOrThrow: vi.fn(), create: vi.fn() },
    workspaceMember: {
      findUnique: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
      create: vi.fn(),
    },
    workspaceFavorite: { deleteMany: vi.fn() },
    workspaceInvitation: {
      create: vi.fn(),
      findUnique: vi.fn(),
      updateMany: vi.fn(),
    },
    workspaceActivity: { create: vi.fn() },
  };
  const workspaces = {
    role: vi.fn(),
    member: vi.fn(async (w: string, u: string) => ({
      userId: u,
      role:
        ((await workspaces.role(w, u)) as string | undefined) ?? 'SUPERVISOR',
      branch: null,
    })),
  };
  const service = new MembersService(
    prisma as unknown as PrismaService,
    workspaces as unknown as WorkspacesService,
  );
  beforeEach(() => {
    vi.resetAllMocks();
    prisma.$transaction.mockImplementation(
      (run: (client: typeof prisma) => Promise<unknown>) => run(prisma),
    );
    prisma.workspace.findUniqueOrThrow.mockResolvedValue({
      kind: 'ORGANIZATION',
    });
    workspaces.role.mockResolvedValue('SUPERVISOR');
  });

  it('validates time zones and currencies for a new workspace', async () => {
    expect(validTimeZone('Africa/Accra')).toBe(true);
    expect(validTimeZone('Mars/Base')).toBe(false);
    const error = await problem(
      service.create('u1', {
        name: 'Studio',
        timeZone: 'Mars/Base',
        defaultCurrency: 'ZZZ',
      }),
    );
    expect(error.errors?.map(({ pointer }) => pointer)).toEqual([
      '/timeZone',
      '/defaultCurrency',
    ]);
  });

  it('never leaves a workspace without a supervisor', async () => {
    prisma.$queryRaw.mockResolvedValue([{ userId: 'u1' }]);
    prisma.workspaceMember.findUnique.mockResolvedValue({ role: 'SUPERVISOR' });
    expect(
      (await problem(service.changeRole(W, 'u1', 'u1', { role: 'Staff' })))
        .code,
    ).toBe('LAST_SUPERVISOR');
    expect((await problem(service.remove(W, 'u1', 'u1'))).code).toBe(
      'LAST_SUPERVISOR',
    );
    expect(prisma.workspaceMember.update).not.toHaveBeenCalled();
    expect(prisma.workspaceMember.deleteMany).not.toHaveBeenCalled();
  });

  it('keeps personal workspaces to one member and staff out of member admin', async () => {
    prisma.workspace.findUniqueOrThrow.mockResolvedValue({ kind: 'PERSONAL' });
    expect(
      (await problem(service.invite(W, 'u1', { role: 'Staff' }))).code,
    ).toBe('PERSONAL_WORKSPACE');
    workspaces.role.mockResolvedValue('STAFF');
    expect(
      (
        await problem(service.changeRole(W, 'u2', 'u3', { role: 'Viewer' }))
      ).getStatus(),
    ).toBe(403);
  });

  it('stores only a hash of the invitation token', async () => {
    prisma.workspaceInvitation.create.mockImplementation(({ data }) => ({
      id: 'i1',
      createdAt: new Date(),
      ...data,
    }));
    const invitation = await service.invite(W, 'u1', {
      role: 'Viewer',
      name: 'Ama',
      email: 'Ama@Example.com',
    });
    const stored = prisma.workspaceInvitation.create.mock.calls[0][0].data;
    expect(invitation.token).toHaveLength(43);
    expect(stored.tokenHash).toHaveLength(64);
    expect(stored.tokenHash).not.toContain(invitation.token);
    expect(stored.role).toBe('VIEWER');
    expect(stored.email).toBe('ama@example.com');
    expect(invitation).toMatchObject({ name: 'Ama', role: 'Viewer' });
  });

  it('treats used, revoked and expired invitations as unknown', async () => {
    for (const invitation of [
      null,
      { acceptedAt: new Date(), expiresAt: new Date(Date.now() + 1e6) },
      { revokedAt: new Date(), expiresAt: new Date(Date.now() + 1e6) },
      { expiresAt: new Date(Date.now() - 1) },
    ]) {
      prisma.workspaceInvitation.findUnique.mockResolvedValue(invitation);
      expect(
        (await problem(service.accept('u2', 'x'.repeat(43)))).getStatus(),
      ).toBe(404);
    }
    expect(prisma.workspaceMember.create).not.toHaveBeenCalled();
  });
});
