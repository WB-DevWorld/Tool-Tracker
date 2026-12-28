const DAY = 86_400_000;

// The rules an owner sets for deleting accounts. Removing stays off until
// ACCOUNT_REMOVAL is "on"; people can already ask, and withdraw.
export function deletionSettings(env = process.env) {
  const days = Number(env.ACCOUNT_DELETION_DAYS || 30);
  if (!Number.isInteger(days) || days < 1 || days > 365)
    throw new Error('ACCOUNT_DELETION_DAYS must be a whole number, 1 to 365');
  return { days, removing: env.ACCOUNT_REMOVAL === 'on' };
}

export const removeAfter = (asked: Date, days: number) =>
  new Date(asked.getTime() + days * DAY);
