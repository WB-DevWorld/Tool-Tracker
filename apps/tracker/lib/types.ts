export type Workspace = 'team' | 'personal'
export type Tint = 'blue' | 'violet' | 'orange' | 'teal' | 'rose'
export type Version = {
  id: string
  at: number
  type: string
  size: number
  blob?: Blob
  url?: string
  note?: string
}
export type Grant = { email: string; role: 'Viewer' | 'Editor' }
export type Share = { key: string; version: string; expires: number; download: boolean }
export type Item = {
  id: string
  name: string
  parent: string
  workspace: Workspace
  modified: number
  opened?: number
  favorite?: boolean
  deleted?: number
  tint?: Tint
  versions: Version[]
  grants: Grant[]
  link?: Share
  owner?: string
  tags?: string[]
  comments?: { message: string; at: number }[]
}
export type Log = { action: string; at: number; workspace: Workspace }
export type State = {
  catalog?: import('./tracker.ts').Catalog
  items: Item[]
  events: Log[]
  revision: number
}
export const ROOT = 'root'
export const LIMIT = 128 * 1024 * 1024
export const MAX_FILE = 32 * 1024 * 1024
export const id = () => crypto.randomUUID()
export const folder = (x: Item) => !!x.tint
export const current = (x: Item) => x.versions[0] as Version | undefined
export const bytes = (n: number) =>
  n < 1024 ? n + ' B' : n < 1048576 ? +(n / 1024).toFixed(1) + ' KB' : +(n / 1048576).toFixed(1) + ' MB'
export const when = (n: number) =>
  new Date(n).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
export type Update = (patch: Partial<Item>, action: string) => Promise<boolean>
