import { loadState, saveState } from './model.ts'
import { serverStore, type CollectionComments, type TeamApi } from './serverStore.ts'
import type { State } from './types.ts'
import { browserReminderEmails, type ReminderEmails } from './reminderEmails.ts'
import type { Drafts } from './drafts.ts'
import type { Attachments } from './attachments.ts'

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
  // Email reminder choices, where the store keeps them on a server.
  reminders?: ReminderEmails
  // Fill from text, which needs the server.
  drafts?: Drafts
  // Comments on team collections, which need the server.
  comments?: CollectionComments
  // Files on items, which the server keeps in DonLoft.
  attachments?: Attachments
  // The id an item has after the next page load. One made here keeps its first
  // id until then.
  lastingId?: (id: string) => string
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

// Email reminder choices: the server's in real-user builds, this browser's
// in demo builds (where nothing is emailed).
export function reminderEmails(name = process.env.NEXT_PUBLIC_TRACKER_STORE): ReminderEmails {
  return selectStore(name).reminders ?? browserReminderEmails(globalThis.localStorage)
}

export function lastingId(id: string, name = process.env.NEXT_PUBLIC_TRACKER_STORE): string {
  return selectStore(name).lastingId?.(id) ?? id
}

// Fill from text: only in real-user builds.
export function drafts(name = process.env.NEXT_PUBLIC_TRACKER_STORE): Drafts | undefined {
  return selectStore(name).drafts
}

// Collection comments: only in real-user builds.
export function collectionComments(name = process.env.NEXT_PUBLIC_TRACKER_STORE): CollectionComments | undefined {
  return selectStore(name).comments
}

// Files on items: only in real-user builds. Demo builds keep sample files in
// the browser's own state.
export function attachments(name = process.env.NEXT_PUBLIC_TRACKER_STORE): Attachments | undefined {
  return selectStore(name).attachments
}
