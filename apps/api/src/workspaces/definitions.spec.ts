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

  it('accepts every tracker field kind with its extras', () => {
    const invoice = parseDefinition([
      { id: 'paid', label: 'Paid', kind: 'checkbox', required: false },
      {
        id: 'receipt',
        label: 'Receipt',
        kind: 'file',
        required: true,
        showWhen: { source: 'paid', equals: 'true' },
      },
      { id: 'due', label: 'Due', kind: 'date', required: false, due: true },
      { id: 'at', label: 'At', kind: 'time', required: false },
      { id: 'mail', label: 'Email', kind: 'email', required: false },
      { id: 'phone', label: 'Phone', kind: 'tel', required: false },
      { id: 'site', label: 'Site', kind: 'url', required: false },
      { id: 'notes', label: 'Notes', kind: 'textarea', required: false },
      { id: 'tool', label: 'Tool', kind: 'link', required: false },
      { id: 'tax', label: 'Tax', kind: 'percent', required: false },
      {
        id: 'lines',
        label: 'Lines',
        kind: 'group',
        required: true,
        children: [
          { id: 'qty', label: 'Qty', kind: 'number', required: true },
          {
            id: 'price',
            label: 'Price',
            kind: 'money',
            unit: 'USD',
            required: true,
          },
        ],
      },
      {
        id: 'subtotal',
        label: 'Subtotal',
        kind: 'calculation',
        unit: 'USD',
        required: false,
        formula: {
          mode: 'sumProduct',
          left: 'qty',
          right: 'price',
          group: 'lines',
        },
      },
      {
        id: 'count',
        label: 'Count',
        kind: 'calculation',
        required: false,
        formula: { mode: 'sum', left: 'qty', right: 'price', group: 'lines' },
      },
    ]);
    expect(invoice.at(-1)).toMatchObject({
      formula: { mode: 'sum', left: 'qty', group: 'lines' },
    });
    expect(invoice.at(-1)).not.toHaveProperty('formula.right');
    const values = checkValues(
      invoice,
      {
        paid: false,
        receipt: 'not shown, so dropped',
        due: '2027-01-15',
        at: '09:30',
        mail: 'ama@example.com',
        phone: '+233 20 123 4567 ext 12',
        site: 'https://example.com/a',
        notes: 'Line one\nLine two',
        tool: 'tool-42',
        tax: '12.5',
        subtotal: '999',
        lines: [
          { rowId: crypto.randomUUID(), values: { qty: '2', price: '10.005' } },
          { rowId: crypto.randomUUID(), values: { qty: '1', price: '0.5' } },
        ],
      },
      true,
    );
    expect(values).not.toHaveProperty('receipt');
    expect(values).toMatchObject({ subtotal: '20.51', count: '3.00' });
    expect(
      errors(() =>
        checkValues(
          invoice,
          {
            paid: true,
            at: '24:00',
            mail: 'a..b@example.com',
            phone: '12',
            site: 'https://user:pw@example.com',
            tool: ' spaced',
            lines: [],
          },
          true,
        ),
      ),
    ).toEqual([
      { pointer: '/values/receipt', code: 'required' },
      { pointer: '/values/at', code: 'time' },
      { pointer: '/values/mail', code: 'email' },
      { pointer: '/values/phone', code: 'tel' },
      { pointer: '/values/site', code: 'url' },
      { pointer: '/values/tool', code: 'link' },
      { pointer: '/values/lines', code: 'required' },
    ]);
  });

  it('rejects formulas, conditions and units the tracker would refuse', () => {
    expect(
      errors(() =>
        parseDefinition([
          { id: 'a', label: 'A', kind: 'money', unit: 'GHS', required: false },
          { id: 'b', label: 'B', kind: 'money', unit: 'USD', required: false },
          { id: 't', label: 'T', kind: 'text', required: false },
          {
            id: 'mixed',
            label: 'Mixed',
            kind: 'calculation',
            required: false,
            formula: { mode: 'multiply', left: 'a', right: 'b' },
          },
          {
            id: 'words',
            label: 'Words',
            kind: 'calculation',
            required: false,
            formula: { mode: 'percent', left: 't', right: 'a' },
          },
          {
            id: 'rows',
            label: 'Rows',
            kind: 'calculation',
            required: false,
            formula: { mode: 'sum', left: 'a', group: 'missing' },
          },
          {
            id: 'self',
            label: 'Self',
            kind: 'text',
            required: false,
            showWhen: { source: 'self', equals: 'x' },
          },
        ]),
      ),
    ).toEqual([{ pointer: '/fields/6/showWhen/source', code: 'source' }]);
    expect(
      errors(() =>
        parseDefinition([
          {
            id: 'a',
            label: 'A',
            kind: 'money',
            unit: 'GHS',
            required: false,
          },
          {
            id: 'b',
            label: 'B',
            kind: 'money',
            unit: 'USD',
            required: false,
          },
          { id: 't', label: 'T', kind: 'text', required: false },
          {
            id: 'mixed',
            label: 'Mixed',
            kind: 'calculation',
            required: false,
            formula: { mode: 'multiply', left: 'a', right: 'b' },
          },
          {
            id: 'words',
            label: 'Words',
            kind: 'calculation',
            required: false,
            formula: { mode: 'percent', left: 't', right: 'a' },
          },
          {
            id: 'rows',
            label: 'Rows',
            kind: 'calculation',
            required: false,
            formula: { mode: 'sum', left: 'a', group: 'missing' },
          },
          { id: 'x', label: 'X', kind: 'text', unit: 'USD', required: false },
          {
            id: 'g',
            label: 'G',
            kind: 'group',
            required: false,
            children: [
              {
                id: 'c',
                label: 'C',
                kind: 'calculation',
                required: false,
                formula: { mode: 'sum', left: 'c' },
              },
            ],
          },
        ]),
      ),
    ).toEqual([
      { pointer: '/fields/6/unit', code: 'whitelistValidation' },
      { pointer: '/fields/7/children/0/kind', code: 'isIn' },
      {
        pointer: '/fields/7/children/0/formula',
        code: 'whitelistValidation',
      },
    ]);
    expect(
      errors(() =>
        parseDefinition([
          { id: 'a', label: 'A', kind: 'money', unit: 'GHS', required: false },
          { id: 'b', label: 'B', kind: 'money', unit: 'USD', required: false },
          { id: 't', label: 'T', kind: 'text', required: false },
          {
            id: 'mixed',
            label: 'Mixed',
            kind: 'calculation',
            required: false,
            formula: { mode: 'multiply', left: 'a', right: 'b' },
          },
          {
            id: 'words',
            label: 'Words',
            kind: 'calculation',
            required: false,
            formula: { mode: 'percent', left: 't', right: 'a' },
          },
          {
            id: 'rows',
            label: 'Rows',
            kind: 'calculation',
            required: false,
            formula: { mode: 'sum', left: 'a', group: 'missing' },
          },
        ]),
      ),
    ).toEqual([
      { pointer: '/fields/3/formula', code: 'currency' },
      { pointer: '/fields/4/formula/left', code: 'source' },
      { pointer: '/fields/5/formula/group', code: 'source' },
    ]);
  });
});
