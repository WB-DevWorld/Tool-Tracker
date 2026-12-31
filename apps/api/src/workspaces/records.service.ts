import { Injectable } from '@nestjs/common';

import { PrismaService } from '../prisma/index.js';
import {
  Prisma,
  RecordStatus,
  ReviewState,
  TargetKind,
  WorkspaceRole,
} from '../generated/prisma/client.js';

import {
  dropAttachments,
  kindFromDb,
  kindToDb,
  recordActivity,
} from './activity.js';
import {
  billOf,
  checkExpenseEdit,
  ledgerRenewal,
  recordLedger,
  scheduleOf,
} from './expenses.js';
import { type Member, canSee, checkBranch, seen } from './access.js';
import { checkFollowUps } from './followups.js';
import { ledgerSelect } from './payments.service.js';
import {
  type Definition,
  type Values,
  checkValues,
  parseDefinition,
  parseFeatured,
} from './definitions.js';
import {
  PAGE_DEFAULT,
  type RecordInput,
  type RecordListQuery,
  type ReviewInput,
  type ReviewStateName,
  type TemplateCreateInput,
  type TemplateInput,
  type TemplateListQuery,
  type PageQuery,
} from './dto.js';
import { Problem } from './problem.js';
import {
  dateKey,
  decodeCursor,
  digest,
  encodeCursor,
  unavailable,
} from './paging.js';
import { WorkspacesService } from './workspaces.service.js';

type TemplateRow = Prisma.WorkspaceTemplateGetPayload<object>;
type VersionRow = Prisma.WorkspaceTemplateVersionGetPayload<object>;
type RecordRow = Prisma.WorkspaceRecordGetPayload<{
  include: {
    handovers: true;
    reviews: true;
    payments: { select: typeof ledgerSelect };
  };
}>;

export const reviewToDb: Record<ReviewStateName, ReviewState> = {
  Open: ReviewState.OPEN,
  Submitted: ReviewState.SUBMITTED,
  Returned: ReviewState.RETURNED,
  Approved: ReviewState.APPROVED,
};
export const reviewFromDb: Record<ReviewState, ReviewStateName> = {
  OPEN: 'Open',
  SUBMITTED: 'Submitted',
  RETURNED: 'Returned',
  APPROVED: 'Approved',
};

export function templateBody(template: TemplateRow, version: VersionRow) {
  return {
    id: template.id,
    ...(template.key ? { key: template.key } : {}),
    revision: template.revision,
    updatedAt: template.updatedAt.toISOString(),
    archivedAt: template.archivedAt?.toISOString() ?? null,
    version: version.version,
    name: version.name,
    fields: version.fields as Definition,
    ...(version.featured ? { featured: version.featured as string[] } : {}),
    ...(version.recordOnly ? { recordOnly: true } : {}),
  };
}

export function recordBody(record: RecordRow) {
  return {
    id: record.id,
    revision: record.revision,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    archivedAt: record.archivedAt?.toISOString() ?? null,
    name: record.name,
    description: record.description,
    category: record.category,
    ...(record.department ? { department: record.department } : {}),
    ...(record.departments.length ? { departments: record.departments } : {}),
    templateId: record.templateId,
    templateVersion: record.templateVersion,
    values: record.values,
    status: record.status === RecordStatus.COMPLETE ? 'Complete' : 'Draft',
    followUp: record.followUp ?? null,
    progress: record.progress ?? null,
    occurrences: record.occurrences,
    related:
      record.relatedKind && record.relatedId
        ? { kind: kindFromDb[record.relatedKind], id: record.relatedId }
        : null,
    assigneeId: record.assigneeId,
    branch: record.branch,
    handovers: record.handovers.map((handover) => ({
      fromUserId: handover.fromUserId,
      toUserId: handover.toUserId,
      byUserId: handover.byUserId,
      reason: handover.reason,
      at: handover.createdAt.toISOString(),
    })),
    // Where an expense record's payment history stands, when it has one.
    ledger: record.payments.length
      ? {
          entries: record.payments.length,
          renewal: ledgerRenewal(record.payments)?.toISOString().slice(0, 10),
        }
      : null,
    review: reviewFromDb[record.review],
    reviews: record.reviews.map((review) => ({
      state: reviewFromDb[review.state],
      note: review.note,
      byUserId: review.byUserId,
      revision: review.revision,
      at: review.createdAt.toISOString(),
    })),
  };
}

const withHandovers = {
  payments: { select: ledgerSelect },
  handovers: {
    orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }],
  },
  reviews: {
    orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }],
  },
};

function reused(): never {
  throw new Problem(
    409,
    'IDEMPOTENCY_KEY_REUSED',
    'This Idempotency-Key was already used for a different request.',
  );
}
const duplicate = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002';

