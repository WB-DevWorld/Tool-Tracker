import { accountsEnabled } from './account.ts'

// Parts of v0.3 that are still browser-only demonstrations. Builds for real
// users (NEXT_PUBLIC_TRACKER_STORE=server) leave them out until each has a
// server behind it: file storage needs a file host, and the ecosystem
// connections need those services to exist.
export function features(name = process.env.NEXT_PUBLIC_TRACKER_STORE) {
  const demo = !accountsEnabled(name)
  return { files: demo, connections: demo, demo }
}
export const enabled = features()
