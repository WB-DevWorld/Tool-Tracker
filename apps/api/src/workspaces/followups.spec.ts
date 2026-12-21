import { parseDefinition } from './definitions.js';
import { checkFollowUps } from './followups.js';
import { Problem } from './problem.js';

const definition = parseDefinition([
  { id: 'next', label: 'Next service', kind: 'date', required: false },
  { id: 'note', label: 'Note', kind: 'text', required: false },
]);
const errors = (fn: () => unknown) => {
  try {
    fn();
  } catch (error) {
    return error instanceof Problem ? error.errors : error;
  }
  return [];
};

describe('record follow-ups', () => {
  it('keeps a valid follow-up, progress and completed rounds', () => {
    expect(
      checkFollowUps(definition, {
        followUp: {
          source: 'next',
          date: '2027-01-31',
          repeat: 'Month end',
          lead: 7,
          anchor: 31,
          closed: false,
        },
        progress: { source: 'manual', date: '', repeat: 'Once', lead: 0 },
        occurrences: [
          {
            id: 'r1',
            approvedAt: 1766300000000,
            date: '2026-12-31',
            due: '2026-12-31',
            note: 'Done',
            label: 'December',
            by: 'Ama',
          },
        ],
      }),
    ).toEqual({
      followUp: {
        source: 'next',
        date: '2027-01-31',
        repeat: 'Month end',
        lead: 7,
        anchor: 31,
        closed: false,
      },
      progress: { source: 'manual', date: '', repeat: 'Once', lead: 0 },
      occurrences: [expect.objectContaining({ id: 'r1', label: 'December' })],
    });
    expect(checkFollowUps(definition, {})).toEqual({
      followUp: null,
      progress: null,
      occurrences: [],
    });
  });

  it('rejects sources that are not date fields and out-of-range settings', () => {
    expect(
      errors(() =>
        checkFollowUps(definition, {
          followUp: {
            source: 'note',
            date: '2027-02-30',
            repeat: 'Hourly',
            lead: 2,
            anchor: 0,
            snooze: 'soon',
            colour: 'red',
          },
          occurrences: [{ date: 'x', due: '', note: 5, label: 'L' }],
        }),
      ),
    ).toEqual([
      { pointer: '/followUp/colour', code: 'whitelistValidation' },
      { pointer: '/followUp/source', code: 'source' },
      { pointer: '/followUp/date', code: 'date' },
      { pointer: '/followUp/repeat', code: 'isIn' },
      { pointer: '/followUp/lead', code: 'isIn' },
      { pointer: '/followUp/anchor', code: 'anchor' },
      { pointer: '/followUp/snooze', code: 'date' },
      { pointer: '/occurrences/0/date', code: 'date' },
      { pointer: '/occurrences/0/note', code: 'length' },
    ]);
  });
});
