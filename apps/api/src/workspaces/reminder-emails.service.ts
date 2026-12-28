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
} from '../generated/prisma/client.js';

import { kindFromDb } from './activity.js';
import { canSee } from './access.js';
import { type Definition, parseDefinition } from './definitions.js';
import type { ReminderDefaultsInput, ReminderSettingInput } from './dto.js';
import { unavailable } from './paging.js';
import {
  type Days,
  emailToday,
  normalize,
  recordDue,
  today,
} from './reminders.js';
import { WorkspacesService } from './workspaces.service.js';

// What a person starts from before choosing: off, with a suggestion.
const SUGGESTED: Days = { before: [7, 1, 0], after: [1] };
const HOUR = 3_600_000;

type Reminder = {
  workspaceId: string;
  kind: TargetKind;
  id: string;
  name: string;
  due: string;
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

  // Everything with a due date: complete records that aren't waiting on a
  // review, and active subscriptions' renewals.
  private async reminders(): Promise<Reminder[]> {
    const records = await this.prisma.workspaceRecord.findMany({
      where: {
        archivedAt: null,
        status: RecordStatus.COMPLETE,
        review: { notIn: [ReviewState.SUBMITTED, ReviewState.RETURNED] },
      },
      select: {
        id: true,
        workspaceId: true,
        name: true,
        values: true,
        followUp: true,
        progress: true,
        templateId: true,
        templateVersion: true,
        branch: true,
        assigneeId: true,
        createdById: true,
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
    const due: Reminder[] = [];
    for (const r of records) {
      const next = recordDue({
        ...r,
        definition:
          definitions.get(`${r.templateId}:${r.templateVersion}`) ?? [],
      });
      if (next)
        due.push({
          workspaceId: r.workspaceId,
          kind: TargetKind.RECORD,
          id: r.id,
          name: r.name,
          due: next.date,
          snooze: next.snooze,
          branch: r.branch,
          responsible: r.assigneeId ?? r.createdById,
        });
    }
    const subscriptions = await this.prisma.workspaceSubscription.findMany({
      where: { archivedAt: null, status: SubscriptionStatus.ACTIVE },
      select: {
        id: true,
        workspaceId: true,
        name: true,
        renewal: true,
        branch: true,
        assigneeId: true,
        createdById: true,
      },
    });
    for (const s of subscriptions)
      due.push({
        workspaceId: s.workspaceId,
        kind: TargetKind.SUBSCRIPTION,
        id: s.id,
        name: s.name,
        due: s.renewal.toISOString().slice(0, 10),
        branch: s.branch,
        responsible: s.assigneeId ?? s.createdById,
      });
    return due;
  }

  // Sends today's reminder emails and returns how many went out.
  async send(now = new Date()): Promise<number> {
    if (!mailConfigured()) return 0;
    const reminders = await this.reminders();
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
    const zones = new Map(
      (
        await this.prisma.workspace.findMany({
          where: { id: { in: spaces } },
          select: { id: true, timeZone: true },
        })
      ).map((w) => [w.id, w.timeZone]),
    );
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
      on: string;
    };
    const emails: Email[] = [];
    for (const reminder of reminders) {
      const on = today(now, zones.get(reminder.workspaceId) ?? 'UTC');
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
        if (offset !== undefined) emails.push({ reminder, userId, offset, on });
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
  reminder: Pick<Reminder, 'kind' | 'name' | 'due'>,
  offset: number,
  origin: string,
) {
  const what =
    reminder.kind === TargetKind.SUBSCRIPTION ? 'renewal' : 'follow-up';
  const when =
    offset < 0
      ? `is due in ${plural(-offset, 'day')}`
      : offset === 0
        ? 'is due today'
        : `was due ${plural(offset, 'day')} ago`;
  const subject = `${reminder.name}: ${what} ${when}`;
  const text = [
    `${reminder.name} ${when} (${reminder.due}).`,
    ...(origin ? ['', `Open your calendar: ${origin}/#/calendar`] : []),
    '',
    'To change which reminder emails you get, open Preferences, then Reminders, in Tool Tracker.',
  ].join('\n');
  return { subject, text };
}
