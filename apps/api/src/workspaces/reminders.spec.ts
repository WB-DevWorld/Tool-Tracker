import { describe, expect, it } from 'vitest';

import { TargetKind } from '../generated/prisma/client.js';

import { message } from './reminder-emails.service.js';
import {
  dueDates,
  emailToday,
  normalize,
  recordDue,
  subscriptionDue,
  today,
} from './reminders.js';
import { moveCancelBy } from './schedule.js';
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

describe('what a subscription is reminded of', () => {
  const plan = { renewal: '2027-02-28', cancelBy: '2027-01-29' };

  it('counts from the last day to cancel, even once it has passed', () => {
    const cancel = { date: '2027-01-29', event: 'cancel' };
    expect(subscriptionDue(plan, '2027-01-01')).toEqual(cancel);
    expect(subscriptionDue(plan, '2027-02-20')).toEqual(cancel);
    expect(subscriptionDue({ renewal: plan.renewal }, '2027-01-01')).toEqual({
      date: '2027-02-28',
      event: 'renewal',
    });
  });

  it('puts a trial that ends sooner first, until it is over', () => {
    const trial = { ...plan, trialEnds: '2027-01-14' };
    expect(subscriptionDue(trial, '2027-01-14').event).toBe('trial');
    expect(subscriptionDue(trial, '2027-01-15').event).toBe('cancel');
    const late = { ...plan, trialEnds: '2027-02-10' };
    expect(subscriptionDue(late, '2027-01-01').event).toBe('cancel');
    const same = { renewal: '2027-02-28', trialEnds: '2027-02-28' };
    expect(subscriptionDue(same, '2027-02-28').event).toBe('trial');
    expect(subscriptionDue(same, '2027-03-01').event).toBe('renewal');
  });

  it('keeps the same notice when the renewal moves, and back', () => {
    const at = (date: string) => new Date(`${date}T00:00:00Z`);
    const moved = moveCancelBy(
      at('2027-01-01'),
      at('2027-01-31'),
      at('2027-02-28'),
    );
    expect(moved).toEqual(at('2027-01-29'));
    expect(moveCancelBy(moved, at('2027-02-28'), at('2027-01-31'))).toEqual(
      at('2027-01-01'),
    );
    expect(moveCancelBy(null, at('2027-01-31'), at('2027-02-28'))).toBeNull();
  });

  it('looks for every due date that a chosen day can mean anywhere', () => {
    expect(dueDates([-7, 1], new Date('2027-01-10T12:00:00Z')).sort()).toEqual([
      '2027-01-08',
      '2027-01-09',
      '2027-01-10',
      '2027-01-16',
      '2027-01-17',
      '2027-01-18',
    ]);
  });

  it('says in the email what happens on the day', () => {
    const kind = TargetKind.SUBSCRIPTION;
    const base = {
      kind,
      id: 'item-1',
      workspaceId: 'team-1',
      personal: false,
      name: 'Figma',
      due: '2027-01-29',
    };
    const cancel = message({ ...base, event: 'cancel' }, -7, '');
    expect(cancel.subject).toBe('Figma: last day to cancel is in 7 days');
    expect(cancel.text).toContain(
      'The last day to cancel Figma is in 7 days (2027-01-29).',
    );
    expect(message({ ...base, event: 'cancel' }, 1, '').subject).toBe(
      'Figma: last day to cancel was 1 day ago',
    );
    expect(message({ ...base, event: 'trial' }, 0, '').subject).toBe(
      'Figma: trial ends today',
    );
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
    id: 'item-1',
    workspaceId: 'team-1',
    personal: false,
    name: 'Design suite',
    due: '2026-12-30',
  };

  it('says when it is due, with a link to the item', () => {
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
    expect(late.text).toContain('(2026-12-30)');
    expect(late.text).toContain('https://example.test/#/open/team-1/item-1');
    expect(
      message({ ...item, personal: true }, 0, 'https://example.test').text,
    ).toContain('https://example.test/#/open/personal/item-1');
  });
});
