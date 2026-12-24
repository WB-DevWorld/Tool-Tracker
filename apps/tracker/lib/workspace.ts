import {
  type Entry,
  type Catalog,
  type RecordItem,
  type Subscription,
  type Template,
  shift,
  day,
} from './tracker.ts'
import { type Workspace, type Item, id } from './types.ts'
import { teamSeed, visibleToMember, roleOf } from './team.ts'
import { referenceIds, computedValues } from './fields.ts'
import { sampleCatalog } from './catalog.ts'
import { paymentHistory } from './finance.ts'

export function isolate(c: Catalog, space: Workspace): Catalog {
  return {
    team: space === 'team' ? c.team : undefined,
    entries: c.entries.filter((x) => x.workspace === space),
    templates: c.templates.filter((x) => x.workspace === space),
    collections: c.collections.filter((x) => x.workspace === space),
  }
}
export function scoped(c: Catalog): Catalog {
  return {
    ...c,
    collections: roleOf(c) === 'Supervisor' ? c.collections : c.collections.filter((x) => x.listed),
    entries: c.entries.filter((e) => visibleToMember(c, e)),
  }
}
export function mergeScope(c: Catalog, space: Workspace, part: Catalog): Catalog {
  const merge = <T extends { workspace: Workspace }>(all: T[], own: T[]) => {
    if (own.some((x) => x.workspace !== space)) throw Error('This item belongs to another workspace.')
    return [...own, ...all.filter((x) => x.workspace !== space)]
  }
  return {
    team: space === 'team' ? part.team : c.team,
    entries: merge(c.entries, part.entries),
    templates: merge(c.templates, part.templates),
    collections: merge(c.collections, part.collections),
  }
}
export function pinEvidence<T extends Entry>(row: T, files: Item[], prior?: Entry) {
  const pins: Record<string, string> = {}
  const keys = new Set([...row.attachments, ...(row.kind === 'record' ? referenceIds(row, 'file') : [])])
  for (const key of keys) {
    const f = files.find((f) => f.id === key && f.workspace === row.workspace)
    const version = prior?.pins?.[key] ?? row.pins?.[key] ?? f?.versions[0]?.id
    if (version) pins[key] = version
  }
  return { ...row, pins }
}
export function planProtected(row: Entry) {
  return (
    (row.kind === 'subscription' && paymentHistory(row)) ||
    (row.kind === 'record' && !!row.expenseLedger && paymentHistory(row.expenseLedger))
  )
}
export function linkedHistory(parent: Entry, rows: Entry[]) {
  return rows
    .filter(
      (r): r is RecordItem =>
        r.kind === 'record' &&
        !r.deleted &&
        r.id !== parent.id &&
        r.workspace === parent.workspace &&
        (r.relatedId === parent.id || referenceIds(r, 'link').includes(parent.id)),
    )
    .sort((a, b) =>
      String(b.values.date ?? day(new Date(b.modified))).localeCompare(
        String(a.values.date ?? day(new Date(a.modified))),
      ),
    )
}
export function checkConflict(original: Entry | undefined, current: Entry | undefined) {
  return !!original && (!current || JSON.stringify(original) !== JSON.stringify(current))
}
export function conflictCopy(row: Entry) {
  if (row.kind === 'subscription') throw Error('Reopen the latest subscription to protect its payments.')
  return {
    ...row,
    id: id(),
    name: row.name + ' (conflict copy)',
    collections: [],
    modified: Date.now(),
    ...(row.kind === 'record'
      ? {
          status: 'Draft' as const,
          reviews: [],
          occurrences: [],
          progress: undefined,
          expenseLedger: undefined,
        }
      : {}),
  } as Entry
}
export function reviewCatalog(templates: Template[], files: Item[]): Catalog {
  const c = sampleCatalog(templates)
  c.team = teamSeed()
  c.collections = c.collections.map((x, i) => ({ ...x, listed: i < 2, allowContributions: i < 1 }))
  const t = (key: string) => templates.find((x) => x.id === 'team-' + key)!
  c.entries = c.entries
    .filter((x) => x.workspace !== 'personal')
    .map((x) => {
      if (x.id === 'tteam-0')
        return { ...x, department: 'Product design', departments: ['Product design', 'Marketing'] }
      if (x.kind === 'record' && x.template.id === 'team-service')
        return {
          ...x,
          branch: 'Osu',
          assignee: 'Ama Mensah',
          relatedId: 'asset-04',
          values: computedValues(x.template, { ...x.values, equipment: 'asset-04', next: shift(5) }),
        }
      if (x.kind === 'record' && x.template.id === 'team-expense')
        return {
          ...x,
          branch: 'Osu',
          schedule: {
            date: shift(13),
            source: 'due',
            repeat: 'Monthly' as const,
            lead: 7,
            anchor: Number(shift(13).slice(-2)),
          },
        }
      return x
    })
  const base = {
    workspace: 'team' as const,
    kind: 'record' as const,
    description: '',
    department: 'Operations',
    collections: [],
    attachments: [],
    branch: 'Osu',
    status: 'Complete' as const,
  }
  const a: RecordItem = {
    ...base,
    id: 'asset-04',
    name: 'Studio air conditioner',
    template: t('asset'),
    category: 'Equipment',
    values: { asset: 'AC-04', location: 'Studio 2', serial: 'OSU-404' },
    modified: Date.now() - 30 * 86400000,
  }
  const visit: RecordItem = {
    ...base,
    id: 'service-01',
    name: 'AC filter replacement',
    template: t('service'),
    category: 'Equipment service',
    relatedId: a.id,
    values: computedValues(t('service'), {
      asset: 'AC-04',
      equipment: a.id,
      date: shift(-80),
      technician: 'Kojo Mensah',
      parts: [{ part: 'Filter', qty: '1', cost: '50' }],
      tested: true,
    }),
    modified: Date.now() - 80 * 86400000,
    attachments: ['receipt-04'],
    pins: { 'receipt-04': 'receipt-v1' },
  }
  const domain: RecordItem = {
    ...base,
    id: 'domain-01',
    name: 'Studio domain',
    template: t('domain'),
    category: 'Domain',
    values: { domain: 'studionorth.example', registrar: 'Example Domains', expiry: shift(19) },
    modified: Date.now() - 4 * 86400000,
  }
  c.entries = [...c.entries, a, visit, domain].map((x) => pinEvidence(x, files))
  return c
}
