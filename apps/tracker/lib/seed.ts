import type { Item, State, Tint, Version, Workspace } from './types'
import size from './assets.json'
import { ROOT } from './types'
export const spaces = { team: 'Studio North', personal: 'Personal' }
export const colors: Record<Tint, [string, string, string]> = {
  blue: ['#4faaff', '#2089fc', '#1473de'],
  violet: ['#b6a0ff', '#9374f8', '#8256e2'],
  orange: ['#ffc566', '#ff9d36', '#e88016'],
  teal: ['#52dcb4', '#1abb9a', '#129b87'],
  rose: ['#ff91b0', '#ee5788', '#d42f6b'],
}
const mime: Record<string, string> = {
  pdf: 'application/pdf',
  csv: 'text/csv',
  txt: 'text/plain',
  jpg: 'image/jpeg',
  mp4: 'video/mp4',
}
export const photo = (person: string) => '/samples/' + person + '.jpg'
export function seed(): State {
  const items: Item[] = []
  const now = Date.now()
  const ago = (hours: number) => now - hours * 3600000
  const version = (file: string, hours: number): Version => ({
    id: 'v-' + file + '-' + hours,
    at: ago(hours),
    url: '/samples/' + file,
    type: mime[file.split('.').pop()!],
    size: (size as Record<string, number>)[file] || 0,
  })
  function sample(
    key: string,
    name: string,
    source: string,
    age: number,
    parent: string = ROOT,
    props: Partial<Item> = {},
    workspace: Workspace = 'team',
  ) {
    const dir = source in colors
    const row: Item = {
      id: key,
      name,
      parent,
      workspace,
      modified: ago(age),
      grants: [],
      versions: dir ? [] : [version(source, age)],
      ...(dir ? { tint: source as Tint } : {}),
      ...props,
    }
    items.push(row)
    return row
  }
  const shared = (...names: string[]) =>
    names.map((n, i) => ({
      email: n + '@example.com',
      role: i ? ('Viewer' as const) : ('Editor' as const),
    }))
  sample('design', 'Design files', 'blue', 4, ROOT, { favorite: true })
  sample('project', 'Receipts', 'teal', 20, ROOT, { favorite: true })
  const receipt = sample('receipt-04', 'AC-04 service receipt.txt', 'notes.txt', 48, 'project')
  receipt.versions = [2, 1].map((n) => {
    const blob = new Blob(
      [
        'Studio North · Example receipt\nAC-04 · Studio 2 · Osu\nFilter replacement · 1 × GHS 50.00\nTotal paid · GHS 50.00\n' +
          (n === 2 ? 'Revision 2 · Added service reference OSU-404.' : 'Revision 1 · Original receipt.'),
      ],
      { type: 'text/plain' },
    )
    return {
      id: 'receipt-v' + n,
      at: ago(n === 2 ? 48 : 80 * 24),
      size: blob.size,
      type: blob.type,
      blob,
    }
  })
  sample('identity', 'Forma Guide.pdf', 'forma.pdf', 1, ROOT, {
    grants: shared('ama', 'alex'),
    opened: ago(2),
    tags: ['Identity', 'Forma'],
  }).versions.push(version('guide.pdf', 109))
  sample('motion', 'Fluid Motion.mp4', 'flow.mp4', 3, ROOT, {
    opened: ago(1),
    tags: ['motion', 'animation'],
  })
  sample('room', 'Studio Interior.jpg', 'studio.jpg', 6, ROOT, { opened: ago(4) })
  sample('finance', 'Q4 Budget.pdf', 'budget.pdf', 23, 'project', { grants: shared('mia') })
  sample('product', 'Product Study.jpg', 'bottles.jpg', 52, ROOT, { owner: 'Ben Adams' })
  sample('expenses', 'Campaign Costs.csv', 'expenses.csv', 90)
  sample('notes', 'Review Notes.txt', 'notes.txt', 120)
  sample('guide', 'Studio Playbook.pdf', 'guide.pdf', 41, 'design')
  sample('old', 'Previous brief.txt', 'notes.txt', 118, ROOT, { deleted: ago(68) })
  sample('trips', 'Travel', 'teal', 15, ROOT, { favorite: true }, 'personal')
  sample('list', 'Packing list.txt', 'packing.txt', 2, 'trips', {}, 'personal')
  return {
    revision: 0,
    items,
    events: [
      { action: 'Added a service log for the studio', at: ago(6), workspace: 'team' as const },
      { action: 'Added a revision to Forma Guide.pdf', at: ago(1), workspace: 'team' as const },
      { action: 'Added Figma to Design stack', at: ago(0.3), workspace: 'team' as const },
    ].reverse(),
  }
}
