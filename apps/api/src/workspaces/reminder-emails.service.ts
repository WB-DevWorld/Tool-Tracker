import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { Mailer } from '@nestjs/mail';

import { errorKind } from '../errors/index.js';
import { profiles } from '../auth/public.js';
import { PrismaService } from '../prisma/index.js';
import {
  Prisma,
  RecordStatus,
  ReminderEmailMode,
  ReviewState,
  SubscriptionStatus,
  TargetKind,
  WorkspaceKind,
} from '../generated/prisma/client.js';

import { kindFromDb } from './activity.js';
import { canSee } from './access.js';
import { type Definition, parseDefinition } from './definitions.js';
import type { ReminderDefaultsInput, ReminderSettingInput } from './dto.js';
import type { FollowUp } from './followups.js';
import { unavailable } from './paging.js';
import {
  type Days,
  type DueEvent,
  dueDates,
  emailToday,
  normalize,
  recordDue,
  subscriptionDue,
  today,
} from './reminders.js';
import { WorkspacesService } from './workspaces.service.js';

// What a person starts from before choosing: off, with a suggestion.
const SUGGESTED: Days = { before: [7, 1, 0], after: [1] };
const HOUR = 3_600_000;
const BATCH = 500;

type Reminder = {
  workspaceId: string;
  // It is in the person's own workspace, not a team's.
  personal: boolean;
  kind: TargetKind;
  id: string;
  name: string;
  due: string;
  // What happens to a subscription on that date.
  event?: DueEvent;
  // Today where the workspace is.
  on: string;
  snooze?: string;
  branch: string | null;
  responsible: string;
};

// Whether email can be sent: the SMTP settings exist.
export function mailConfigured(env = process.env) {
  return Boolean(env.SMTP_HOST && env.MAIL_FROM);
}

