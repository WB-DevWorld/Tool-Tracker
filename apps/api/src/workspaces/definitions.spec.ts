import { checkValues, parseDefinition } from './definitions.js';
import { Problem } from './problem.js';

const definition = parseDefinition([
  { id: 'n', label: ' Amount ', kind: 'number', required: true },
  { id: 'ok', label: 'Checked', kind: 'checkbox', required: false },
  {
    id: 'rows',
    label: 'Rows',
    kind: 'group',
    required: true,
    children: [{ id: 'd', label: 'Day', kind: 'date', required: true }],
  },
]);
const errors = (fn: () => unknown) => {
  try {
    fn();
  } catch (error) {
    return error instanceof Problem ? error.errors : error;
  }
  return [];
};
const row = (d: string) => ({ rowId: crypto.randomUUID(), values: { d } });

describe('form definitions', () => {
  it('normalizes labels and rejects nested groups and unknown keys', () => {
    expect(definition[0].label).toBe('Amount');
    expect(
      errors(() =>
        parseDefinition([
          {
            id: 'g',
            label: 'G',
            kind: 'group',
            required: false,
            children: [
              {
                id: 'x',
                label: 'X',
                kind: 'group',
                required: false,
                children: [],
              },
            ],
            colour: 'red',
          },
        ]),
      ),
    ).toEqual([
      { pointer: '/fields/0/children/0/kind', code: 'isIn' },
      { pointer: '/fields/0/children/0/children', code: 'whitelistValidation' },
      { pointer: '/fields/0/colour', code: 'whitelistValidation' },
    ]);
  });

  it('lets drafts leave required values empty but not completed records', () => {
    expect(checkValues(definition, {}, false)).toEqual({});
    expect(errors(() => checkValues(definition, {}, true))).toEqual([
      { pointer: '/values/n', code: 'required' },
      { pointer: '/values/rows', code: 'required' },
    ]);
  });

  it('checks numbers, booleans, real dates and unique rows', () => {
    const repeated = row('2026-12-21');
    expect(
      errors(() =>
        checkValues(
          definition,
          {
            n: '01.5',
            ok: 'yes',
            rows: [row('2026-02-29'), repeated, repeated],
          },
          true,
        ),
      ),
    ).toEqual([
      { pointer: '/values/n', code: 'number' },
      { pointer: '/values/ok', code: 'checkbox' },
      { pointer: '/values/rows/0/values/d', code: 'date' },
      { pointer: '/values/rows/2/rowId', code: 'unique' },
    ]);
    expect(
      checkValues(
        definition,
        { n: '-12.50', ok: true, rows: [row('2028-02-29')] },
        true,
      ),
    ).toMatchObject({ n: '-12.50' });
  });
});
