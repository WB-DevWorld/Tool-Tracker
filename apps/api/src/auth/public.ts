import type { PrismaClient } from '../generated/prisma/client.js';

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
