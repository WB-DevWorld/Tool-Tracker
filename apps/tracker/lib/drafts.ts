import { ApiError } from './api.ts'
import type { Workspace } from './types.ts'

// "Fill from text": the server reads a pasted receipt, invoice or email with
// AI and returns what it found, with the words each detail came from. Nothing
// is saved until the person checks the form and saves it.
export type DraftKind = 'tool' | 'subscription'
export type DraftField =
  | 'name'
  | 'category'
  | 'website'
  | 'access'
  | 'plan'
  | 'seats'
  | 'amount'
  | 'currency'
  | 'cycle'
  | 'renewal'
export type DraftFields = Partial<Record<DraftField, string>>
export type Draft = { fields: DraftFields; quotes: DraftFields }
export type Drafts = {
  available(): Promise<boolean>
  read(workspace: Workspace, kind: DraftKind, text: string): Promise<Draft>
}

export const MIN_TEXT = 10
export const MAX_TEXT = 12000

export const LABELS: Record<DraftField, string> = {
  name: 'Name',
  plan: 'Plan',
  amount: 'Amount',
  currency: 'Currency',
  cycle: 'Billing cycle',
  seats: 'Seats',
  renewal: 'Next renewal',
  website: 'Website',
  access: 'Access type',
  category: 'Category',
}
const FIELDS: Record<DraftKind, DraftField[]> = {
  tool: ['name', 'website', 'access', 'category'],
  subscription: ['name', 'plan', 'amount', 'currency', 'cycle', 'seats', 'renewal', 'category'],
}

// Fills only what the person has not changed: `now` is the form as it stands,
// `untouched` what it showed before they typed.
export function fill(kind: DraftKind, draft: Draft, now: DraftFields, untouched: DraftFields) {
  const kept = (field: DraftField) => (now[field] ?? '') !== (untouched[field] ?? '')
  // The amount and its currency only make sense together.
  const money = kept('amount') || kept('currency')
  const fields: DraftFields = {}
  for (const field of FIELDS[kind]) {
    const value = draft.fields[field]
    if (!value || kept(field) || (money && (field === 'amount' || field === 'currency'))) continue
    fields[field] = value
  }
  return {
    fields,
    filled: FIELDS[kind].filter((f) => fields[f]),
    missing: FIELDS[kind].filter((f) => !draft.fields[f] && !kept(f)),
  }
}

const messages: Record<string, string> = {
  AI_OFF: 'Fill from text is not set up. Fill in the form yourself for now.',
  AI_SETUP:
    'Fill from text is not working right now. Ask whoever runs Tool Tracker to check its AI account.',
  AI_BUSY: 'The AI service is busy. Try again in a minute, or fill in the form yourself.',
  AI_LIMIT: 'Today’s limit for Fill from text has been reached. It starts again tomorrow.',
  AI_UNREADABLE: 'That text could not be read. Try a shorter part of it, or fill in the form yourself.',
}
export function draftError(error: unknown) {
  if (error instanceof ApiError) return messages[error.code ?? ''] ?? error.message
  return 'Could not read the text. Try again.'
}
