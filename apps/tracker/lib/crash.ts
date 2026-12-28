// Crashes of the page itself. The server's error log gets the kind of error,
// where in our own files it happened and which part of the app was open: never
// the message, which can hold what people typed, nor the rest of the address.
import { accountsEnabled } from './account.ts'

// One broken page must not flood the log.
const LIMIT = 3

export type Crash = { kind: string; view: string; places: string[] }

// Undefined when none of our files is involved: a browser extension, say.
export function crashOf(error: unknown, at: { origin: string; hash: string }): Crash | undefined {
  if (!(error instanceof Error) || typeof error.stack !== 'string') return
  const { stack, message } = error
  // Chrome starts the stack with the message.
  const start = message ? stack.indexOf(message) : -1
  const places = (start < 0 ? stack : stack.slice(start + message.length)).split('\n').flatMap((line) => {
    // "at name (address:1:2)" in Chrome, "name@address:1:2" elsewhere.
    const [name, rest] = line.split(at.origin + '/', 2)
    const file = /^(_next\/static\/[\w./~-]{1,120}:\d{1,7}:\d{1,7})\)?$/.exec(rest ?? '')?.[1]
    if (!file) return []
    const called = /([\w$.<>]{1,60})(?: \(|@)$/.exec(name)?.[1]
    return called && called !== 'at' ? called + ' ' + file : file
  })
  if (!places.length) return
  const view = at.hash.slice(2).split('/')[0]
  return {
    kind: /^[\w-]{1,60}$/.test(error.name) ? error.name : 'Error',
    view: /^[a-z-]{0,24}$/.test(view) ? view : '',
    places: places.slice(0, 5),
  }
}

export function crashReporter(fetcher: typeof fetch = (...args) => fetch(...args)) {
  const sent = new Map<string, Promise<string | undefined>>()
  // The number to show, or undefined when the crash was not written down.
  return (error: unknown): Promise<string | undefined> => {
    const crash = crashOf(error, location)
    if (!crash) return Promise.resolve(undefined)
    const body = JSON.stringify(crash)
    const known = sent.get(body)
    if (known) return known
    if (sent.size >= LIMIT) return Promise.resolve(undefined)
    const number = fetcher('/api/v2/browser-errors', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body,
    }).then(
      (response) => (response.ok ? (response.headers.get('x-error-number') ?? undefined) : undefined),
      () => undefined,
    )
    sent.set(body, number)
    return number
  }
}

const send = crashReporter()
// The demonstration has no server to tell.
export const reportCrash: typeof send = (error) =>
  accountsEnabled() ? send(error) : Promise.resolve(undefined)

// Errors that leave the page standing, such as a button that does nothing.
export function watchCrashes(page: Pick<EventTarget, 'addEventListener' | 'removeEventListener'> = window) {
  const failed = (event: Event) => {
    const error =
      event.type === 'error' ? (event as ErrorEvent).error : (event as PromiseRejectionEvent).reason
    // An answer from the server: it has written down its own failures.
    if (typeof (error as { status?: unknown } | undefined)?.status !== 'number') void reportCrash(error)
  }
  page.addEventListener('error', failed)
  page.addEventListener('unhandledrejection', failed)
  return () => {
    page.removeEventListener('error', failed)
    page.removeEventListener('unhandledrejection', failed)
  }
}
