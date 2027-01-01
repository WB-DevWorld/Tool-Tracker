// Real accounts for the tracker, through the API's Better Auth endpoints on
// the same origin (see scripts/serve.mjs). Browser-only builds keep the
// sample sign-in; accounts turn on with NEXT_PUBLIC_TRACKER_STORE=server.
import { wentWrong } from './api.ts'
import { fetchEarly } from './early.ts'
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

async function call(path: string, body?: object, fetcher: typeof fetch = fetchEarly) {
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
    throw new AccountError((data?.code && messages[data.code]) || wentWrong(response), response.status)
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

// Where an invitation waits until the person is signed in.
export const JOIN_KEY = 'tt03-join'

export async function currentAccount(fetcher?: typeof fetch) {
  return account(await call('get-session', undefined, fetcher))
}

// AccessLobby ends a sign-in that goes unused for a while, and long work on
// one page sends nothing to the server. While the person works, this asks the
// server at most every five minutes, which also renews the sign-in. A page
// nobody touches asks nothing, so an unattended sign-in still ends.
const KEEP_EVERY = 5 * 60_000
const WORKING = ['pointerdown', 'keydown', 'wheel'] as const

export function keepSignedIn(
  check: () => Promise<unknown>,
  page: Pick<EventTarget, 'addEventListener' | 'removeEventListener'> = window,
  now: () => number = Date.now,
) {
  let last = now()
  const used = () => {
    if (now() - last < KEEP_EVERY) return
    last = now()
    // A failure shows when the person saves or reloads.
    check().catch(() => {})
  }
  for (const name of WORKING) page.addEventListener(name, used, { passive: true })
  return () => {
    for (const name of WORKING) page.removeEventListener(name, used)
  }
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

// Which ways in this server offers, and how the signed-in person uses them.
export type SignInOptions = {
  accessLobby: boolean
  passwords: boolean
  web: string | null
  connected: boolean
  hasPassword: boolean
  viaAccessLobby: boolean
}

export async function signInOptions(fetcher?: typeof fetch) {
  return (await call('accesslobby/options', undefined, fetcher)) as unknown as SignInOptions
}

// Pages the browser opens, not requests: AccessLobby shows its own sign-in.
export const accessLobbyPath = (step?: 'create' | 'again' | 'connect') =>
  '/api/auth/accesslobby/sign-in' + (step ? '?' + step + '=1' : '')

// Returns the AccessLobby page that finishes signing out.
export async function signOutEverywhere(fetcher?: typeof fetch) {
  return (await call('accesslobby/sign-out', {}, fetcher)) as unknown as {
    url: string | null
    everywhere: boolean
  }
}

export async function disconnectAccessLobby(fetcher?: typeof fetch) {
  await call('accesslobby/disconnect', {}, fetcher)
}

const refusals: Record<string, string> = {
  denied: 'You don’t have access to Tool Tracker yet. Ask the people who run it.',
  suspended: 'Your AccessLobby account is suspended, so you can’t sign in. Contact AccessLobby.',
  closed: 'Tool Tracker is not taking new members right now.',
  unverified: 'Verify your AccessLobby email to continue, then sign in again.',
  ended: 'Your AccessLobby sign-in ended. Please sign in again.',
  expired: 'That sign-in took too long or was already used. Please try again.',
  cancelled: 'Sign-in was not finished. Nothing was changed.',
  busy: 'Too many attempts. Wait a minute and try again.',
  unavailable: 'AccessLobby can’t be reached right now. Please try again soon.',
  'account-exists':
    'A Tool Tracker account already uses this email. Sign in with your password, then connect AccessLobby in Preferences.',
  'linked-elsewhere': 'That AccessLobby account is already connected to another Tool Tracker account.',
}

// `passwords`: whether this server also takes a Tool Tracker password.
export const refusalMessage = (kind: string, passwords = true) =>
  (kind === 'account-exists' &&
    !passwords &&
    'Another Tool Tracker account already uses this email. Please tell the people who run Tool Tracker.') ||
  (Object.hasOwn(refusals, kind) && refusals[kind]) ||
  'Sign-in with AccessLobby is not set up correctly. Please tell the people who run Tool Tracker.'

// How the person came back from AccessLobby, from the address it left.
export function arrival(search: string): { step: 'sign-in' | 'connect'; result: string } | undefined {
  const query = new URLSearchParams(search)
  for (const step of ['sign-in', 'connect'] as const) {
    const result = query.get(step)
    if (result) return { step, result }
  }
  return undefined
}

// What the page does when the workspace cannot load: a real-user build
// that is signed out goes to the welcome page; anything else is shown.
// `open` is true when a workspace is already on the page: a refresh that has
// to wait then leaves it, and anything being typed, as it is.
export function mayKeepPage(error: unknown, open: boolean) {
  return open && (error as { status?: number })?.status === 429
}
export function loadFailure(error: unknown, accounts: boolean): 'welcome' | string {
  const status = (error as { status?: number })?.status
  if (accounts && status === 401) return 'welcome'
  return error instanceof Error ? error.message : 'The workspace could not load. Reload and try again.'
}
