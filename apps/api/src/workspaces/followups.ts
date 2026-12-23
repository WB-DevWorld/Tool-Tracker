import type { Definition } from './definitions.js';
import { Problem, type ProblemField } from './problem.js';

// A record's follow-up: when it is next due, how often it repeats and how
// early to remind. The shapes follow Schedule and Occurrence in
// apps/tracker/lib/schedule.ts.

export const INTERVALS = [
  'Once',
  'Daily',
  'Weekly',
  'Monthly',
  'Month end',
  'Quarterly',
  'Yearly',
] as const;
export const LEADS = [0, 1, 3, 7, 14, 30];
export type FollowUp = {
  source: string;
  date: string;
  repeat: (typeof INTERVALS)[number];
  lead: number;
  anchor?: number;
  snooze?: string;
  closed?: boolean;
};
export type Occurrence = {
  id?: string;
  approvedAt?: number;
  date: string;
  due: string;
  note: string;
  label: string;
  by?: string;
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

const text = (value: unknown, max: number) =>
  typeof value === 'string' && value.length <= max;

function keys(
  raw: Record<string, unknown>,
  allowed: string[],
  pointer: string,
  errors: ProblemField[],
) {
  for (const key of Object.keys(raw))
    if (!allowed.includes(key))
      errors.push({
        pointer: `${pointer}/${key}`,
        code: 'whitelistValidation',
      });
}

// Null or omitted means the tracker works the follow-up out from the values.
export function parseFollowUp(
  raw: unknown,
  pointer: string,
  definition: Definition,
  errors: ProblemField[],
): FollowUp | null {
  if (raw === undefined || raw === null) return null;
  if (!isObject(raw)) {
    errors.push({ pointer, code: 'isObject' });
    return null;
  }
  keys(
    raw,
    ['source', 'date', 'repeat', 'lead', 'anchor', 'snooze', 'closed'],
    pointer,
    errors,
  );
  const { source, date, repeat, lead, anchor, snooze, closed } = raw;
  const fixed = ['off', 'manual', 'event'];
  if (
    typeof source !== 'string' ||
    !(
      fixed.includes(source) ||
      definition.some((item) => item.id === source && item.kind === 'date')
    )
  )
    errors.push({ pointer: `${pointer}/source`, code: 'source' });
  if (date !== '' && !validDate(date))
    errors.push({ pointer: `${pointer}/date`, code: 'date' });
  if (!INTERVALS.includes(repeat as FollowUp['repeat']))
    errors.push({ pointer: `${pointer}/repeat`, code: 'isIn' });
  if (!LEADS.includes(lead as number))
    errors.push({ pointer: `${pointer}/lead`, code: 'isIn' });
  if (
    anchor !== undefined &&
    (!Number.isInteger(anchor) ||
      (anchor as number) < 1 ||
      (anchor as number) > 31)
  )
    errors.push({ pointer: `${pointer}/anchor`, code: 'anchor' });
  if (snooze !== undefined && !validDate(snooze))
    errors.push({ pointer: `${pointer}/snooze`, code: 'date' });
  if (closed !== undefined && typeof closed !== 'boolean')
    errors.push({ pointer: `${pointer}/closed`, code: 'isBoolean' });
  return {
    source: source as string,
    date: date as string,
    repeat: repeat as FollowUp['repeat'],
    lead: lead as number,
    ...(anchor !== undefined ? { anchor: anchor as number } : {}),
    ...(snooze !== undefined ? { snooze: snooze as string } : {}),
    ...(closed !== undefined ? { closed: closed as boolean } : {}),
  };
}

// Completed rounds of a repeating record, oldest first.
export function parseOccurrences(
  raw: unknown,
  errors: ProblemField[],
): Occurrence[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.length > 500) {
    errors.push({ pointer: '/occurrences', code: 'arraySize' });
    return [];
  }
  return raw.map((item: unknown, index) => {
    const at = `/occurrences/${index}`;
    if (!isObject(item)) {
      errors.push({ pointer: at, code: 'isObject' });
      return { date: '', due: '', note: '', label: '' };
    }
    keys(
      item,
      ['id', 'approvedAt', 'date', 'due', 'note', 'label', 'by'],
      at,
      errors,
    );
    const { id, approvedAt, date, due, note, label, by } = item;
    if (id !== undefined && !(text(id, 64) && id))
      errors.push({ pointer: `${at}/id`, code: 'length' });
    if (
      approvedAt !== undefined &&
      (!Number.isSafeInteger(approvedAt) || (approvedAt as number) < 0)
    )
      errors.push({ pointer: `${at}/approvedAt`, code: 'isInt' });
    if (!validDate(date)) errors.push({ pointer: `${at}/date`, code: 'date' });
    if (due !== '' && !validDate(due))
      errors.push({ pointer: `${at}/due`, code: 'date' });
    if (!text(note, 2000))
      errors.push({ pointer: `${at}/note`, code: 'length' });
    if (!text(label, 160))
      errors.push({ pointer: `${at}/label`, code: 'length' });
    if (by !== undefined && !text(by, 160))
      errors.push({ pointer: `${at}/by`, code: 'length' });
    return {
      ...(id !== undefined ? { id: id as string } : {}),
      ...(approvedAt !== undefined ? { approvedAt: approvedAt as number } : {}),
      date: date as string,
      due: due as string,
      note: note as string,
      label: label as string,
      ...(by !== undefined ? { by: by as string } : {}),
    };
  });
}

export function checkFollowUps(
  definition: Definition,
  input: { followUp?: unknown; progress?: unknown; occurrences?: unknown },
) {
  const errors: ProblemField[] = [];
  const result = {
    followUp: parseFollowUp(input.followUp, '/followUp', definition, errors),
    progress: parseFollowUp(input.progress, '/progress', definition, errors),
    occurrences: parseOccurrences(input.occurrences, errors),
  };
  if (errors.length)
    throw new Problem(
      422,
      'VALIDATION_FAILED',
      'Some fields need attention.',
      errors,
    );
  return result;
}
