import { describe, expect, it } from 'vitest';

import { TargetKind } from '../generated/prisma/client.js';

import { message } from './reminder-emails.service.js';
import { emailToday, normalize, recordDue, today } from './reminders.js';
import type { Definition } from './definitions.js';

const days = normalize({ before: [0, 7, 1], after: [3, 1] });
const due: Definition = [
  { id: 'start', label: 'Start', kind: 'date', required: false },
  { id: 'expires', label: 'Expires', kind: 'date', required: false },
];

describe('email reminder days', () => {
  it('orders the chosen days', () => {
    expect(days).toEqual({ before: [7, 1, 0], after: [1, 3] });
  });

  it('emails only on a chosen day, as an offset from the due date', () => {
    expect(emailToday(days, '2026-12-30', '2026-12-23')).toBe(-7);
    expect(emailToday(days, '2026-12-30', '2026-12-30')).toBe(0);
    expect(emailToday(days, '2026-12-30', '2027-01-02')).toBe(3);
    expect(emailToday(days, '2026-12-30', '2026-12-25')).toBeUndefined();
    expect(emailToday(days, '2026-12-30', '2027-01-01')).toBeUndefined();
  });

  it("reads today's date in the workspace's time zone", () => {
    const now = new Date('2026-12-22T23:30:00Z');
    expect(today(now, 'UTC')).toBe('2026-12-22');
    expect(today(now, 'Africa/Lagos')).toBe('2026-12-23');
    expect(today(now, 'Not/AZone')).toBe('2026-12-22');
  });
});

describe('when a record is due', () => {
  const base = { followUp: null, progress: null, definition: due };

  it('uses the saved follow-up, or progress once approved', () => {
    const followUp = {
      source: 'manual',
      date: '2027-01-05',
      repeat: 'Once',
      lead: 7,
    };
    expect(recordDue({ ...base, followUp, values: {} })).toEqual({
      date: '2027-01-05',
      snooze: undefined,
    });
    expect(
      recordDue({
        ...base,
        followUp,
        progress: { ...followUp, date: '2027-02-05', snooze: '2027-02-01' },
        values: {},
      }),
    ).toEqual({ date: '2027-02-05', snooze: '2027-02-01' });
  });

  it('has none when switched off, closed or logged per visit', () => {
    for (const followUp of [
      { source: 'off', date: '2027-01-05', repeat: 'Once', lead: 7 },
      {
        source: 'manual',
        date: '2027-01-05',
        repeat: 'Once',
        lead: 7,
        closed: true,
      },
      { source: 'event', date: '', repeat: 'Once', lead: 7 },
    ])
      expect(recordDue({ ...base, followUp, values: {} })).toBeUndefined();
    expect(
      recordDue({
        ...base,
        values: { interval: 'Per visit', expires: '2027-01-05' },
      }),
    ).toBeUndefined();
  });

  it('works the date out from the form as the tracker does', () => {
    expect(
      recordDue({
        ...base,
        values: { start: '2026-01-01', expires: '2027-03-01' },
      }),
    ).toEqual({ date: '2027-03-01', snooze: undefined });
    const marked: Definition = [
      { ...due[0], kind: 'date', due: true } as Definition[number],
      due[1],
    ];
    expect(
      recordDue({
        ...base,
        definition: marked,
        values: { start: '2026-01-01', expires: '2027-03-01' },
      }),
    ).toEqual({ date: '2026-01-01', snooze: undefined });
    expect(
      recordDue({ ...base, values: { start: '2026-01-01' } }),
    ).toBeUndefined();
  });
});

describe('the reminder email', () => {
  const item = {
    kind: TargetKind.SUBSCRIPTION,
    name: 'Design suite',
    due: '2026-12-30',
  };

  it('says when it is due, with a link to the calendar', () => {
    expect(message(item, -7, 'https://example.test').subject).toBe(
      'Design suite: renewal is due in 7 days',
    );
    expect(message(item, 0, '').subject).toBe(
      'Design suite: renewal is due today',
    );
    const late = message(
      { ...item, kind: TargetKind.RECORD },
      1,
      'https://example.test',
    );
    expect(late.subject).toBe('Design suite: follow-up was due 1 day ago');
    expect(late.text).toContain('https://example.test/#/calendar');
  });
});
