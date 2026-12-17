import { paymentTotal } from './finance.ts'
import {
  day,
  shift,
  type Entry,
  type Tool,
  type Subscription,
  type Template,
  type Collection,
  type Catalog,
  type Payment,
  type Values,
  type Money,
} from './tracker.ts'
import type { Workspace } from './types.ts'
const products = [
  ['Figma', 'Design', 'Product design', 'figma.com', 'Professional', 680, 3, 4],
  ['Notion', 'Productivity', 'Operations', 'notion.com', 'Plus', 460, 7, 4],
  ['Slack', 'Communication', 'Operations', 'slack.com', 'Pro', 570, 12, 8],
  ['GitHub', 'Development', 'Engineering', 'github.com', 'Team', 240, 18, 5],
  ['Google Workspace', 'Productivity', 'Operations', 'workspace.google.com', 'Business', 820, 21, 10],
  ['Adobe Creative Cloud', 'Design', 'Product design', 'adobe.com', 'Creative Cloud', 7020, 49, 1],
  ['Canva', 'Design', 'Marketing', 'canva.com', 'Teams', 295, 26, 2],
  ['Zoom', 'Communication', 'Operations', 'zoom.us', 'Pro', 210, 24, 1],
  ['Dropbox', 'Storage', 'Operations', 'dropbox.com', 'Essentials', 180, 27, 1],
  ['Linear', 'Project management', 'Engineering', 'linear.app', 'Basic', 3220, 89, 4],
  ['Vercel', 'Infrastructure', 'Engineering', 'vercel.com', 'Pro', 350, 17, 1],
  ['Trello', 'Project management', 'Marketing', 'trello.com', 'Free', 0, 0, 1],
  ['Microsoft 365', 'Productivity', 'Operations', 'microsoft.com', 'Standard', 0, 0, 1],
  ['Spotify', 'Music', 'Personal', 'spotify.com', 'Premium', 65, 6, 1],
] as const
export function brandKey(name: string) {
  const match = [
    'figma',
    'notion',
    'slack',
    'github',
    'google',
    'adobe',
    'canva',
    'zoom',
    'dropbox',
    'linear',
    'vercel',
    'trello',
    'microsoft',
    'spotify',
  ].find((k) => name.toLowerCase() === k || name.toLowerCase().startsWith(k + ' '))
  return match
}
export const palette = ['#5278f9', '#9667ee', '#16ae8c', '#f29a39', '#e95e89', '#637386']
export function sampleCatalog(templates: Template[]): Catalog {
  const entries: Entry[] = []
  const collections: Collection[] = ['Design stack', 'Development', 'Marketing'].map((name, i) => ({
    id: 'c' + i,
    name,
    color: palette[i],
    workspace: 'team',
  }))
  const now = Date.now()
  products.forEach(([name, category, department, url, plan, cost, offset, seats], i) => {
    const workspace: Workspace = i === 13 ? 'personal' : 'team'
    const origin = workspace + '-' + i
    const modified = now - (i + 1) * 3600000
    const group =
      department === 'Product design'
        ? ['c0']
        : department === 'Engineering'
          ? ['c1']
          : department === 'Marketing'
            ? ['c2']
            : []
    const tool: Tool = {
      kind: 'tool',
      id: 't' + origin,
      workspace,
      name,
      category,
      department,
      website: 'https://' + url,
      modified,
      collections: group,
      description:
        [
          'Interface design, prototypes and shared component libraries.',
          'Project briefs, internal notes and the team handbook.',
          'Daily team communication and project channels.',
          'Source control and code review.',
          'Email, calendars and shared documents.',
        ][i] || '',
      favorite: i === 0 || i === 3,
      access: cost ? 'Subscription' : i === 12 ? 'Licensed' : 'Free',
      status: 'Active',
      attachments: i === 0 ? ['identity'] : [],
    }
    entries.push(tool)
    if (!cost) return
    const yearly = i === 5 || i === 9
    const payments: Payment[] = []
    for (let m = 11; m >= 0; m--) {
      if (
        yearly ||
        (m > 5 && i >= 7) ||
        (m === 0 && i > 2 && i !== 6 && i !== 7) ||
        (i >= 7 && m >= 4) ||
        (i === 8 && m > 1)
      )
        continue
      const d = new Date()
      d.setDate(1)
      d.setMonth(d.getMonth() - m)
      const n = m === 0 ? Math.min(new Date().getDate(), i + 1) : i + 1
      d.setDate(n)
      const factor =
        workspace === 'personal'
          ? 1
          : [1, 1, 0.82, 1.03, 0.85, 0.72, 0.79, 0.71, 0.75, 0.51, 0.65, 0.6][m]
      payments.push({
        id: origin + 'p' + m,
        amount: Math.round(cost * factor),
        currency: 'GHS',
        date: day(d),
        note: 'Sample payment',
      })
    }
    const { website, access, ...base } = tool
    const s: Subscription = {
      ...base,
      collections: [...tool.collections],
      id: 's' + origin,
      kind: 'subscription',
      description: '',
      attachments: i === 1 ? ['finance'] : [],
      favorite: false,
      toolId: tool.id,
      cycle: yearly ? 'Yearly' : 'Monthly',
      seats,
      plan,
      currency: 'GHS',
      cost,
      renewal: shift(offset),
      status: i === 10 ? 'Paused' : 'Active',
      payments,
      modified: modified - 1800000,
    }
    entries.push(s)
  })
  const add = (
    wid: Workspace,
    index: number,
    name: string,
    department: string,
    values: Values,
    attachments: string[] = [],
  ) => {
    const template = templates.filter((t) => t.workspace === wid)[index]
    entries.push({
      id: 'log' + entries.length,
      workspace: wid,
      template,
      kind: 'record',
      status: 'Complete',
      name,
      description: '',
      modified: now - entries.length * 360000,
      department,
      category: template.name,
      collections: [],
      values,
      attachments,
    })
  }
  add(
    'team',
    0,
    'Studio AC maintenance',
    'Operations',
    {
      asset: 'AC-04',
      date: shift(-8),
      technician: 'Kojo Mensah',
      next: shift(85),
      parts: [
        { part: 'Air filter', qty: '2', cost: '45' },
        { part: 'Drain hose', qty: '1', cost: '80' },
      ],
      tested: true,
    },
    ['room'],
  )
  add(
    'team',
    1,
    'Office electricity',
    'Finance',
    {
      date: shift(-4),
      basis: 'Estimate',
      amount: '750',
      currency: 'GHS',
      vendor: 'Utility provider',
      due: shift(13),
    },
    ['expenses'],
  )
  add(
    'team',
    2,
    'Camera kit handover',
    'Marketing',
    {
      date: shift(-3),
      subject: 'Camera 02',
      notes: 'Camera, lens and two batteries returned to the studio.',
      followUp: false,
    },
    ['notes'],
  )
  add('personal', 2, 'Home internet installation', 'Personal', {
    date: shift(-7),
    subject: 'Home office',
    notes: 'Router installed and connection verified.',
    followUp: false,
  })
  return { entries, templates, collections }
}
export function activeSubs(rows: Entry[]) {
  return rows
    .filter((x): x is Subscription => x.kind === 'subscription' && x.status === 'Active' && !x.deleted)
    .sort((a, b) => a.renewal.localeCompare(b.renewal))
}
export function pastMonths(rows: Entry[], length: number, currency: Money) {
  return Array.from({ length }, (_, i) => {
    const d = new Date()
    d.setDate(1)
    d.setMonth(d.getMonth() - length + 1 + i)
    const period = day(d).slice(0, 7)
    const payments = rows.flatMap((x) =>
      x.kind === 'subscription'
        ? x.payments
            .filter((p) => p.date.startsWith(period) && (p.currency || x.currency) === currency)
            .map((p) => ({ ...p, amount: paymentTotal(x, p), name: p.planName || x.name }))
        : [],
    )
    return {
      period,
      label: d.toLocaleDateString('en-GB', { month: 'short' }),
      amount: payments.reduce((n, p) => n + p.amount, 0),
      payments,
    }
  })
}
export function recordText(x: Entry) {
  const extra =
    x.kind === 'record'
      ? [x.template.name, ...x.template.fields.map((f) => f.label), JSON.stringify(x.values)]
      : x.kind === 'tool'
        ? [x.website, x.access]
        : [x.plan, x.currency, x.renewal]
  return [
    x.name,
    x.description,
    x.department,
    ...(x.departments ?? []),
    x.assignee,
    x.branch,
    x.category,
    x.status,
    ...extra,
  ]
    .join(' ')
    .toLowerCase()
}
export function collectionPublic(catalog: Catalog, key: string) {
  const collection = catalog.collections.find((x) => x.shared && x.shareId === key)
  if (!collection || !key) return
  const rows = catalog.entries.filter(
    (x) =>
      !x.deleted &&
      x.workspace === collection.workspace &&
      x.kind === 'tool' &&
      x.collections.includes(collection.id),
  )
  return { name: collection.name, tools: rows.map((x) => ({ name: x.name, category: x.category })) }
}
