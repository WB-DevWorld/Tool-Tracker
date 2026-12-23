import { DailyLimit, checkDraft, numbersIn } from './drafts.js';

const today = '2026-12-23';
const receipt = `Figma, Inc. receipt
Professional plan, 3 seats, billed yearly
Total: $1,620.00 USD
Your plan renews on 14 January 2027. Manage it at https://www.figma.com/billing`;
const fact = (value: string | number, quote: string) => ({ value, quote });

describe('checkDraft', () => {
  it('keeps facts the text states, with their words', () => {
    const { fields, quotes } = checkDraft(
      {
        name: fact('Figma', 'Figma, Inc.'),
        category: 'Design',
        plan: fact('Professional', 'Professional plan'),
        seats: fact(3, '3 seats'),
        amount: fact('1620.00', 'Total: $1,620.00 USD'),
        currency: fact('USD', '$1,620.00 USD'),
        cycle: fact('Yearly', 'billed yearly'),
        renewal: fact('2027-01-14', 'renews on 14 January 2027'),
        website: fact('https://figma.com', 'https://www.figma.com/billing'),
      },
      receipt,
      today,
    );
    expect(fields).toEqual({
      name: 'Figma',
      category: 'Design',
      plan: 'Professional',
      seats: '3',
      amount: '1620.00',
      currency: 'USD',
      cycle: 'Yearly',
      renewal: '2027-01-14',
      website: 'https://figma.com',
    });
    expect(quotes.renewal).toBe('renews on 14 January 2027');
    expect(quotes.category).toBeUndefined();
  });

  it.each([
    ['words that are not in the text', { plan: fact('Professional', 'Pro') }],
    ['a name that is not in the text', { name: fact('Sketch', 'Figma') }],
    ['an amount its words do not show', { amount: fact('540', '3 seats') }],
    ['seats its words do not show', { seats: fact(4, '3 seats') }],
    [
      'a website that is not in the text',
      { website: fact('https://evil.example', 'figma.com') },
    ],
    ['a script address', { website: fact('javascript:alert(1)', 'figma.com') }],
    [
      'a renewal in the past',
      { renewal: fact('2026-01-14', '14 January 2027') },
    ],
    [
      'a date that does not exist',
      { renewal: fact('2027-02-31', '14 January 2027') },
    ],
    [
      'a day its words do not show',
      { renewal: fact('2027-01-15', '14 January 2027') },
    ],
    ['a detail with no words', { cycle: fact('Yearly', ' ') }],
    ['a category on its own', { category: 'Design' }],
  ])('drops %s', (_, answer) => {
    // "Pro" is inside "Professional", so give that case words that are absent.
    const source =
      'plan' in answer ? receipt.replace(/Pro/gu, 'Gold') : receipt;
    expect(checkDraft(answer, source, today).fields).toEqual({});
  });

  it('drops an amount without a currency, and a currency without an amount', () => {
    const amount = fact('1620', '$1,620.00');
    const currency = fact('USD', 'USD');
    expect(checkDraft({ amount }, receipt, today).fields).toEqual({});
    expect(checkDraft({ currency }, receipt, today).fields).toEqual({});
    expect(checkDraft({ amount, currency }, receipt, today).fields).toEqual({
      amount: '1620',
      currency: 'USD',
    });
  });
});

describe('numbersIn', () => {
  it.each([
    ['1.299,00 EUR', 1299],
    ['GHS 1,299.50', 1299.5],
    ['1 299,5', 1299.5],
    ['12,000 NGN', 12000],
    ['5 users', 5],
  ])('reads %s', (words, value) => {
    expect(numbersIn(words)).toContain(value);
  });
});

describe('DailyLimit', () => {
  it('limits each person and everyone together, and starts again each day', () => {
    let now = new Date('2026-12-23T23:00:00Z');
    const limit = new DailyLimit(2, 3, () => now);
    expect([limit.take('a'), limit.take('a'), limit.take('a')]).toEqual([
      true,
      true,
      false,
    ]);
    expect([limit.take('b'), limit.take('b')]).toEqual([true, false]);
    now = new Date('2026-12-24T00:00:00Z');
    expect(limit.take('a')).toBe(true);
  });

  it('gives a failed request back to the person but not to the total', () => {
    const limit = new DailyLimit(1, 2);
    expect(limit.take('a')).toBe(true);
    limit.giveBack('a');
    expect(limit.take('a')).toBe(true);
    limit.giveBack('a');
    expect(limit.take('a')).toBe(false);
  });
});
