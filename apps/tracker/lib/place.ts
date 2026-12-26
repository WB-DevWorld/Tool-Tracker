// Where someone is: the list as they left it, and the item they have open.
// The browser keeps a small note with each page in its history, so Back and a
// refresh lead to the same place. What a list looked like is kept for this tab
// only, under the note's number.
import { useEffect, useState } from 'react'
import type { Workspace } from './types.ts'

type Note = {
  // The workspace and address the note belongs to. A copied note is ignored.
  at: string
  n: string
  item?: string
  // The open item was closed here. The page before this one is the same list.
  closed?: boolean
}
const KEY = 'tt03-places'
const LIMIT = 40
type Kept = Record<string, Record<string, unknown>>

const address = (w: Workspace) => w + ':' + location.hash
export function noteHere(w: Workspace): Note | undefined {
  if (typeof window === 'undefined') return
  const note = history.state?.place as Note | undefined
  return note?.at === address(w) ? note : undefined
}
function write(note: Note, push = false) {
  const state = { ...history.state, place: note }
  if (push) history.pushState(state, '')
  else history.replaceState(state, '')
  return note
}
// On a page load Next.js replaces the note in the history as it starts. It is
// read before that and put back once the page is up.
const found = typeof window === 'undefined' ? undefined : (history.state?.place as Note | undefined)
export function resumePlace() {
  if (found && !history.state?.place) write(found)
}
function here(w: Workspace) {
  return noteHere(w) ?? write({ at: address(w), n: Date.now().toString(36) + Math.random().toString(36).slice(2, 6) })
}

function all(): Kept {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? '{}')
  } catch {
    return {}
  }
}
export function kept<T>(w: Workspace, part: string): T | undefined {
  const note = noteHere(w)
  return note && (all()[note.n]?.[part] as T | undefined)
}
export function keep(w: Workspace, part: string, value: unknown) {
  const { n } = here(w)
  const { [n]: old, ...rest } = all()
  // The newest comes last; the oldest make room.
  const pages = [...Object.entries(rest), [n, { ...old, [part]: value }]].slice(-LIMIT)
  try {
    sessionStorage.setItem(KEY, JSON.stringify(Object.fromEntries(pages)))
  } catch {
    // Without room the list opens fresh.
  }
}
export const forgetPlaces = () => sessionStorage.removeItem(KEY)

// Opening an item adds a step, so Back closes it and stays on the list.
export function itemOpened(w: Workspace, item: string) {
  const note = here(w)
  if (note.item === item) return
  write({ at: note.at, n: note.n, item }, !note.item && !note.closed)
}
export function itemClosed(w: Workspace) {
  const note = noteHere(w)
  if (note?.item) write({ at: note.at, n: note.n, closed: true })
}
// Someone who chose to stay with unsaved changes gets their step back.
export const stayAt = (note: Note) => write(note, true)

// Like useState, and remembered for this page.
export function useKept<T>(w: Workspace, part: string, start: T | (() => T)) {
  const pair = useState<T>(() => kept<T>(w, part) ?? (start instanceof Function ? start() : start))
  useEffect(() => keep(w, part, pair[0]), [pair[0]])
  return pair
}
