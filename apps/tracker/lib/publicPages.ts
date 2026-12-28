type Block = { title: string; text: string }
export type Wording = {
  home: {
    title: string
    description: string
    heading: string[]
    intro: string
    action: string
    jobs: Block[]
    steps: { title: string; items: Block[] }
    questions: { title: string; items: Block[] }
  }
  security: {
    title: string
    description: string
    heading: string
    intro: string
    sections: { title: string; points: string[] }[]
  }
}

// Fixed when the tracker is built, and checked then by scripts/wording.mjs.
// Undefined until approved wording exists: the public pages are off.
const source = process.env.NEXT_PUBLIC_PAGE_WORDING
export const wording: Wording | undefined = source ? JSON.parse(source) : undefined

const VIEWS: Record<string, string> = {
  overview: 'Overview',
  tools: 'Tools',
  subscriptions: 'Subscriptions',
  expenses: 'Expenses',
  records: 'Records',
  renewals: 'Renewals',
  calendar: 'Calendar',
  templates: 'Templates',
  insights: 'Insights',
  team: 'Team',
  explore: 'Explore',
  favorites: 'Starred',
  search: 'Search',
  bin: 'Trash',
  collection: 'Collection',
  files: 'Files',
  recent: 'Recent files',
  starred: 'Starred files',
  shared: 'Shared files',
  trash: 'Deleted files',
  s: 'Shared file',
  'collection-preview': 'Shared collection',
}

// The browser tab's title. It never holds what people typed, because titles
// stay in the browser's history.
export function viewTitle(view = '', home = wording?.home.title) {
  if (view === 'welcome') return home ?? 'Tool Tracker'
  return Object.hasOwn(VIEWS, view) ? VIEWS[view] + ' · Tool Tracker' : 'Tool Tracker'
}
