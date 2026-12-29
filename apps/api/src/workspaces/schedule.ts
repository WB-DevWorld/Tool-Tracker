import { BillingCycle } from '../generated/prisma/client.js';

const daysIn = (year: number, month: number) =>
  new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

// A cancel-by date after its renewal moves: the notice stays as many days.
export function moveCancelBy(cancelBy: Date | null, from: Date, to: Date) {
  return (
    cancelBy && new Date(cancelBy.getTime() + to.getTime() - from.getTime())
  );
}

// The due date one period after `due`. Monthly, quarterly and yearly
// schedules return to the anchor day after a short month, so 31 January
// is followed by 28 February and then 31 March.
export function nextDue(due: Date, cycle: BillingCycle, anchorDay: number) {
  if (cycle === BillingCycle.WEEKLY)
    return new Date(due.getTime() + 7 * 24 * 60 * 60 * 1000);
  const months =
    cycle === BillingCycle.MONTHLY
      ? 1
      : cycle === BillingCycle.QUARTERLY
        ? 3
        : 12;
  const index = due.getUTCMonth() + months;
  const year = due.getUTCFullYear() + Math.floor(index / 12);
  const month = index % 12;
  return new Date(
    Date.UTC(year, month, Math.min(anchorDay, daysIn(year, month))),
  );
}
