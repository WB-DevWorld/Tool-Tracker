import type { PrismaClient } from '../generated/prisma/client.js';

const DAY = 86_400_000;

// Rows that did their work and that no page shows. What people see or wrote
// (items, Trash, history, payments) is never touched here.
export const spentRows = {
  // A join link works for seven days, so a month later it is used, revoked or
  // dead. It can hold the name and email address of someone who never came.
  invitations: (
    prisma: Pick<PrismaClient, 'workspaceInvitation'>,
    now: number,
  ) =>
    prisma.workspaceInvitation.deleteMany({
      where: { expiresAt: { lt: new Date(now - 30 * DAY) } },
    }),
  // Receipts that make a request sent twice count once. A browser sends again
  // within minutes.
  operations: (prisma: Pick<PrismaClient, 'workspaceOperation'>, now: number) =>
    prisma.workspaceOperation.deleteMany({
      where: { createdAt: { lt: new Date(now - 30 * DAY) } },
    }),
  // Keeps a reminder from being sent twice on one day. That day is long over.
  deliveries: (
    prisma: Pick<PrismaClient, 'reminderEmailDelivery'>,
    now: number,
  ) =>
    prisma.reminderEmailDelivery.deleteMany({
      where: { createdAt: { lt: new Date(now - 90 * DAY) } },
    }),
};
