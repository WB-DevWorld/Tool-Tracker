import { fetchEarly } from './early.ts'

// Minimal client for the same-origin /api/v2 contract (docs/openapi.json).
export class ApiError extends Error {
  readonly status: number
  readonly code?: string
  constructor(message: string, status: number, code?: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

// What to say when nothing better is known. The number finds this failure in
// the server's error log.
export function wentWrong(response: Response) {
  const number = /^\d{3}-\d{3}-\d{3}$/.exec(response.headers.get('x-error-number') ?? '')
  return 'Something went wrong. Please try again.' + (number ? ' Error number: ' + number[0] + '.' : '')
}

export type Fetcher = typeof fetch
export type Call = <T = unknown>(
  path: string,
  init?: {
    method?: string
    body?: unknown
    key?: string
    revision?: number
    // Sent as it is, instead of a JSON body.
    file?: Blob
    // Returns the answer's bytes as a Blob instead of reading it as JSON.
    blob?: boolean
    // The tag of the copy already here. If nothing changed since, the answer
    // is `unchanged` and has no body.
    known?: string
  },
) => Promise<{ body: T; revision?: number; tag?: string; unchanged?: boolean }>

const plain: Record<number, string> = {
  401: 'Your session ended. Sign in again in a new tab, then come back and try again here.',
  403: 'Your access does not allow this change. A supervisor of your team can help.',
  404: 'This item is no longer available. Reload to see the latest version.',
  409: 'This change conflicts with the saved version. Reload and try again.',
  412: 'Someone changed this item since you opened it. Reload to see the latest version.',
  413: 'This is too large to send.',
  422: 'Some details need attention. Check the entry and try again.',
  429: 'Too many requests at once. Wait a minute and try again. What you saved is safe.',
}

// What was refused and what helps, where the status alone would mislead.
const reasons: Record<string, string> = {
  ASSIGNED_ELSEWHERE: 'This is assigned to someone else. Ask them or a supervisor to change it.',
  SUBMITTED_BY_ANOTHER: 'Only the person who submitted this record can take it back. A supervisor can return it.',
  COMMENTS_OFF: 'The owner has switched off comments for this collection.',
  CONTRIBUTIONS_OFF: 'The owner has closed this collection to additions.',
  ALREADY_RENEWED: 'This renewal is already confirmed. Reload to see it.',
  ALREADY_REVERSED: 'This payment is already reversed. Reload to see it.',
  NOT_REVERSIBLE: 'A reversal can’t be reversed. Record the payment again instead.',
  NOT_ACTIVE: 'Only an active subscription can be renewed or paid. Set it to Active first.',
  NOT_PAYABLE: 'This bill is closed or no longer there. Reload to see the latest version.',
  EXCEEDS_BALANCE: 'This is more than what is still owed. Reload to see the balance.',
  NOT_LATEST: 'Reverse the most recent payment first.',
  SCHEDULE_CHANGED: 'Put back the billing interval and date shown for this payment before you reverse it.',
  LEDGER_RULE:
    'This expense has payments. Settle or reverse them before you change its form, currency, schedule or status.',
  UNEXPECTED_DUE_DATE: 'The renewal date changed since you opened this. Reload and check it first.',
  BRANCH_IN_USE: 'Move the members and items out of this branch before you remove it.',
  LAST_SUPERVISOR: 'A team needs at least one supervisor. Make someone else a supervisor first.',
  NAME_TAKEN: 'A collection already has this name. Choose another one.',
  HAS_PAYMENTS: 'This subscription has recorded payments, so it stays in Trash to keep them.',
  NOT_ARCHIVED: 'Move this to Trash before you remove it for good.',
  IN_TRASH: 'This is in Trash. Restore it first.',
  RECORD_INCOMPLETE: 'Set this record to Complete before you submit it.',
  RECORD_SUBMITTED:
    'This record is waiting for approval. Whoever submitted it can take it back, or a supervisor can return it.',
  RECORD_APPROVED: 'This record is approved. A supervisor can reopen it for changes.',
  REVIEW_CHANGED: 'This review has moved on since you opened it. Reload to see the latest version.',
  TEMPLATE_ARCHIVED: 'This template is archived. Restore it under Templates first.',
  // The sign-in service is out of reach. The person is still signed in.
  SIGN_IN_CHECK_UNAVAILABLE:
    'AccessLobby can’t be reached to check your sign-in. Wait a minute and try again. What you saved is safe.',
}

// Names the field the server refused, so the person knows where to look.
const fieldNames: Record<string, string> = {
  name: 'name',
  description: 'notes',
  category: 'category',
  department: 'department',
  departments: 'departments',
  website: 'website',
  email: 'email address',
  cost: 'amount',
  amount: 'amount',
  renewal: 'renewal date',
  cancelBy: 'last day to cancel',
  trialEnds: 'end of the trial',
  date: 'date',
  plan: 'plan',
  seats: 'number of seats',
  branch: 'branch',
  assigneeId: 'assigned person',
  note: 'note',
  reason: 'reason',
}
function refusedField(body: unknown) {
  const pointer = (body as { errors?: { pointer?: unknown }[] } | undefined)?.errors?.[0]?.pointer
  const field = typeof pointer === 'string' ? fieldNames[pointer.split('/')[1]] : undefined
  return field && 'Check the ' + field + ' and try again.'
}

export function client(fetcher: Fetcher = fetchEarly): Call {
  return async (path, init = {}) => {
    const headers: Record<string, string> = {}
    if (init.body !== undefined) headers['content-type'] = 'application/json'
    if (init.file) headers['content-type'] = 'application/octet-stream'
    if (init.key) headers['idempotency-key'] = init.key
    if (init.revision !== undefined) headers['if-match'] = '"' + init.revision + '"'
    if (init.known) headers['if-none-match'] = init.known
    let response: Response
    try {
      response = await fetcher('/api/v2/' + path, {
        method: init.method ?? 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers,
        body: init.file ?? (init.body === undefined ? undefined : JSON.stringify(init.body)),
      })
    } catch {
      throw new ApiError('Tool Tracker is unreachable. Check your connection and try again.', 0)
    }
    if (init.known && response.status === 304)
      return { body: undefined as never, tag: init.known, unchanged: true }
    if (init.blob && response.ok) {
      try {
        return { body: (await response.blob()) as never }
      } catch {
        throw new ApiError('The download stopped early. Check your connection and try again.', 0)
      }
    }
    const text = await response.text()
    let body: unknown = undefined
    try {
      body = text ? JSON.parse(text) : undefined
    } catch {
      body = undefined
    }
    if (!response.ok) {
      const code = (body as { code?: string } | undefined)?.code
      throw new ApiError(
        (response.status === 422 && refusedField(body)) ||
          (code && Object.hasOwn(reasons, code) && reasons[code]) ||
          (plain[response.status] ?? wentWrong(response)),
        response.status,
        code,
      )
    }
    const tag = response.headers.get('etag') ?? undefined
    const etag = /^"(\d+)"$/.exec(tag ?? '')
    return { body: body as never, revision: etag ? Number(etag[1]) : undefined, tag }
  }
}