// The saved form of a record, as kept in its revision history.
export function snapshot(
  record: Prisma.WorkspaceRecordGetPayload<object>,
  assigneeId: string | null,
): Prisma.InputJsonValue {
  return {
    name: record.name,
    description: record.description,
    category: record.category,
    ...(record.department ? { department: record.department } : {}),
    templateId: record.templateId,
    templateVersion: record.templateVersion,
    values: record.values as Prisma.InputJsonValue,
    status: record.status === RecordStatus.COMPLETE ? 'Complete' : 'Draft',
    ...(record.departments.length ? { departments: record.departments } : {}),
    followUp: (record.followUp ?? null) as Prisma.InputJsonValue,
    progress: (record.progress ?? null) as Prisma.InputJsonValue,
    occurrences: record.occurrences as Prisma.InputJsonValue,
    related:
      record.relatedKind && record.relatedId
        ? { kind: kindFromDb[record.relatedKind], id: record.relatedId }
        : null,
    assigneeId,
  };
}

type Checked = {
  values: unknown;
  followUp: unknown;
  progress: unknown;
  occurrences: unknown;
};

const departmentList = (input: RecordInput) =>
  input.departments?.length
    ? [...new Set(input.departments)]
    : input.department
      ? [input.department]
      : [];

// The request as stored: `checked` holds what validation returned, or the
// raw input when only a fingerprint for idempotency is needed.
function inputSnapshot(
  input: RecordInput,
  checked: Checked,
  assigneeId: string | null,
): Prisma.InputJsonValue {
  const departments = departmentList(input);
  return {
    name: input.name,
    description: input.description ?? '',
    category: input.category,
    ...(departments.length ? { department: departments[0] } : {}),
    templateId: input.templateId,
    templateVersion: input.templateVersion,
    values: checked.values as Prisma.InputJsonValue,
    status: input.status,
    ...(departments.length > 1 ? { departments } : {}),
    followUp: (checked.followUp ?? null) as Prisma.InputJsonValue,
    progress: (checked.progress ?? null) as Prisma.InputJsonValue,
    occurrences: (checked.occurrences ?? []) as Prisma.InputJsonValue,
    related: input.related
      ? { kind: input.related.kind, id: input.related.id.toLowerCase() }
      : null,
    assigneeId,
  };
}

// The part of a record an approval signs: everything except follow-up
// progress, completed rounds and who holds it.
function signed(saved: Prisma.InputJsonValue) {
  const {
    progress: _progress,
    occurrences: _occurrences,
    assigneeId: _assignee,
    ...rest
  } = saved as Record<string, unknown>;
  return rest;
}

const rawInput = (input: RecordInput): Checked => ({
  values: input.values,
  followUp: input.followUp,
  progress: input.progress,
  occurrences: input.occurrences,
});

// Moves a member's open records off them, to `handTo` if that member can act
// or to the unassigned supervisor queue, and records why. Runs inside the
// caller's transaction so access and assignments change together.
export async function releaseAssignments(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  memberId: string,
  byUserId: string,
  reason: string,
  handTo?: string,
) {
  // Work goes to handTo only where they can act on it: anything for a
  // supervisor, otherwise unbranched work and work in their own branch. The
  // rest goes back to unassigned.
  const heir = handTo
    ? await tx.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId, userId: handTo } },
        select: { role: true, branch: true },
      })
    : null;
  const reach =
    !heir || heir.role === WorkspaceRole.SUPERVISOR
      ? {}
      : {
          OR: [
            { branch: null },
            ...(heir.branch ? [{ branch: heir.branch }] : []),
          ],
        };
  const to = (branch: string | null) =>
    heir &&
    (heir.role === WorkspaceRole.SUPERVISOR ||
      !branch ||
      branch === heir.branch)
      ? (handTo ?? null)
      : null;
  const held = { workspaceId, assigneeId: memberId };
  const bump = { revision: { increment: 1 } };
  if (heir) {
    await tx.workspaceTool.updateMany({
      where: { ...held, ...reach },
      data: { assigneeId: handTo, ...bump },
    });
    await tx.workspaceSubscription.updateMany({
      where: { ...held, ...reach },
      data: { assigneeId: handTo, ...bump },
    });
  }
  await tx.workspaceTool.updateMany({
    where: held,
    data: { assigneeId: null, ...bump },
  });
  await tx.workspaceSubscription.updateMany({
    where: held,
    data: { assigneeId: null, ...bump },
  });
  // Records in Trash too: a restored one must not come back to a former member.
  const open = await tx.workspaceRecord.findMany({
    where: held,
  });
  if (!open.length) return 0;
  const ids = open.map(({ id }) => id);
  const moves = new Map(open.map((record) => [record.id, to(record.branch)]));
  // Each handover is a new revision, so stale edits are refused and the
  // revision history stays continuous.
  for (const record of open) {
    const assigneeId = moves.get(record.id) ?? null;
    await tx.workspaceRecord.update({
      where: { id: record.id },
      data: { assigneeId, revision: { increment: 1 } },
    });
    await tx.workspaceRecordRevision.create({
      data: {
        recordId: record.id,
        revision: record.revision + 1,
        actorId: byUserId,
        snapshot: snapshot(record, assigneeId),
      },
    });
  }
  await tx.workspaceRecordHandover.createMany({
    data: ids.map((recordId) => ({
      recordId,
      fromUserId: memberId,
      toUserId: moves.get(recordId) ?? null,
      byUserId,
      reason,
    })),
  });
  for (const id of ids)
    await recordActivity(tx, workspaceId, byUserId, 'record.handed-over', {
      kind: 'record',
      id,
    });
  return ids.length;
}

