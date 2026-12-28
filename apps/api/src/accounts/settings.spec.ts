import { deletionSettings, removeAfter } from './settings.js';

describe('account deletion settings', () => {
  it('waits 30 days and removes nothing unless told to', () => {
    expect(deletionSettings({})).toEqual({ days: 30, removing: false });
    // Compose files pass settings nobody filled in as empty text.
    expect(
      deletionSettings({ ACCOUNT_DELETION_DAYS: '', ACCOUNT_REMOVAL: '' }),
    ).toEqual({ days: 30, removing: false });
    for (const value of ['true', '1', 'yes', 'ON'])
      expect(deletionSettings({ ACCOUNT_REMOVAL: value }).removing).toBe(false);
    expect(
      deletionSettings({ ACCOUNT_DELETION_DAYS: '14', ACCOUNT_REMOVAL: 'on' }),
    ).toEqual({ days: 14, removing: true });
  });

  it('refuses a waiting period that makes no sense', () => {
    for (const value of ['0', '-1', '1.5', '366', 'a month'])
      expect(() => deletionSettings({ ACCOUNT_DELETION_DAYS: value })).toThrow(
        'ACCOUNT_DELETION_DAYS',
      );
  });

  it('counts whole days from the moment they ask', () => {
    expect(removeAfter(new Date('2027-01-15T10:30:00Z'), 30)).toEqual(
      new Date('2027-02-14T10:30:00Z'),
    );
  });
});
