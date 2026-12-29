import { unstorable } from './plain-text.js';

describe('text the database cannot store', () => {
  it('passes ordinary text, other languages and whole emoji', () => {
    expect(
      unstorable({
        name: 'Café ☕ 👩🏾‍💻',
        note: 'Two\nlines\t',
        seats: 3,
        tool: null,
      }),
    ).toBeUndefined();
    expect(unstorable(undefined)).toBeUndefined();
  });

  it('says where the zero character or half a character is', () => {
    expect(unstorable({ name: 'a\0b' })).toBe('/name');
    expect(unstorable({ values: { list: ['fine', '\ud83d'] } })).toBe(
      '/values/list/1',
    );
    expect(unstorable({ values: { 'odd\0name': 1 } })).toBe('/values');
  });
});
