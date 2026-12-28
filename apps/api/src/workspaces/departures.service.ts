import { Injectable } from '@nestjs/common';

import { PrismaService } from '../prisma/index.js';
import {
  Prisma,
  WorkspaceKind,
  WorkspaceRole,
} from '../generated/prisma/client.js';

import { leave } from './members.service.js';

export const FORMER = 'Former user';

// What happens to workspaces when a person's account is deleted. What only
// they could see goes with them: their personal workspace, and a team nobody
// else is in. Work in a shared team is the team's and stays, without their
// name; what they had open goes back to its supervisors.
@Injectable()
export class DeparturesService {
  constructor(private readonly prisma: PrismaService) {}

  // Teams with other members in which this person is the only supervisor.
  // Nobody could run them afterwards, so they must hand them over first.
  handOvers(userId: string, db: Prisma.TransactionClient = this.prisma) {
    const others = { userId: { not: userId } };
    return db.workspace.findMany({
      where: {
        kind: WorkspaceKind.ORGANIZATION,
        AND: [
          { members: { some: { userId, role: WorkspaceRole.SUPERVISOR } } },
          { members: { some: others } },
          { members: { none: { ...others, role: WorkspaceRole.SUPERVISOR } } },
        ],
      },
      select: { id: true, name: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
  }

  // Takes the person out of every workspace, and returns those now empty.
  // Undefined, with nothing changed, when a team must be handed over first.
  async leaveAll(
    tx: Prisma.TransactionClient,
    userId: string,
    email?: string,
  ): Promise<string[] | undefined> {
    // Nobody's role changes, and nobody leaves, while this decides.
    const rows = await tx.$queryRaw<{ workspaceId: string; userId: string }[]>`
      SELECT "workspaceId", "userId" FROM workspace_members
      WHERE "workspaceId" IN (
        SELECT "workspaceId" FROM workspace_members WHERE "userId" = ${userId}
      )
      ORDER BY "workspaceId", "userId"
      FOR UPDATE
    `;
    if ((await this.handOvers(userId, tx)).length) return undefined;
    const shared = new Set(
      rows.filter((r) => r.userId !== userId).map((r) => r.workspaceId),
    );
    const empty: string[] = [];
    for (const { workspaceId } of rows.filter((r) => r.userId === userId)) {
      if (shared.has(workspaceId)) {
        await leave(tx, workspaceId, userId, userId);
        continue;
      }
      // Holds back anyone joining with an invitation at this moment.
      await tx.$queryRaw`
        SELECT id FROM workspaces WHERE id = ${workspaceId}::uuid FOR UPDATE
      `;
      const members = await tx.workspaceMember.count({
        where: { workspaceId },
      });
      if (members !== 1) throw new Error('Someone joined; try again later');
      await tx.workspaceInvitation.deleteMany({ where: { workspaceId } });
      await tx.workspaceMember.deleteMany({ where: { workspaceId } });
      // attachments.service.ts then clears the files out of DonLoft.
      await tx.workspaceAttachment.updateMany({
        where: { workspaceId, removedAt: null },
        data: { removedAt: new Date() },
      });
      empty.push(workspaceId);
    }

    // What is theirs in teams they are in, or once were.
    const own = { where: { userId } };
    await tx.reminderEmailDefaults.deleteMany(own);
    await tx.reminderEmailSetting.deleteMany(own);
    await tx.reminderEmailDelivery.deleteMany(own);
    await tx.workspaceFavorite.deleteMany(own);
    // Their name, where it was written down beside their work.
    await tx.workspaceCollectionComment.updateMany({
      ...own,
      data: { authorName: FORMER },
    });
    await tx.workspaceInvitation.updateMany({
      where: {
        OR: [
          { acceptedById: userId },
          // An open one is a supervisor's business until it runs out.
          ...(email
            ? [
                {
                  email: email.toLowerCase(),
                  OR: [
                    { revokedAt: { not: null } },
                    { acceptedAt: { not: null } },
                    { expiresAt: { lte: new Date() } },
                  ],
                },
              ]
            : []),
        ],
      },
      data: { name: '', email: null },
    });
    return empty;
  }

  // Deletes workspaces nobody is in, and returns how many still wait for
  // their files to be cleared.
  async removeEmpty(ids: string[]) {
    const where = { id: { in: ids }, members: { none: {} } };
    await this.prisma.workspace.deleteMany({
      where: { ...where, attachments: { none: {} } },
    });
    return this.prisma.workspace.count({ where });
  }
}
