import { accountsEnabled } from './account.ts'

// Real-user builds (NEXT_PUBLIC_TRACKER_STORE=server) show a part of v0.3
// only once it saves to the server, so nothing real users enter is kept
// only in their browser. Demo builds show everything, as before.
// Add a view or entry kind here when its server side lands.
const LIVE_VIEWS = [
  'overview',
  'tools',
  'subscriptions',
  'records',
  'templates',
  'expenses',
  'renewals',
  'calendar',
  'insights',
  'favorites',
  'bin',
  'search',
  'team',
  'explore',
  'collection',
]
const LIVE_KINDS = ['tool', 'subscription', 'record']

export function features(name = process.env.NEXT_PUBLIC_TRACKER_STORE) {
  const demo = !accountsEnabled(name)
  return {
    demo,
    files: demo,
    connections: demo,
    collections: true,
    // Read-only links for collections; they reach the server next.
    sharing: demo,
    teamWorkspace: true,
    backup: true,
    view: (key: string) => demo || LIVE_VIEWS.includes(key),
    kind: (kind: string) => demo || LIVE_KINDS.includes(kind),
  }
}
export const enabled = features()
