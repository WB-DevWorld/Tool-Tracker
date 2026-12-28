import { type Fetcher, client } from './api.ts'

// Deleting an account: the person asks, everything keeps working until the
// day named here, and they can change their mind until then.
export type AccountDeletion = {
  days: number
  // False until the people who run Tool Tracker switch removing on.
  removing: boolean
  request: { requestedAt: string; removeAfter: string } | null
  // Teams that need another supervisor before the account can go.
  handOver: { id: string; name: string }[]
}

const send = async (method: string, fetcher?: Fetcher) =>
  (await client(fetcher)<AccountDeletion>('me/deletion', { method })).body
export const deletionStatus = (fetcher?: Fetcher) => send('GET', fetcher)
export const askDeletion = (fetcher?: Fetcher) => send('PUT', fetcher)
export const withdrawDeletion = (fetcher?: Fetcher) => send('DELETE', fetcher)

const DAY = 86_400_000
export const deletionDay = (at: string | number) =>
  new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

const teams = (names: string[]) =>
  names.length < 2 ? names.join() : names.slice(0, -1).join(', ') + ' and ' + names.at(-1)

// What has to happen first, if anything.
export const handOverText = ({ handOver }: AccountDeletion) =>
  handOver.length
    ? 'You are the only supervisor of ' +
      teams(handOver.map((team) => team.name)) +
      '. Make someone else a supervisor under Team first.'
    : ''

// What the person is told before they ask. It never promises a day while
// removing is switched off.
export function warningText({ days, removing }: AccountDeletion, now = Date.now()) {
  return removing
    ? 'Your account will be deleted on ' +
        deletionDay(now + days * DAY) +
        '. Until then everything works and you can change your mind. After that it can’t be undone.'
    : 'Tool Tracker does not delete accounts by itself yet. You can ask now. Your account stays for at least ' +
        days +
        (days === 1 ? ' day' : ' days') +
        ', and until deleting is switched on. You can change your mind until then.'
}

// Where a request stands.
export function pendingText({ request, removing, handOver }: AccountDeletion) {
  if (!request) return ''
  if (handOver.length) return 'You asked to delete your account. It is waiting for you.'
  return removing
    ? 'Your account will be deleted on ' + deletionDay(request.removeAfter) + '.'
    : 'You asked to delete your account. It will not go before ' +
        deletionDay(request.removeAfter) +
        ', or before deleting is switched on.'
}