// A member who can take over work: anyone in the workspace except a viewer.
export async function assignable(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  userId: string,
) {
  const member = await tx.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
    select: { role: true },
  });
  return !!member && member.role !== WorkspaceRole.VIEWER;
}

@Injectable()
export class RecordsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workspaces: WorkspacesService,
  ) {}

  private async designer(workspaceId: string, userId: string) {
    if (
      (await this.workspaces.role(workspaceId, userId)) !==
      WorkspaceRole.SUPERVISOR
    )
      throw new Problem(403);
  }

  // ---- Templates ----

  async listTemplates(
    workspaceId: string,
    userId: string,
    query: TemplateListQuery,
  ) {
    await this.workspaces.role(workspaceId, userId);
    const limit = query.limit ?? PAGE_DEFAULT;
    const scope = digest([
      'templates',
      userId,
      workspaceId,
      query.q,
      !!query.archived,
    ]).slice(0, 24);
    const filters: Prisma.WorkspaceTemplateWhereInput[] = [
      {
        workspaceId,
        recordOnly: false,
        archivedAt: query.archived ? { not: null } : null,
      },
    ];
    if (query.q)
      filters.push({ name: { contains: query.q, mode: 'insensitive' } });
    if (query.cursor) {
      const [key, id] = decodeCursor(query.cursor, scope);
      filters.push({
        OR: [
          { updatedAt: { lt: dateKey(key) } },
          { updatedAt: dateKey(key), id: { lt: id } },
        ],
      });
    }
    const rows = await this.prisma.workspaceTemplate.findMany({
      where: { AND: filters },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    const versions = await this.prisma.workspaceTemplateVersion.findMany({
      where: {
        OR: page.map((row) => ({ templateId: row.id, version: row.version })),
      },
    });
    const byId = new Map(versions.map((row) => [row.templateId, row]));
    const last = page.at(-1);
    return {
      entries: page.flatMap((row) => {
        const version = byId.get(row.id);
        return version ? [templateBody(row, version)] : [];
      }),
      ...(rows.length > limit && last
        ? {
            nextCursor: encodeCursor(scope, [
              last.updatedAt.toISOString(),
              last.id,
            ]),
          }
        : {}),
    };
  }

  async getTemplate(
    workspaceId: string,
    userId: string,
    templateId: string,
    version?: number,
  ) {
    await this.workspaces.role(workspaceId, userId);
    const template = await this.prisma.workspaceTemplate.findFirst({
      where: { id: templateId, workspaceId },
    });
    if (!template) throw unavailable();
    const row = await this.prisma.workspaceTemplateVersion.findUnique({
      where: {
        templateId_version: {
          templateId,
          version: version ?? template.version,
        },
      },
    });
    if (!row) throw unavailable();
    return { template, version: row };
  }

  async createTemplate(
    workspaceId: string,
    userId: string,
    idempotencyKey: string,
    input: TemplateCreateInput,
  ) {
    if (input.recordOnly) await this.canEdit(workspaceId, userId, null);
    else await this.designer(workspaceId, userId);
    const fields = parseDefinition(input.fields);
    const featured = parseFeatured(fields, input.featured);
    const requestHash = digest({
      name: input.name,
      fields,
      featured,
      key: input.key ?? null,
      recordOnly: !!input.recordOnly,
    });
    const replay = async () => {
      const earlier = await this.prisma.workspaceTemplate.findUnique({
        where: {
          workspaceId_createdById_idempotencyKey: {
            workspaceId,
            createdById: userId,
            idempotencyKey,
          },
        },
      });
      if (!earlier) return undefined;
      if (earlier.requestHash !== requestHash) reused();
      return this.getTemplate(workspaceId, userId, earlier.id, 1);
    };
    const earlier = await replay();
    if (earlier) return earlier;
    try {
      return await this.prisma.$transaction(async (tx) => {
        const template = await tx.workspaceTemplate.create({
          data: {
            workspaceId,
            name: input.name,
            key: input.key ?? null,
            recordOnly: !!input.recordOnly,
            createdById: userId,
            idempotencyKey,
            requestHash,
            versions: {
              create: {
                version: 1,
                name: input.name,
                fields: fields as Prisma.InputJsonValue,
                featured: featured ?? Prisma.DbNull,
                recordOnly: !!input.recordOnly,
                createdById: userId,
                idempotencyKey,
                requestHash,
              },
            },
          },
          include: { versions: true },
        });
        await recordActivity(tx, workspaceId, userId, 'template.created');
        return { template, version: template.versions[0] };
      });
    } catch (error) {
      if (duplicate(error)) {
        const raced = await replay();
        if (raced) return raced;
        if (input.key)
          throw new Problem(
            409,
            'TEMPLATE_KEY_TAKEN',
            'A template with this key already exists.',
          );
      }
      throw error;
    }
  }

  // Appends a version. Existing records keep the version they were saved with.
  // A record-only version is kept for its record and leaves the latest
  // version, name and card fields as they were.
  async addVersion(
    workspaceId: string,
    userId: string,
    templateId: string,
    expectedRevision: number,
    idempotencyKey: string,
    input: TemplateInput,
  ) {
    if (input.recordOnly) await this.canEdit(workspaceId, userId, null);
    else await this.designer(workspaceId, userId);
    const fields = parseDefinition(input.fields);
    const featured = parseFeatured(fields, input.featured);
    const recordOnly = !!input.recordOnly;
    const requestHash = digest({
      name: input.name,
      fields,
      featured,
      recordOnly,
    });
    const replay = async () => {
      const earlier = await this.prisma.workspaceTemplateVersion.findUnique({
        where: {
          templateId_createdById_idempotencyKey: {
            templateId,
            createdById: userId,
            idempotencyKey,
          },
        },
      });
      if (!earlier) return undefined;
      if (earlier.requestHash !== requestHash) reused();
      return this.getTemplate(workspaceId, userId, templateId, earlier.version);
    };
    const earlier = await replay();
    if (earlier) return earlier;
    try {
      return await this.prisma.$transaction(async (tx) => {
        const current = await tx.workspaceTemplate.findFirst({
          where: { id: templateId, workspaceId },
        });
        if (!current) throw unavailable();
        const { _max } = await tx.workspaceTemplateVersion.aggregate({
          where: { templateId },
          _max: { version: true },
        });
        const next = (_max.version ?? 0) + 1;
        const { count } = await tx.workspaceTemplate.updateMany({
          where: { id: templateId, revision: expectedRevision },
          data: {
            revision: { increment: 1 },
            ...(recordOnly
              ? {}
              : { name: input.name, version: next, recordOnly: false }),
          },
        });
        if (!count) throw new Problem(412);
        const template = await tx.workspaceTemplate.findUniqueOrThrow({
          where: { id: templateId },
        });
        const version = await tx.workspaceTemplateVersion.create({
          data: {
            templateId,
            version: next,
            recordOnly,
            name: input.name,
            fields: fields as Prisma.InputJsonValue,
            featured: featured ?? Prisma.DbNull,
            createdById: userId,
            idempotencyKey,
            requestHash,
          },
        });
        await recordActivity(tx, workspaceId, userId, 'template.versioned');
        return { template, version };
      });
    } catch (error) {
      if (duplicate(error)) {
        const raced = await replay();
        if (raced) return raced;
      }
      throw error;
    }
  }

  // Archived templates stay readable, so records keep their form, but no new
  // record can start from one.
  async archiveTemplate(
    workspaceId: string,
    userId: string,
    templateId: string,
    expectedRevision: number,
    archived: boolean,
  ) {
    await this.designer(workspaceId, userId);
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.workspaceTemplate.findFirst({
        where: { id: templateId, workspaceId },
      });
      if (!current) throw unavailable();
      if (current.revision !== expectedRevision) throw new Problem(412);
      if (!!current.archivedAt === archived) return;
      const { count } = await tx.workspaceTemplate.updateMany({
        where: { id: templateId, revision: expectedRevision },
        data: {
          archivedAt: archived ? new Date() : null,
          revision: { increment: 1 },
        },
      });
      if (!count) throw new Problem(412);
      await recordActivity(
        tx,
        workspaceId,
        userId,
        archived ? 'template.archived' : 'template.restored',
      );
    });
    return this.getTemplate(workspaceId, userId, templateId);
  }

  // A record leaves Trash for good. Its revisions and handovers go with it.
  async removeRecord(
    workspaceId: string,
    userId: string,
    recordId: string,
    expectedRevision: number,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.workspaceRecord.findFirst({
        where: { id: recordId, workspaceId },
      });
      const member = await this.workspaces.member(workspaceId, userId);
      if (!current || !canSee(member, current)) throw unavailable();
      await this.canEdit(workspaceId, userId, current.assigneeId);
      if (current.revision !== expectedRevision) throw new Problem(412);
      if (!current.archivedAt)
        throw new Problem(
          409,
          'NOT_ARCHIVED',
          'Move the record to Trash before deleting it.',
        );
      const { count } = await tx.workspaceRecord.deleteMany({
        where: { id: recordId, workspaceId, revision: expectedRevision },
      });
      if (!count) throw new Problem(412);
      await tx.workspaceFavorite.deleteMany({
        where: {
          workspaceId,
          targetKind: TargetKind.RECORD,
          targetId: recordId,
        },
      });
      await dropAttachments(tx, workspaceId, TargetKind.RECORD, recordId);
      await recordActivity(tx, workspaceId, userId, 'record.deleted', {
        kind: 'record',
        id: recordId,
      });
    });
  }

  // ---- Records ----

  // Supervisors edit any record. Staff edit unassigned records and their own.
  private async canEdit(
    workspaceId: string,
    userId: string,
    assigneeId: string | null,
  ) {
    const role = await this.workspaces.role(workspaceId, userId);
    if (role === WorkspaceRole.VIEWER) throw new Problem(403);
    if (role === WorkspaceRole.STAFF && assigneeId && assigneeId !== userId)
      throw new Problem(
        403,
        'ASSIGNED_ELSEWHERE',
        'This record is assigned to someone else.',
      );
    return role;
  }

  // Staff may take a record or leave it unassigned; supervisors may give it to
  // anyone who can act on it.
  private async checkAssignee(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    userId: string,
    role: WorkspaceRole,
    assigneeId: string | null,
  ) {
    if (!assigneeId) return;
    if (role === WorkspaceRole.STAFF && assigneeId !== userId)
      throw new Problem(
        403,
        'FORBIDDEN',
        'Only a supervisor can assign work to someone else.',
      );
    if (!(await assignable(tx, workspaceId, assigneeId)))
      throw new Problem(
        422,
        'VALIDATION_FAILED',
        'Some fields need attention.',
        [{ pointer: '/assigneeId', code: 'notAssignable' }],
      );
  }

  private async pinned(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    member: Member,
    input: RecordInput,
    // What the record was logged against already, which may have moved to a
    // branch this member can't see.
    linkedId?: string | null,
  ) {
    const version = await tx.workspaceTemplateVersion.findFirst({
      where: {
        templateId: input.templateId,
        version: input.templateVersion,
        template: { workspaceId },
      },
    });
    if (!version)
      throw new Problem(
        422,
        'VALIDATION_FAILED',
        'Some fields need attention.',
        [{ pointer: '/templateVersion', code: 'unknownTemplate' }],
      );
    const definition = version.fields as Definition;
    const values = checkValues(
      definition,
      input.values,
      input.status === 'Complete',
    );
    if (input.related) {
      const { kind } = input.related;
      const id = input.related.id.toLowerCase();
      const where = {
        id,
        workspaceId,
        ...(id === linkedId ? {} : seen(member)),
      };
      const found =
        kind === 'tool'
          ? await tx.workspaceTool.findFirst({ where, select: { id: true } })
          : kind === 'subscription'
            ? await tx.workspaceSubscription.findFirst({
                where,
                select: { id: true },
              })
            : await tx.workspaceRecord.findFirst({
                where,
                select: { id: true },
              });
      if (!found)
        throw new Problem(
          422,
          'VALIDATION_FAILED',
          'Some fields need attention.',
          [{ pointer: '/related', code: 'unknownTarget' }],
        );
    }
    return { values, ...checkFollowUps(definition, input) };
  }

  private fields(input: RecordInput, checked: Checked) {
    const departments = departmentList(input);
    return {
      name: input.name,
      description: input.description ?? '',
      category: input.category,
      department: departments[0] ?? null,
      departments,
      templateId: input.templateId,
      templateVersion: input.templateVersion,
      values: checked.values as Prisma.InputJsonValue,
      followUp: (checked.followUp ?? Prisma.DbNull) as Prisma.InputJsonValue,
      progress: (checked.progress ?? Prisma.DbNull) as Prisma.InputJsonValue,
      occurrences: checked.occurrences as Prisma.InputJsonValue,
      relatedKind: input.related ? kindToDb[input.related.kind] : null,
      relatedId: input.related ? input.related.id.toLowerCase() : null,
      status:
        input.status === 'Complete'
          ? RecordStatus.COMPLETE
          : RecordStatus.DRAFT,
    };
  }

  async listRecords(
    workspaceId: string,
    userId: string,
    query: RecordListQuery,
  ) {
    const member = await this.workspaces.member(workspaceId, userId);
    const limit = query.limit ?? PAGE_DEFAULT;
    const sort = query.sort ?? 'modified';
    const filters: Prisma.WorkspaceRecordWhereInput[] = [
      { workspaceId },
      seen(member),
      { archivedAt: query.archived ? { not: null } : null },
    ];
    if (query.q)
      filters.push({
        OR: [
          { name: { contains: query.q, mode: 'insensitive' } },
          { description: { contains: query.q, mode: 'insensitive' } },
        ],
      });
    if (query.favorite !== undefined) {
      const marked = await this.prisma.workspaceFavorite.findMany({
        where: { workspaceId, userId, targetKind: TargetKind.RECORD },
        select: { targetId: true },
      });
      const ids = marked.map(({ targetId }) => targetId);
      filters.push({ id: query.favorite ? { in: ids } : { notIn: ids } });
    }
    if (query.review) filters.push({ review: reviewToDb[query.review] });
    if (query.category) filters.push({ category: query.category });
    if (query.department) filters.push({ department: query.department });
    if (query.templateId) filters.push({ templateId: query.templateId });
    if (query.status)
      filters.push({
        status:
          query.status === 'Complete'
            ? RecordStatus.COMPLETE
            : RecordStatus.DRAFT,
      });
    if (query.assignee)
      filters.push({
        assigneeId:
          query.assignee === 'me'
            ? userId
            : query.assignee === 'none'
              ? null
              : query.assignee,
      });
    const {
      q,
      category,
      department,
      templateId,
      status,
      archived,
      assignee,
      favorite,
      review,
    } = query;
    const scope = digest([
      'records',
      userId,
      workspaceId,
      {
        q,
        category,
        department,
        templateId,
        status,
        archived,
        assignee,
        favorite,
        review,
        sort,
      },
    ]).slice(0, 24);
    if (query.cursor) {
      const [key, id] = decodeCursor(query.cursor, scope);
      filters.push(
        sort === 'name'
          ? { OR: [{ name: { gt: key } }, { name: key, id: { gt: id } }] }
          : {
              OR: [
                { updatedAt: { lt: dateKey(key) } },
                { updatedAt: dateKey(key), id: { lt: id } },
              ],
            },
      );
    }
    const rows = await this.prisma.workspaceRecord.findMany({
      where: { AND: filters },
      include: withHandovers,
      orderBy:
        sort === 'name'
          ? [{ name: 'asc' }, { id: 'asc' }]
          : [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      entries: page.map(recordBody),
      ...(rows.length > limit && last
        ? {
            nextCursor: encodeCursor(scope, [
              sort === 'name' ? last.name : last.updatedAt.toISOString(),
              last.id,
            ]),
          }
        : {}),
    };
  }

  async getRecord(workspaceId: string, userId: string, recordId: string) {
    const member = await this.workspaces.member(workspaceId, userId);
    const record = await this.prisma.workspaceRecord.findFirst({
      where: { id: recordId, workspaceId, ...seen(member) },
      include: withHandovers,
    });
    if (!record) throw unavailable();
    return record;
  }

  async createRecord(
    workspaceId: string,
    userId: string,
    idempotencyKey: string,
    input: RecordInput,
  ) {
    const role = await this.canEdit(workspaceId, userId, null);
    // Staff own what they create unless they leave it for the supervisor queue.
    const assigneeId =
      input.assigneeId === undefined
        ? role === WorkspaceRole.STAFF
          ? userId
          : null
        : input.assigneeId;
    const branch = input.branch ?? null;
    const requestHash = digest([
      inputSnapshot(input, rawInput(input), assigneeId),
      branch,
    ]);
    const replay = async () => {
      const earlier = await this.prisma.workspaceRecord.findUnique({
        where: {
          workspaceId_createdById_idempotencyKey: {
            workspaceId,
            createdById: userId,
            idempotencyKey,
          },
        },
        include: withHandovers,
      });
      if (!earlier) return undefined;
      if (earlier.requestHash !== requestHash) reused();
      return earlier;
    };
    const earlier = await replay();
    if (earlier) return earlier;
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.checkAssignee(tx, workspaceId, userId, role, assigneeId);
        const member = await this.workspaces.member(workspaceId, userId);
        await checkBranch(tx, workspaceId, member, branch);
        const checked = await this.pinned(tx, workspaceId, member, input);
        const template = await tx.workspaceTemplate.findFirst({
          where: { id: input.templateId, workspaceId },
          select: { archivedAt: true },
        });
        if (template?.archivedAt)
          throw new Problem(
            409,
            'TEMPLATE_ARCHIVED',
            'This template is archived.',
          );
        const data = this.fields(input, checked);
        const record = await tx.workspaceRecord.create({
          data: {
            ...data,
            workspaceId,
            assigneeId,
            branch,
            createdById: userId,
            idempotencyKey,
            requestHash,
            revisions: {
              create: {
                revision: 1,
                actorId: userId,
                snapshot: inputSnapshot(input, checked, assigneeId),
              },
            },
          },
          include: withHandovers,
        });
        await recordActivity(tx, workspaceId, userId, 'record.created', {
          kind: 'record',
          id: record.id,
        });
        return record;
      });
    } catch (error) {
      if (duplicate(error)) {
        const raced = await replay();
        if (raced) return raced;
      }
      throw error;
    }
  }

  async updateRecord(
    workspaceId: string,
    userId: string,
    recordId: string,
    expectedRevision: number,
    input: RecordInput,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.workspaceRecord.findFirst({
        where: { id: recordId, workspaceId },
      });
      const member = await this.workspaces.member(workspaceId, userId);
      if (!current || !canSee(member, current)) throw unavailable();
      const role = await this.canEdit(workspaceId, userId, current.assigneeId);
      const branch = input.branch === undefined ? current.branch : input.branch;
      await checkBranch(tx, workspaceId, member, branch, current.branch);
      if (current.revision !== expectedRevision) throw new Problem(412);
      if (input.templateId !== current.templateId)
        throw new Problem(
          422,
          'VALIDATION_FAILED',
          'Some fields need attention.',
          [{ pointer: '/templateId', code: 'immutable' }],
        );
      const assigneeId =
        input.assigneeId === undefined ? current.assigneeId : input.assigneeId;
      if (assigneeId !== current.assigneeId)
        await this.checkAssignee(tx, workspaceId, userId, role, assigneeId);
      if (current.review === ReviewState.SUBMITTED)
        throw new Problem(
          409,
          'RECORD_SUBMITTED',
          'This record is waiting for approval. A supervisor must return it before it changes.',
        );
      const checked = await this.pinned(
        tx,
        workspaceId,
        member,
        input,
        current.relatedId,
      );
      await this.checkLedger(tx, current, input, checked);
      // An approved record keeps what was signed; only its follow-up
      // progress and completed rounds move on.
      if (
        current.review === ReviewState.APPROVED &&
        digest(signed(snapshot(current, current.assigneeId))) !==
          digest(signed(inputSnapshot(input, checked, current.assigneeId)))
      )
        throw new Problem(
          409,
          'RECORD_APPROVED',
          'This record is approved. A supervisor must reopen it before its content changes.',
        );
      const { count } = await tx.workspaceRecord.updateMany({
        where: { id: recordId, workspaceId, revision: expectedRevision },
        data: {
          ...this.fields(input, checked),
          assigneeId,
          branch,
          revision: { increment: 1 },
        },
      });
      if (!count) throw new Problem(412);
      await tx.workspaceRecordRevision.create({
        data: {
          recordId,
          revision: expectedRevision + 1,
          actorId: userId,
          snapshot: inputSnapshot(input, checked, assigneeId),
        },
      });
      if (assigneeId !== current.assigneeId)
        await tx.workspaceRecordHandover.create({
          data: {
            recordId,
            fromUserId: current.assigneeId,
            toUserId: assigneeId,
            byUserId: userId,
            reason: 'Reassigned',
          },
        });
      await recordActivity(tx, workspaceId, userId, 'record.updated', {
        kind: 'record',
        id: recordId,
      });
    });
    return this.getRecord(workspaceId, userId, recordId);
  }

  // Once an expense record has payments, an edit must keep the bill they
  // were made against readable.
  private async checkLedger(
    tx: Prisma.TransactionClient,
    current: Prisma.WorkspaceRecordGetPayload<object>,
    input: RecordInput,
    checked: Checked,
  ) {
    const entries = await recordLedger(tx, current.id);
    if (!entries.length) return;
    const workspace = await tx.workspace.findUniqueOrThrow({
      where: { id: current.workspaceId },
      select: { timeZone: true },
    });
    const { bill } = await billOf(tx, current, entries, workspace.timeZone);
    const version = await tx.workspaceTemplateVersion.findFirstOrThrow({
      where: { templateId: input.templateId, version: input.templateVersion },
      select: { fields: true },
    });
    const definition = version.fields as Definition;
    const status =
      input.status === 'Complete' ? RecordStatus.COMPLETE : RecordStatus.DRAFT;
    const next = {
      ...current,
      values: checked.values,
      followUp: checked.followUp ?? null,
      progress: checked.progress ?? null,
      status,
    } as Prisma.WorkspaceRecordGetPayload<object>;
    const problem = checkExpenseEdit(
      bill,
      entries,
      { definition, values: checked.values as Values, status },
      scheduleOf(next, definition, false),
      current.status,
    );
    if (problem) throw new Problem(409, 'LEDGER_RULE', problem);
  }

  // Moves a record through approval. Staff submit what they may edit;
  // supervisors approve, return (with a note) or reopen an approved record.
  async reviewRecord(
    workspaceId: string,
    userId: string,
    recordId: string,
    expectedRevision: number,
    input: ReviewInput,
  ) {
    const note = input.note?.trim() ?? '';
    await this.prisma.$transaction(async (tx) => {
      const member = await this.workspaces.member(workspaceId, userId);
      const role = member.role;
      const current = await tx.workspaceRecord.findFirst({
        where: { id: recordId, workspaceId },
      });
      if (!current || !canSee(member, current)) throw unavailable();
      if (role === WorkspaceRole.VIEWER) throw new Problem(403);
      const changed = () =>
        new Problem(
          409,
          'REVIEW_CHANGED',
          'This review has already changed. Reload to see the latest.',
        );
      if (input.action === 'Submit') {
        if (
          role === WorkspaceRole.STAFF &&
          current.assigneeId &&
          current.assigneeId !== userId
        )
          throw new Problem(
            403,
            'ASSIGNED_ELSEWHERE',
            'This record is assigned to someone else.',
          );
        if (current.status !== RecordStatus.COMPLETE)
          throw new Problem(
            409,
            'RECORD_INCOMPLETE',
            'Complete this record before submitting it.',
          );
        if (
          current.review === ReviewState.SUBMITTED ||
          current.review === ReviewState.APPROVED
        )
          throw changed();
      } else if (input.action === 'Withdraw') {
        // Whoever sent it in may take it back until a supervisor answers.
        if (current.review !== ReviewState.SUBMITTED) throw changed();
        const sent = await tx.workspaceRecordReview.findFirst({
          where: { recordId, state: ReviewState.SUBMITTED },
          orderBy: { revision: 'desc' },
          select: { byUserId: true },
        });
        if (sent?.byUserId !== userId)
          throw new Problem(
            403,
            'SUBMITTED_BY_ANOTHER',
            'Only the person who submitted this record can take it back.',
          );
      } else {
        if (role !== WorkspaceRole.SUPERVISOR) throw new Problem(403);
        const from =
          input.action === 'Reopen'
            ? ReviewState.APPROVED
            : ReviewState.SUBMITTED;
        if (current.review !== from) throw changed();
        if (input.action !== 'Approve' && !note)
          throw new Problem(
            422,
            'VALIDATION_FAILED',
            'Describe the changes needed.',
            [{ pointer: '/note', code: 'required' }],
          );
      }
      if (current.revision !== expectedRevision) throw new Problem(412);
      const state = {
        Submit: ReviewState.SUBMITTED,
        Approve: ReviewState.APPROVED,
        Return: ReviewState.RETURNED,
        Reopen: ReviewState.RETURNED,
        Withdraw: ReviewState.OPEN,
      }[input.action];
      // Staff who submit an unassigned record take it, as in the tracker.
      const takes =
        input.action === 'Submit' &&
        role === WorkspaceRole.STAFF &&
        !current.assigneeId;
      const assigneeId = takes ? userId : current.assigneeId;
      const { count } = await tx.workspaceRecord.updateMany({
        where: { id: recordId, workspaceId, revision: expectedRevision },
        data: { review: state, assigneeId, revision: { increment: 1 } },
      });
      if (!count) throw new Problem(412);
      const revision = expectedRevision + 1;
      await tx.workspaceRecordRevision.create({
        data: {
          recordId,
          revision,
          actorId: userId,
          snapshot: snapshot(current, assigneeId),
        },
      });
      await tx.workspaceRecordReview.create({
        data: { recordId, state, note, byUserId: userId, revision },
      });
      if (takes)
        await tx.workspaceRecordHandover.create({
          data: {
            recordId,
            fromUserId: null,
            toUserId: userId,
            byUserId: userId,
            reason: 'Submitted',
          },
        });
      const verb = {
        Submit: 'submitted',
        Approve: 'approved',
        Return: 'returned',
        Reopen: 'reopened',
        Withdraw: 'withdrawn',
      }[input.action];
      await recordActivity(tx, workspaceId, userId, `record.${verb}`, {
        kind: 'record',
        id: recordId,
      });
    });
    return this.getRecord(workspaceId, userId, recordId);
  }

  async revisions(
    workspaceId: string,
    userId: string,
    recordId: string,
    query: PageQuery,
  ) {
    await this.getRecord(workspaceId, userId, recordId);
    const limit = query.limit ?? PAGE_DEFAULT;
    const scope = digest(['record-revisions', userId, recordId]).slice(0, 24);
    const before = query.cursor
      ? Number(decodeCursor(query.cursor, scope)[0])
      : undefined;
    const rows = await this.prisma.workspaceRecordRevision.findMany({
      where: {
        recordId,
        ...(before !== undefined && Number.isInteger(before)
          ? { revision: { lt: before } }
          : {}),
      },
      orderBy: { revision: 'desc' },
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      entries: page.map((row) => ({
        revision: row.revision,
        createdAt: row.createdAt.toISOString(),
        actorId: row.actorId,
        snapshot: row.snapshot,
      })),
      ...(rows.length > limit && last
        ? { nextCursor: encodeCursor(scope, [String(last.revision), recordId]) }
        : {}),
    };
  }
}
