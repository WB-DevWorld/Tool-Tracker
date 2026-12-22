import { loadState, saveState } from './model.ts'
import { serverStore, type TeamApi } from './serverStore.ts'
import type { State } from './types.ts'

// Where the workspace state lives. The page talks only to a Store, so a
// server-backed implementation can replace browser storage without touching
// the views. The server store follows the /api/v2 contract in
// docs/openapi.json and is used by real-user builds.
export type StoreMode = 'browser' | 'server'
export type Store = {
  mode: StoreMode
  // Read the saved state, or save and return seed() when nothing is stored.
  load(seed: () => State): Promise<State>
  // Write next only when it is exactly one revision ahead of the stored state.
  save(next: State): Promise<void>
  // Team membership, where the store keeps it on a server.
  team?: TeamApi
}

export const browserStore: Store = { mode: 'browser', load: loadState, save: saveState }

let server: Store | undefined
const stores: Record<StoreMode, () => Store> = {
  browser: () => browserStore,
  server: () => (server ??= serverStore()),
}

// Picks the store named by NEXT_PUBLIC_TRACKER_STORE at build time. An empty
// or unknown value keeps browser storage, so a misconfigured build never
// loses access to data already on the device.
export function selectStore(name?: string): Store {
  const key = (name ?? '').trim().toLowerCase()
  return Object.hasOwn(stores, key) ? stores[key as StoreMode]() : browserStore
}
