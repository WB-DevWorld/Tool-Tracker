import { Prisma, WorkspaceRole } from '../generated/prisma/client.js';

import { Problem } from './problem.js';

// What one member may see and change in a workspace. Mirrors visibleToMember
// and canEdit in apps/tracker/lib/team.ts: supervisors see every entry;
// staff and viewers see entries in no branch and in their own branch; staff
// change entries that are unassigned or assigned to them.
export type Member = {
  userId: string;
  role: WorkspaceRole;
  branch: string | null;
};

// A where-clause fragment for entries (tools, subscriptions, records) the
// member can see.
export function seen(member: Member) {
  if (member.role === WorkspaceRole.SUPERVISOR) return {};
  return {
    OR: [
      { branch: null },
      ...(member.branch ? [{ branch: member.branch }] : []),
    ],
  };
}

export function canSee(member: Member, entry: { branch: string | null }) {
  return (
    member.role === WorkspaceRole.SUPERVISOR ||
    !entry.branch ||
    entry.branch === member.branch
  );
}

// Staff change unassigned entries and their own; viewers change nothing.
export function checkChange(
  member: Member,
  entry: { assigneeId: string | null },
) {
  if (member.role === WorkspaceRole.VIEWER) throw new Problem(403);
  if (
    member.role === WorkspaceRole.STAFF &&
    entry.assigneeId &&
    entry.assigneeId !== member.userId
  )
    throw new Problem(
      403,
      'ASSIGNED_ELSEWHERE',
      'This item is assigned to someone else.',
    );
}

const invalid = (pointer: string, code: string) =>
  new Problem(422, 'VALIDATION_FAILED', 'Some fields need attention.', [
    { pointer, code },
  ]);

// The branch an entry is saved in: one of the workspace's branches, and for
// staff only their own (or none).
export async function checkBranch(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  member: Member,
  branch: string | null,
  current: string | null = null,
) {
  if (branch === null || branch === current) return;
  const workspace = await tx.workspace.findUniqueOrThrow({
    where: { id: workspaceId },
    select: { branches: true },
  });
  if (!workspace.branches.includes(branch))
    throw invalid('/branch', 'unknownBranch');
  if (member.role !== WorkspaceRole.SUPERVISOR && branch !== member.branch)
    throw new Problem(
      403,
      'FORBIDDEN',
      'Only a supervisor can place work in another branch.',
    );
}

// Who an entry is given to: staff may take it or leave it unassigned;
// supervisors may give it to any member who can act on it.
export async function checkAssignee(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  member: Member,
  assigneeId: string | null,
  current: string | null = null,
) {
  if (!assigneeId || assigneeId === current) return;
  if (member.role !== WorkspaceRole.SUPERVISOR && assigneeId !== member.userId)
    throw new Problem(
      403,
      'FORBIDDEN',
      'Only a supervisor can assign work to someone else.',
    );
  const found = await tx.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: assigneeId } },
    select: { role: true },
  });
  if (!found || found.role === WorkspaceRole.VIEWER)
    throw invalid('/assigneeId', 'notAssignable');
}
