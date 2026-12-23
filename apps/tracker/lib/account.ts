// Real accounts for the tracker, through the API's Better Auth endpoints on
// the same origin (see scripts/serve.mjs). Browser-only builds keep the
// sample sign-in; accounts turn on with NEXT_PUBLIC_TRACKER_STORE=server.
import type { Member } from './team.ts'

export type Account = { id: string; name: string; email: string }

export function accountsEnabled(name = process.env.NEXT_PUBLIC_TRACKER_STORE) {
  return (name ?? '').trim().toLowerCase() === 'server'
}

export class AccountError extends Error {
  readonly status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

const messages: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'That email and password do not match an account.',
  USER_ALREADY_EXISTS: 'An account with that email already exists. Sign in instead.',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'An account with that email already exists. Sign in instead.',
  PASSWORD_TOO_SHORT: 'Use a password of at least 8 characters.',
  PASSWORD_TOO_LONG: 'Use a password of at most 128 characters.',
  INVALID_EMAIL: 'Enter a valid email address.',
}

async function call(path: string, body?: object, fetcher: typeof fetch = fetch) {
  let response: Response
  try {
    response = await fetcher('/api/auth/' + path, {
      method: body ? 'POST' : 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new AccountError('Tool Tracker is unreachable. Check your connection and try again.', 0)
  }
  const text = await response.text()
  let data: { code?: string; message?: string; user?: Account } | null = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = null
  }
  if (!response.ok) {
    if (response.status === 429)
      throw new AccountError('Too many attempts. Wait a minute and try again.', 429)
    throw new AccountError(
      (data?.code && messages[data.code]) || 'Something went wrong. Please try again.',
      response.status,
    )
  }
  return data
}

const account = (data: { user?: Account } | null): Account | undefined =>
  data?.user ? { id: data.user.id, name: data.user.name, email: data.user.email } : undefined

// How a signed-in person appears when no team lists them: in their personal
// workspace, and before they set up or join a team.
export const accountMember = (user?: Account): Member => ({
  id: user?.id ?? '',
  name: user?.name.trim() || 'Your account',
  email: user?.email ?? '',
  role: 'Supervisor',
  department: '',
  branch: '',
  state: 'Active',
})

export async function currentAccount(fetcher?: typeof fetch) {
  return account(await call('get-session', undefined, fetcher))
}

export async function signIn(email: string, password: string, fetcher?: typeof fetch) {
  const user = account(await call('sign-in/email', { email: email.trim(), password }, fetcher))
  if (!user) throw new AccountError('Something went wrong. Please try again.', 500)
  return user
}

export async function signUp(name: string, email: string, password: string, fetcher?: typeof fetch) {
  if (!name.trim()) throw new AccountError('Enter your name.', 400)
  if (password.length < 8) throw new AccountError(messages.PASSWORD_TOO_SHORT, 400)
  const user = account(
    await call('sign-up/email', { name: name.trim(), email: email.trim(), password }, fetcher),
  )
  if (!user) throw new AccountError('Something went wrong. Please try again.', 500)
  return user
}

export async function signOut(fetcher?: typeof fetch) {
  await call('sign-out', {}, fetcher)
}

// What the page does when the workspace cannot load: a real-user build
// that is signed out goes to the welcome page; anything else is shown.
export function loadFailure(error: unknown, accounts: boolean): 'welcome' | string {
  const status = (error as { status?: number })?.status
  if (accounts && status === 401) return 'welcome'
  return error instanceof Error ? error.message : 'The workspace could not load. Reload and try again.'
}
