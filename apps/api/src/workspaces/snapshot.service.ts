import { Injectable } from '@nestjs/common';

import { PrismaService } from '../prisma/index.js';
import {
  Prisma,
  WorkspaceKind,
  WorkspaceRole,
} from '../generated/prisma/client.js';

import { type Member, seen } from './access.js';
import { collectionBody, owns } from './collections.service.js';
import { MembersService } from './members.service.js';
import { OrganizeService } from './organize.service.js';
import { unavailable } from './paging.js';
import { paymentBody } from './payments.service.js';
import { recordPaymentBody } from './record-payments.service.js';
import { recordBody, templateBody } from './records.service.js';
import { subscriptionBody } from './subscriptions.service.js';
import { toolBody } from './workspaces.service.js';

const newest = [{ updatedAt: 'desc' as const }, { id: 'desc' as const }];
const oldest = [{ createdAt: 'asc' as const }, { id: 'asc' as const }];

function groupBy<T>(rows: T[], key: (row: T) => string) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const group = groups.get(key(row));
    if (group) group.push(row);
    else groups.set(key(row), [row]);
  }
  return groups;
}

// Reads a whole workspace as one member sees it. The rules are those of the
// single lists: seen() for items and their payments, the collection rules
// for collections, and supervisors only for invitations and activity.
@Injectable()
export class SnapshotService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly members: MembersService,
    private readonly organize: OrganizeService,
  ) {}

  async read(workspaceId: string, userId: string) {
    // One point in time, so a record never names a template version, or a
    // payment an item, that is missing from the same answer.
    const { kind, role, ...items } = await this.prisma.$transaction(
      (tx) => this.items(tx, workspaceId, userId),
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
        timeout: 20_000,
      },
    );
    if (kind === WorkspaceKind.PERSONAL) return items;
    const supervisor = role === WorkspaceRole.SUPERVISOR;
    const [members, invitations, activity] = await Promise.all([
      this.members.members(workspaceId, userId),
      supervisor ? this.members.invitations(workspaceId, userId) : undefined,
      supervisor
        ? this.organize.activity(workspaceId, userId, { limit: 50 })
        : undefined,
    ]);
    return {
      ...items,
      members: members.entries,
      ...(invitations ? { invitations: invitations.entries } : {}),
      ...(activity ? { activity: activity.entries } : {}),
    };
  }

  private async items(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    userId: string,
  ) {
    const found = await tx.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
      select: {
        role: true,
        branch: true,
        workspace: { select: { kind: true } },
      },
    });
    if (!found) throw unavailable();
    const member: Member = { userId, role: found.role, branch: found.branch };
    const supervisor = member.role === WorkspaceRole.SUPERVISOR;
    const mine = { workspaceId, ...seen(member) };

    // A transaction holds one connection, so these run one after another.
    const tools = await tx.workspaceTool.findMany({
      where: mine,
      orderBy: newest,
    });
    const subscriptions = await tx.workspaceSubscription.findMany({
      where: mine,
      orderBy: newest,
    });
    const payments = await tx.subscriptionPayment.findMany({
      where: { subscription: mine },
      include: { renewal: { select: { id: true } } },
      orderBy: oldest,
    });
    const records = await tx.workspaceRecord.findMany({
      where: mine,
      include: {
        handovers: { orderBy: oldest },
        reviews: { orderBy: oldest },
      },
      orderBy: newest,
    });
    const recordPayments = await tx.workspaceRecordPayment.findMany({
      where: { record: mine },
      orderBy: oldest,
    });
    const favorites = await tx.workspaceFavorite.findMany({
      where: { workspaceId, userId },
      select: { targetId: true },
      orderBy: { targetId: 'asc' },
    });
    const collections = await tx.workspaceCollection.findMany({
      where: { workspaceId, ...(supervisor ? {} : { listed: true }) },
      include: { items: { orderBy: { createdAt: 'asc' } } },
      orderBy: oldest,
      take: 500,
    });
    const supervisors = await tx.workspaceMember.findMany({
      where: { workspaceId, role: WorkspaceRole.SUPERVISOR },
      select: { userId: true },
    });

    // The listed templates at their latest version, and the older or
    // record-only versions that the records above were saved with.
    const pinned = new Set(
      records.map((row) => `${row.templateId}@${row.templateVersion}`),
    );
    const templates = await tx.workspaceTemplate.findMany({
      where: {
        workspaceId,
        OR: [
          { recordOnly: false },
          { id: { in: [...new Set(records.map((row) => row.templateId))] } },
        ],
      },
      include: { versions: { orderBy: { version: 'asc' } } },
      orderBy: newest,
    });

    const visible = new Set(
      [...tools, ...subscriptions, ...records].map((row) => row.id),
    );
    // A link may lead to an item this member can't see, but one to a deleted
    // item leads nowhere: it is left out, so that saving the record works.
    const elsewhere = records
      .map((row) => row.relatedId)
      .filter((id): id is string => !!id && !visible.has(id));
    const linked = {
      where: { workspaceId, id: { in: elsewhere } },
      select: { id: true },
    };
    const existing = new Set(
      elsewhere.length
        ? [
            ...(await tx.workspaceTool.findMany(linked)),
            ...(await tx.workspaceSubscription.findMany(linked)),
            ...(await tx.workspaceRecord.findMany(linked)),
          ].map((row) => row.id)
        : [],
    );
    const linkOf = (id: string | null) =>
      id && (visible.has(id) || existing.has(id)) ? id : null;
    const owners = new Set(supervisors.map((row) => row.userId));
    const ledgers = groupBy(recordPayments, (row) => row.recordId);
    return {
      kind: found.workspace.kind,
      role: member.role,
      tools: tools.map(toolBody),
      subscriptions: subscriptions.map(subscriptionBody),
      payments: payments.map(paymentBody),
      records: records.map((row) =>
        recordBody({
          ...row,
          relatedId: linkOf(row.relatedId),
          payments: ledgers.get(row.id) ?? [],
        }),
      ),
      recordPayments: recordPayments.map(recordPaymentBody),
      favorites: favorites
        .map((row) => row.targetId)
        .filter((id) => visible.has(id)),
      templates: templates.flatMap((row) =>
        row.recordOnly
          ? []
          : row.versions
              .filter((version) => version.version === row.version)
              .map((version) => templateBody(row, version)),
      ),
      templateVersions: templates.flatMap((row) =>
        row.versions
          .filter(
            (version) =>
              pinned.has(`${row.id}@${version.version}`) &&
              (row.recordOnly || version.version !== row.version),
          )
          .map((version) => templateBody(row, version)),
      ),
      collections: collections.map((row) =>
        collectionBody(row, owns(member, row, owners), visible),
      ),
    };
  }
}
