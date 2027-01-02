import type { Prisma, PrismaClient } from '../generated/prisma/client.js';

// Read-only profile data other modules may show next to a user ID.
export async function profiles(
  prisma: Pick<PrismaClient, 'user'>,
  ids: string[],
) {
  const users = await prisma.user.findMany({
    where: { id: { in: [...new Set(ids)] } },
    select: { id: true, name: true, email: true },
  });
  return new Map(users.map((user) => [user.id, user]));
}

const DAY = 86_400_000;

// Sign-ins and one-time codes that ended more than a day ago. The library
// removes one only when somebody comes back with it. A session's AccessLobby
// receipt goes with it.
export const expiredRows = {
  sessions: (prisma: Pick<PrismaClient, 'session'>, now: number) =>
    prisma.session.deleteMany({
      where: { expiresAt: { lt: new Date(now - DAY) } },
    }),
  codes: (prisma: Pick<PrismaClient, 'verification'>, now: number) =>
    prisma.verification.deleteMany({
      where: { expiresAt: { lt: new Date(now - DAY) } },
    }),
};

// Deletes an account with its sessions and ways to sign in. Their
// AccessLobby account is not ours and stays.
export async function removeUser(tx: Prisma.TransactionClient, id: string) {
  await tx.user.deleteMany({ where: { id } });
}
