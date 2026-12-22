// Email reminders: whether a person is emailed about what is due, and on
// which days. Each person picks account-wide defaults for everything they are
// responsible for, and can pick differently for any one reminder: at most 5
// emails before the due date and 3 after it.
export const BEFORE = [30, 14, 7, 3, 1, 0] as const
export const AFTER = [1, 2, 3, 7, 14] as const
export const MAX_BEFORE = 5
export const MAX_AFTER = 3

export type EmailDays = { before: number[]; after: number[] }
export type EmailDefaults = EmailDays & {
  enabled: boolean
  // False until the email service is set up. Choices are kept either way.
  sending: boolean
}
export type EmailChoice = { mode: 'default' | 'off' | 'custom' } & EmailDays
export type EmailTarget = { id: string; kind: 'record' | 'subscription'; workspace: string }
export type ReminderEmails = {
  // Whether emails can go out at all from this build.
  live: boolean
  defaults(): Promise<EmailDefaults>
  saveDefaults(days: EmailDays & { enabled: boolean }): Promise<EmailDefaults>
  choice(target: EmailTarget): Promise<EmailChoice>
  choose(target: EmailTarget, choice: EmailChoice): Promise<EmailChoice>
}

export const SUGGESTED: EmailDays = { before: [7, 1, 0], after: [1] }

// Adds or removes a day, keeping within the limit and in order.
export function toggleDay(days: number[], day: number, max: number, after = false) {
  const next = days.includes(day) ? days.filter((d) => d !== day) : [...days, day]
  if (next.length > max) throw Error(after ? 'Choose up to 3 emails after the due date.' : 'Choose up to 5 emails before the due date.')
  return next.sort((a, b) => (after ? a - b : b - a))
}

export function dayLabel(n: number, after = false) {
  if (!after && n === 0) return 'On the day'
  return n + (n === 1 ? ' day ' : ' days ') + (after ? 'after' : 'before')
}

export function describe(days: EmailDays) {
  const parts = [...days.before.map((n) => dayLabel(n)), ...days.after.map((n) => dayLabel(n, true))]
  return parts.length ? parts.join(', ') : 'No days chosen'
}

// Demo builds keep choices in this browser; nothing is emailed.
export function browserReminderEmails(storage: Pick<Storage, 'getItem' | 'setItem'>): ReminderEmails {
  const read = <T>(key: string, fallback: T): T => {
    try {
      const raw = storage.getItem(key)
      return raw ? (JSON.parse(raw) as T) : fallback
    } catch {
      return fallback
    }
  }
  const write = (key: string, value: unknown) => storage.setItem(key, JSON.stringify(value))
  const choices = () => read<Record<string, EmailChoice>>('tt03-email-choices', {})
  return {
    live: false,
    async defaults() {
      return { enabled: false, ...SUGGESTED, ...read('tt03-email-defaults', {}), sending: false }
    },
    async saveDefaults(days) {
      write('tt03-email-defaults', days)
      return { ...days, sending: false }
    },
    async choice(target) {
      return choices()[target.kind + ':' + target.id] ?? { mode: 'default', before: [], after: [] }
    },
    async choose(target, choice) {
      const all = choices()
      if (choice.mode === 'default') delete all[target.kind + ':' + target.id]
      else all[target.kind + ':' + target.id] = choice
      write('tt03-email-choices', all)
      return choice
    },
  }
}
