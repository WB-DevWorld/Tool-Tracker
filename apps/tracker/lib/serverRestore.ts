import { moveCancelBy } from './deadlines.ts'
import type { Catalog, Entry, RecordItem, Subscription } from './tracker.ts'
import type { State, Workspace } from './types.ts'

// What a restore from a backup becomes when the workspace lives on the
// server. The server keeps some history for good, so a restore there:
// - moves items that are not in the backup to Trash instead of deleting them;
// - keeps each item's payment history and approvals as they are now, with
//   the due date and status they settled, since those can't be rewound;
// - brings back items that are only in the backup as new items, without
//   their payment or approval history;
// - archives templates that are not in the backup;
// - keeps members, branches, collections and files as they are.
export type RestoreNote = { trashed: number; kept: number; added: number }

const ledgerOf = (x: Entry) =>
  x.kind === 'subscription' ? x.payments : x.kind === 'record' ? (x.expenseLedger?.payments ?? []) : []
const reviewed = (x: Entry) => x.kind === 'record' && !!x.reviews?.length

export function serverRestore(current: State, restored: State, space: Workspace) {
  const at = Date.now()
  const before = current.catalog!
  const after = restored.catalog!
  const mine = <T extends { workspace: Workspace }>(rows: T[]) => rows.filter((x) => x.workspace === space)
  const old = new Map(mine(before.entries).map((x) => [x.id, x]))
  const back = new Set(mine(after.entries).map((x) => x.id))
  const note: RestoreNote = { trashed: 0, kept: 0, added: 0 }
  const entries: Entry[] = mine(after.entries).map((x) => {
    const live = old.get(x.id)
    if (!live) {
      note.added++
      if (x.kind === 'subscription') return { ...x, payments: [] } as Subscription
      if (x.kind === 'record') {
        const { expenseLedger: _, reviews: __, ...rest } = x
        return rest as RecordItem
      }
      return x
    }
    // History that can't be rewound stays, with what it settled.
    if (live.kind === 'subscription' && x.kind === 'subscription' && live.payments.length) {
      note.kept++
      return {
        ...x,
        payments: live.payments,
        renewal: live.renewal,
        anchorDay: live.anchorDay,
        status: live.status,
        cancelBy: moveCancelBy(x.cancelBy, x.renewal, live.renewal),
      }
    }
    if (live.kind === 'record' && x.kind === 'record' && (ledgerOf(live).length || reviewed(live))) {
      note.kept++
      // A record in review or approved can't change at all.
      const state = live.reviews?.at(-1)?.state
      if (state === 'Submitted' || state === 'Approved') return { ...live, deleted: x.deleted, favorite: x.favorite }
      return {
        ...x,
        values: ledgerOf(live).length ? live.values : x.values,
        schedule: ledgerOf(live).length ? live.schedule : x.schedule,
        status: ledgerOf(live).length ? live.status : x.status,
        expenseLedger: live.expenseLedger,
        reviews: live.reviews,
      }
    }
    return x
  })
  for (const x of old.values())
    if (!back.has(x.id)) {
      note.trashed += x.deleted ? 0 : 1
      entries.push({ ...x, deleted: x.deleted ?? at })
    }
  const returning = new Set(mine(after.templates).map((t) => t.id))
  const templates = [
    ...mine(after.templates),
    ...mine(before.templates)
      .filter((t) => !returning.has(t.id))
      .map((t) => ({ ...t, archived: true })),
  ]
  const catalog: Catalog = {
    ...before,
    entries: [...entries, ...before.entries.filter((x) => x.workspace !== space)],
    templates: [...templates, ...before.templates.filter((t) => t.workspace !== space)],
  }
  const state: State = { ...restored, catalog, items: current.items }
  return { state, note }
}
