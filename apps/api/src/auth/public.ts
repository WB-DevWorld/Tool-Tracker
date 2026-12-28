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

// Deletes an account with its sessions and ways to sign in. Their
// AccessLobby account is not ours and stays.
export async function removeUser(tx: Prisma.TransactionClient, id: string) {
  await tx.user.deleteMany({ where: { id } });
}
