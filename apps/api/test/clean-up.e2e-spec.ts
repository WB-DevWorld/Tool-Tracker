import type { ChildProcess } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';

import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient } from '../src/generated/prisma/client.js';
import { startApi } from './start-api.js';

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY);

// Invented rows only: for each kind, one just past its date and one just
// before it. The API itself must take the first and leave the second.
describe('the daily clean-up', () => {
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.TEST_DATABASE_URL }),
  });
  let child: ChildProcess | undefined;

  afterAll(async () => {
    if (child?.exitCode === null) {
      child.kill();
      await once(child, 'exit');
    }
    await prisma.$disconnect();
  });

  it('removes what is past its date and nothing else', async () => {
    const userId = randomUUID();
    await prisma.user.create({
      data: { id: userId, name: 'Ama', email: `${userId}@example.com` },
    });
    const { id: workspaceId } = await prisma.workspace.create({
      data: { name: 'Clean-up', kind: 'ORGANIZATION' },
    });
    const made = async (past: boolean) => {
      const id = randomUUID();
      const at = (days: number) => ago(past ? days + 0.1 : days - 0.1);
      await prisma.session.create({
        data: {
          id,
          token: id,
          userId,
          expiresAt: at(1),
          accessLobby: {
            create: {
              receipt: 'x',
              receiptExpiresAt: at(1),
              checkedAt: at(1),
              endsAt: at(1),
            },
          },
        },
      });
      await prisma.verification.create({
        data: { id, identifier: id, value: 'x', expiresAt: at(1) },
      });
      await prisma.workspaceInvitation.create({
        data: {
          id,
          workspaceId,
          role: 'STAFF',
          name: 'Kofi',
          email: 'kofi@example.com',
          tokenHash: createHash('sha256').update(id).digest('hex'),
          createdById: userId,
          expiresAt: at(30),
        },
      });
      await prisma.workspaceOperation.create({
        data: {
          workspaceId,
          actorId: userId,
          idempotencyKey: id,
          requestHash: 'x'.repeat(64),
          createdAt: at(30),
        },
      });
      await prisma.reminderEmailDelivery.create({
        data: {
          id,
          workspaceId,
          userId,
          targetKind: 'RECORD',
          targetId: id,
          due: at(90),
          offset: 0,
          createdAt: at(90),
        },
      });
      await prisma.errorLog.create({
        data: {
          id,
          number: '123-456-789',
          at: at(90),
          status: 500,
          code: '',
          method: 'GET',
          route: '/',
          kind: 'Error',
          places: [],
        },
      });
      return id;
    };
    const left = async (id: string) => {
      const where = { where: { id } };
      const counts = await Promise.all([
        prisma.session.count(where),
        prisma.accessLobbySession.count({ where: { sessionId: id } }),
        prisma.verification.count(where),
        prisma.workspaceInvitation.count(where),
        prisma.workspaceOperation.count({ where: { idempotencyKey: id } }),
        prisma.reminderEmailDelivery.count(where),
        prisma.errorLog.count(where),
      ]);
      return counts.join('');
    };
    const past = await made(true);
    const before = await made(false);
    // What people wrote or may look up stays, however old it is.
    const activity = await prisma.workspaceActivity.create({
      data: {
        workspaceId,
        actorId: userId,
        action: 'workspace.created',
        createdAt: ago(4000),
      },
    });
    const tool = await prisma.workspaceTool.create({
      data: {
        workspaceId,
        name: 'Old tool in Trash',
        category: 'Other',
        access: 'FREE',
        status: 'ACTIVE',
        createdById: userId,
        idempotencyKey: randomUUID(),
        requestHash: 'x'.repeat(64),
        createdAt: ago(4000),
        archivedAt: ago(4000),
      },
    });
    expect([await left(past), await left(before)]).toEqual([
      '1111111',
      '1111111',
    ]);

    ({ child } = await startApi({
      NODE_ENV: 'test',
      CLEAN_UP_EVERY_MS: '300',
    }));
    await vi.waitFor(async () => expect(await left(past)).toBe('0000000'), {
      timeout: 10_000,
      interval: 200,
    });
    expect(await left(before)).toBe('1111111');
    const where = (id: string) => ({ where: { id } });
    expect(await prisma.workspaceActivity.count(where(activity.id))).toBe(1);
    expect(await prisma.workspaceTool.count(where(tool.id))).toBe(1);
    expect(await prisma.user.count(where(userId))).toBe(1);
  }, 60_000);
});
