// When a subscription can still be cancelled, when its trial ends and whether
// it renews by itself.
import type { Subscription } from './tracker.ts'

export type Deadlines = {
  // The last day to cancel before the next renewal. It moves with the renewal
  // date and keeps the same notice, as on the server (schedule.ts).
  cancelBy?: string
  trialEnds?: string
  // Undefined: not known.
  autoRenew?: boolean
}

const real = (value: string) => {
  const date = new Date(value + 'T00:00:00Z')
  return (
    /^\d{4}-\d\d-\d\d$/.test(value) &&
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  )
}

export function moveCancelBy(cancelBy: string | undefined, from: string, to: string) {
  if (!cancelBy || from === to || ![cancelBy, from, to].every(real)) return cancelBy
  return new Date(Date.parse(cancelBy) + Date.parse(to) - Date.parse(from)).toISOString().slice(0, 10)
}

// What the form says. The keys are always there, so clearing a field clears it.
export function readDeadlines(data: FormData, renewal: string): Deadlines {
  const get = (key: string) => String(data.get(key) ?? '').trim()
  const cancelBy = get('cancelBy')
  const trialEnds = get('trialEnds')
  const renews = get('autoRenew')
  if (cancelBy && !real(cancelBy)) throw new Error('Choose a valid last day to cancel.')
  if (trialEnds && !real(trialEnds)) throw new Error('Choose a valid date for the end of the trial.')
  if (cancelBy > renewal) throw new Error('The last day to cancel must be on or before the next renewal.')
  return {
    cancelBy: cancelBy || undefined,
    trialEnds: trialEnds || undefined,
    autoRenew: renews === 'yes' ? true : renews === 'no' ? false : undefined,
  }
}

export const hasDeadlines = (s?: Deadlines) =>
  !!s && (!!s.cancelBy || !!s.trialEnds || s.autoRenew !== undefined)

export type DeadlineEvent = 'cancel' | 'trial'
export const deadlineLabels: Record<DeadlineEvent, string> = {
  cancel: 'Last day to cancel',
  trial: 'Trial ends',
}

// The dates still ahead. Once one has passed there is nothing left to decide,
// so it is never overdue.
export function deadlines(s: Subscription, today: string) {
  const found: { event: DeadlineEvent; date: string }[] = []
  if (s.trialEnds && s.trialEnds >= today && s.trialEnds !== s.cancelBy)
    found.push({ event: 'trial', date: s.trialEnds })
  if (s.cancelBy && s.cancelBy >= today) found.push({ event: 'cancel', date: s.cancelBy })
  return found
}