// Email reminders. Each person chooses, for everything they are responsible
// for (assigned to them, or that they created and nobody is assigned), whether
// to get emails and on which days; and for any one reminder they can see,
// none, their defaults, or other days. Emails go out once a day per reminder
// and person, in the workspace's time zone, and only once SMTP is set up.
@Injectable()
export class ReminderEmailsService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger('ReminderEmails');
  private timer?: NodeJS.Timeout;
  private running?: Promise<number>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly workspaces: WorkspacesService,
    private readonly mailer: Mailer,
  ) {}

  onApplicationBootstrap() {
    if (!mailConfigured()) return;
    const every = Number(process.env.REMINDER_EMAIL_EVERY_MS) || HOUR;
    const tick = () => {
      this.running ??= this.send()
        .catch((error: unknown) => {
          this.logger.error(`Reminder emails failed: ${errorKind(error)}`);
          return 0;
        })
        .finally(() => (this.running = undefined));
    };
    this.timer = setInterval(tick, every);
    this.timer.unref();
    setTimeout(tick, Math.min(every, 30_000)).unref();
  }

  async onApplicationShutdown() {
    clearInterval(this.timer);
    await this.running;
  }

  async defaults(userId: string) {
    const row = await this.prisma.reminderEmailDefaults.findUnique({
      where: { userId },
    });
    return {
      enabled: row?.enabled ?? false,
      ...(row ? { before: row.before, after: row.after } : SUGGESTED),
      // False until the email service is set up: choices are kept, and
      // emails start once it is.
      sending: mailConfigured(),
    };
  }

  async saveDefaults(userId: string, input: ReminderDefaultsInput) {
    const days = normalize(input);
    await this.prisma.reminderEmailDefaults.upsert({
      where: { userId },
      create: { userId, enabled: input.enabled, ...days },
      update: { enabled: input.enabled, ...days },
    });
    return this.defaults(userId);
  }

  // The person's own choices for reminders in a workspace.
  async settings(workspaceId: string, userId: string) {
    await this.workspaces.member(workspaceId, userId);
    const rows = await this.prisma.reminderEmailSetting.findMany({
      where: { workspaceId, userId },
      orderBy: [{ targetKind: 'asc' }, { targetId: 'asc' }],
    });
    return { entries: rows.map(settingBody) };
  }

  async saveSetting(
    workspaceId: string,
    userId: string,
    kind: TargetKind,
    targetId: string,
    input: ReminderSettingInput,
  ) {
    const member = await this.workspaces.member(workspaceId, userId);
    const where = { id: targetId, workspaceId };
    const select = { branch: true } as const;
    const target =
      kind === TargetKind.RECORD
        ? await this.prisma.workspaceRecord.findFirst({ where, select })
        : await this.prisma.workspaceSubscription.findFirst({ where, select });
    if (!target || !canSee(member, target)) throw unavailable();
    const key = {
      userId_targetKind_targetId: { userId, targetKind: kind, targetId },
    };
    if (input.mode === 'default') {
      await this.prisma.reminderEmailSetting.deleteMany({
        where: { userId, targetKind: kind, targetId },
      });
      return {
        target: { kind: kindFromDb[kind], id: targetId },
        mode: input.mode,
      };
    }
    const mode =
      input.mode === 'off' ? ReminderEmailMode.OFF : ReminderEmailMode.CUSTOM;
    const days =
      input.mode === 'off' ? { before: [], after: [] } : normalize(input);
    const row = await this.prisma.reminderEmailSetting.upsert({
      where: key,
      create: {
        userId,
        workspaceId,
        targetKind: kind,
        targetId,
        mode,
        ...days,
      },
      update: { mode, ...days },
    });
    return settingBody(row);
  }

  // Works out when each changed record is next due and keeps it on the record,
  // so finding what is due does not mean reading every record. A record is
  // changed when its revision has moved on since the last time.
  async refreshDue() {
    for (;;) {
      const stale = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM workspace_records
        WHERE "dueRevision" IS DISTINCT FROM revision
        LIMIT ${BATCH}`;
      if (!stale.length) return;
      const records = await this.prisma.workspaceRecord.findMany({
        where: { id: { in: stale.map(({ id }) => id) } },
        select: {
          id: true,
          revision: true,
          values: true,
          followUp: true,
          progress: true,
          templateId: true,
          templateVersion: true,
        },
      });
      const versions = await this.prisma.workspaceTemplateVersion.findMany({
        where: {
          OR: [
            ...new Map(
              records.map((r) => [
                `${r.templateId}:${r.templateVersion}`,
                { templateId: r.templateId, version: r.templateVersion },
              ]),
            ).values(),
          ],
        },
        select: { templateId: true, version: true, fields: true },
      });
      const definitions = new Map<string, Definition>();
      for (const v of versions) {
        try {
          definitions.set(
            `${v.templateId}:${v.version}`,
            parseDefinition(v.fields),
          );
        } catch {
          definitions.set(`${v.templateId}:${v.version}`, []);
        }
      }
      const due = records.map((r) => {
        const date = recordDue({
          ...r,
          definition:
            definitions.get(`${r.templateId}:${r.templateVersion}`) ?? [],
        })?.date;
        // The database has no year 0.
        return date && date >= '0001' ? date : null;
      });
      // Not through the model, which would mark every record as modified. An
      // edit made meanwhile has a newer revision, so its record stays stale.
      const saved = await this.prisma.$executeRaw`
        UPDATE workspace_records r
        SET "dueOn" = d.due::date, "dueRevision" = d.revision
        FROM unnest(
          ${records.map((r) => r.id)}::uuid[],
          ${records.map((r) => r.revision)}::int[],
          ${due}::text[]
        ) AS d(id, revision, due)
        WHERE r.id = d.id AND r.revision = d.revision`;
      if (!saved || stale.length < BATCH) return;
    }
  }

  // What may need an email today: complete records that aren't waiting on a
  // review, and active subscriptions, due on a day somebody chose.
  private async reminders(now: Date): Promise<Reminder[]> {
    const offsets = await this.prisma.$queryRaw<{ offset: number }[]>`
      SELECT -unnest(before) AS "offset" FROM reminder_email_defaults WHERE enabled
      UNION SELECT unnest(after) FROM reminder_email_defaults WHERE enabled
      UNION SELECT -unnest(before) FROM reminder_email_settings WHERE mode = 'CUSTOM'
      UNION SELECT unnest(after) FROM reminder_email_settings WHERE mode = 'CUSTOM'`;
    if (!offsets.length) return [];
    const dates = dueDates(
      offsets.map((o) => o.offset),
      now,
    ).map((date) => new Date(`${date}T00:00:00Z`));
    await this.refreshDue();
    const records = await this.prisma.workspaceRecord.findMany({
      where: {
        archivedAt: null,
        status: RecordStatus.COMPLETE,
        review: { notIn: [ReviewState.SUBMITTED, ReviewState.RETURNED] },
        dueOn: { in: dates },
      },
      select: {
        id: true,
        workspaceId: true,
        name: true,
        followUp: true,
        progress: true,
        dueOn: true,
        branch: true,
        assigneeId: true,
        createdById: true,
      },
    });
    const subscriptions = await this.prisma.workspaceSubscription.findMany({
      where: {
        archivedAt: null,
        status: SubscriptionStatus.ACTIVE,
        OR: [
          { renewal: { in: dates } },
          { cancelBy: { in: dates } },
          { trialEnds: { in: dates } },
        ],
      },
      select: {
        id: true,
        workspaceId: true,
        name: true,
        renewal: true,
        cancelBy: true,
        trialEnds: true,
        branch: true,
        assigneeId: true,
        createdById: true,
      },
    });
    const spaces = new Map(
      (
        await this.prisma.workspace.findMany({
          where: {
            id: {
              in: [
                ...new Set(
                  [...records, ...subscriptions].map((r) => r.workspaceId),
                ),
              ],
            },
          },
          select: { id: true, timeZone: true, kind: true },
        })
      ).map((w) => [
        w.id,
        {
          on: today(now, w.timeZone),
          personal: w.kind === WorkspaceKind.PERSONAL,
        },
      ]),
    );
    const day = (date: Date) => date.toISOString().slice(0, 10);
    const common = (row: (typeof records | typeof subscriptions)[number]) => ({
      workspaceId: row.workspaceId,
      id: row.id,
      name: row.name,
      branch: row.branch,
      responsible: row.assigneeId ?? row.createdById,
      ...(spaces.get(row.workspaceId) ?? {
        on: today(now, 'UTC'),
        personal: false,
      }),
    });
    return [
      ...records.flatMap((r) => {
        const saved = (r.progress ?? r.followUp) as FollowUp | null;
        return r.dueOn
          ? [
              {
                ...common(r),
                kind: TargetKind.RECORD,
                due: day(r.dueOn),
                snooze: saved?.snooze,
              },
            ]
          : [];
      }),
      ...subscriptions.map((s) => {
        const base = common(s);
        const next = subscriptionDue(
          {
            renewal: day(s.renewal),
            cancelBy: s.cancelBy ? day(s.cancelBy) : undefined,
            trialEnds: s.trialEnds ? day(s.trialEnds) : undefined,
          },
          base.on,
        );
        return {
          ...base,
          kind: TargetKind.SUBSCRIPTION,
          due: next.date,
          event: next.event,
        };
      }),
    ];
  }

  // Sends today's reminder emails and returns how many went out.
  async send(now = new Date()): Promise<number> {
    if (!mailConfigured()) return 0;
    const reminders = await this.reminders(now);
    if (!reminders.length) return 0;
    const settings = await this.prisma.reminderEmailSetting.findMany({
      where: { targetId: { in: reminders.map((r) => r.id) } },
    });
    const chosen = new Map<string, typeof settings>();
    for (const s of settings) {
      const key = `${s.targetKind}:${s.targetId}`;
      chosen.set(key, [...(chosen.get(key) ?? []), s]);
    }
    const people = new Set([
      ...reminders.map((r) => r.responsible),
      ...settings.map((s) => s.userId),
    ]);
    const defaults = new Map(
      (
        await this.prisma.reminderEmailDefaults.findMany({
          where: { userId: { in: [...people] }, enabled: true },
        })
      ).map((d) => [d.userId, d]),
    );
    const spaces = [...new Set(reminders.map((r) => r.workspaceId))];
    const members = new Map(
      (
        await this.prisma.workspaceMember.findMany({
          where: { workspaceId: { in: spaces }, userId: { in: [...people] } },
          select: { workspaceId: true, userId: true, role: true, branch: true },
        })
      ).map((m) => [`${m.workspaceId}:${m.userId}`, m]),
    );

    type Email = {
      reminder: Reminder;
      userId: string;
      offset: number;
    };
    const emails: Email[] = [];
    for (const reminder of reminders) {
      const { on } = reminder;
      if (reminder.snooze && on < reminder.snooze) continue;
      const own = chosen.get(`${reminder.kind}:${reminder.id}`) ?? [];
      const choices = new Map<string, Days>();
      const fallback = defaults.get(reminder.responsible);
      if (fallback) choices.set(reminder.responsible, fallback);
      for (const s of own)
        if (s.mode === ReminderEmailMode.OFF) choices.delete(s.userId);
        else choices.set(s.userId, s);
      for (const [userId, days] of choices) {
        const member = members.get(`${reminder.workspaceId}:${userId}`);
        if (!member || !canSee({ ...member, userId }, reminder)) continue;
        const offset = emailToday(days, reminder.due, on);
        if (offset !== undefined) emails.push({ reminder, userId, offset });
      }
    }
    if (!emails.length) return 0;

    const addresses = await profiles(
      this.prisma,
      emails.map((e) => e.userId),
    );
    const origin = (process.env.WEB_ORIGIN ?? '').replace(/\/$/, '');
    let sent = 0;
    for (const { reminder, userId, offset } of emails) {
      const person = addresses.get(userId);
      if (!person) continue;
      let delivery;
      try {
        delivery = await this.prisma.reminderEmailDelivery.create({
          data: {
            workspaceId: reminder.workspaceId,
            userId,
            targetKind: reminder.kind,
            targetId: reminder.id,
            due: new Date(`${reminder.due}T00:00:00Z`),
            offset,
          },
        });
      } catch (error) {
        // Already sent today (here or by another instance).
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        )
          continue;
        throw error;
      }
      try {
        await this.mailer.send({
          to: { name: person.name, address: person.email },
          ...message(reminder, offset, origin),
          idempotencyKey: delivery.id,
        });
        await this.prisma.reminderEmailDelivery.update({
          where: { id: delivery.id },
          data: { sentAt: new Date() },
        });
        sent++;
      } catch (error) {
        // Try again on the next run.
        await this.prisma.reminderEmailDelivery.delete({
          where: { id: delivery.id },
        });
        this.logger.warn(`A reminder email was not sent: ${errorKind(error)}`);
      }
    }
    return sent;
  }
}

function settingBody(row: {
  targetKind: TargetKind;
  targetId: string;
  mode: ReminderEmailMode;
  before: number[];
  after: number[];
}) {
  return {
    target: { kind: kindFromDb[row.targetKind], id: row.targetId },
    mode: row.mode === ReminderEmailMode.OFF ? 'off' : 'custom',
    ...(row.mode === ReminderEmailMode.CUSTOM
      ? { before: row.before, after: row.after }
      : {}),
  };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

// The email itself: plain text, with no amounts, notes or other people.
export function message(
  reminder: Pick<
    Reminder,
    'kind' | 'id' | 'name' | 'due' | 'event' | 'workspaceId' | 'personal'
  >,
  offset: number,
  origin: string,
) {
  const days = plural(Math.abs(offset), 'day');
  const when = (soon: string, now: string, past: string) =>
    offset < 0
      ? `${soon} in ${days}`
      : offset === 0
        ? `${now} today`
        : `${past} ${days} ago`;
  const due = when('is due', 'is due', 'was due');
  const [title, line] =
    reminder.event === 'cancel'
      ? [
          `last day to cancel ${when('is', 'is', 'was')}`,
          `The last day to cancel ${reminder.name} ${when('is', 'is', 'was')}`,
        ]
      : reminder.event === 'trial'
        ? [
            `trial ${when('ends', 'ends', 'ended')}`,
            `The trial of ${reminder.name} ${when('ends', 'ends', 'ended')}`,
          ]
        : [
            `${reminder.kind === TargetKind.SUBSCRIPTION ? 'renewal' : 'follow-up'} ${due}`,
            `${reminder.name} ${due}`,
          ];
  const place = reminder.personal ? 'personal' : reminder.workspaceId;
  const subject = `${reminder.name}: ${title}`;
  const text = [
    `${line} (${reminder.due}).`,
    ...(origin
      ? ['', `Open it: ${origin}/#/open/${place}/${reminder.id}`]
      : []),
    '',
    'To change which reminder emails you get, open Preferences, then Reminders, in Tool Tracker.',
  ].join('\n');
  return { subject, text };
}
