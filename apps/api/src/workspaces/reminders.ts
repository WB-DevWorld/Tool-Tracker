import type { Definition, FieldDef } from './definitions.js';
import { visible } from './definitions.js';
import { type FollowUp, validDate } from './followups.js';

// Email reminders: which days a person is emailed about something due.
// Days before the due date (0 is the day itself) and days after it. The
// owner's rule: at most 5 emails before and 3 after, for each reminder.
export const MAX_BEFORE = 5;
export const MAX_AFTER = 3;
export const MAX_DAYS = 90;

export type Days = { before: number[]; after: number[] };

// Days in order, latest first: 7, 3, 0 before; 1, 2 after.
export function normalize(days: Days): Days {
  return {
    before: [...new Set(days.before)].sort((a, b) => b - a),
    after: [...new Set(days.after)].sort((a, b) => a - b),
  };
}

// Today's date (YYYY-MM-DD) in a time zone; UTC if the zone is unknown.
export function today(now: Date, timeZone: string) {
  const format = (zone: string) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  try {
    return format(timeZone);
  } catch {
    return format('UTC');
  }
}

export function addDays(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Days from the due date to today: negative before it.
export function offsetOf(due: string, on: string) {
  return Math.round(
    (Date.parse(`${on}T00:00:00Z`) - Date.parse(`${due}T00:00:00Z`)) /
      86_400_000,
  );
}

// Whether the chosen days include today, as an offset from the due date.
export function emailToday(days: Days, due: string, on: string) {
  const offset = offsetOf(due, on);
  if (offset <= 0 ? days.before.includes(-offset) : days.after.includes(offset))
    return offset;
  return undefined;
}

// The due dates that get an email around now, given every offset anyone chose.
// Workspaces can be a day ahead of or behind UTC.
export function dueDates(offsets: number[], now: Date) {
  const utc = today(now, 'UTC');
  return [
    ...new Set(
      offsets.flatMap((offset) =>
        [-1, 0, 1].map((zone) => addDays(utc, zone - offset)),
      ),
    ),
  ];
}

export type DueEvent = 'renewal' | 'cancel' | 'trial';

// The one date a subscription's emails count from, so a period never gets
// more than the chosen days: the last day to cancel if there is one, else the
// renewal. A trial that ends before that comes first, until it is over.
export function subscriptionDue(
  plan: { renewal: string; cancelBy?: string; trialEnds?: string },
  on: string,
): { date: string; event: DueEvent } {
  const next: { date: string; event: DueEvent } = plan.cancelBy
    ? { date: plan.cancelBy, event: 'cancel' }
    : { date: plan.renewal, event: 'renewal' };
  const { trialEnds } = plan;
  if (
    trialEnds &&
    trialEnds >= on &&
    (next.event === 'cancel' ? trialEnds < next.date : trialEnds <= next.date)
  )
    return { date: trialEnds, event: 'trial' };
  return next;
}

const DUE_ID = /^(next|due|expiry|expires|renewal)$/i;
const DUE_LABEL =
  /\b(next|due|expiration|expiry|expires|renewal|renew|deadline|follow.up)\b/i;

// The tracker's scheduleOf for a record with no saved follow-up: the date
// field marked due, else one whose name says it is a due date.
function dateChoice(definition: Definition, values: Record<string, unknown>) {
  const dates = definition.filter(
    (f): f is FieldDef => f.kind === 'date' && visible(f, values),
  );
  return (
    dates.find((f) => f.due) ??
    dates.find((f) => DUE_ID.test(f.id) || DUE_LABEL.test(f.label))
  )?.id;
}

// When a complete record is next due, or undefined when it has no reminder
// (no date, switched off, closed or logged per visit).
export function recordDue(record: {
  followUp: unknown;
  progress: unknown;
  values: unknown;
  definition: Definition;
}) {
  const values = (record.values ?? {}) as Record<string, unknown>;
  const saved = (record.progress ?? record.followUp) as FollowUp | null;
  if (saved) {
    if (saved.closed || ['off', 'event'].includes(saved.source)) return;
    if (!validDate(saved.date)) return;
    return { date: saved.date, snooze: saved.snooze };
  }
  if (values.interval === 'Per visit') return;
  const source = dateChoice(record.definition, values);
  const date = source ? values[source] : undefined;
  return validDate(date) ? { date, snooze: undefined } : undefined;
}
