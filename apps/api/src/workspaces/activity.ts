import { Prisma, TargetKind } from '../generated/prisma/client.js';

export type Kind = 'tool' | 'subscription' | 'record';
export const kindToDb: Record<Kind, TargetKind> = {
  tool: TargetKind.TOOL,
  subscription: TargetKind.SUBSCRIPTION,
  record: TargetKind.RECORD,
};
export const kindFromDb: Record<TargetKind, Kind> = {
  TOOL: 'tool',
  SUBSCRIPTION: 'subscription',
  RECORD: 'record',
};

// Writes one audit event inside the caller's transaction, so the event and
// the change commit or roll back together.
export function recordActivity(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  actorId: string,
  action: string,
  target?: { kind: Kind; id: string },
) {
  return tx.workspaceActivity.create({
    data: {
      workspaceId,
      actorId,
      action,
      targetKind: target ? kindToDb[target.kind] : null,
      targetId: target?.id ?? null,
    },
  });
}
