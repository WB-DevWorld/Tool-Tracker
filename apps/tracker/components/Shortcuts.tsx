import { useState } from 'react'
import {
  BrainCircuit,
  Code2,
  PenTool,
  ListChecks,
  Store,
  BriefcaseBusiness,
  MessagesSquare,
  Shapes,
  LayoutGrid,
  Check,
  X,
  ArchiveRestore,
} from 'lucide-react'
import { Modal } from './Kit'
import type { Entry } from '../lib/tracker'
import { applyQuery, type Query } from '../lib/views'

const systemCategories = [
  ['AI', BrainCircuit],
  ['Development', Code2],
  ['Design', PenTool],
  ['Productivity', ListChecks],
  ['E-commerce', Store],
  ['Business', BriefcaseBusiness],
  ['Communication', MessagesSquare],
  ['Other', Shapes],
] as const
type Base = { rows: Entry[]; query: Query }
export function ToolShortcuts({
  rows,
  query,
  change,
  categories,
}: Base & { change: (q: Query) => void; categories: () => void }) {
  const all = applyQuery(rows, { ...query, access: undefined })
  return (
    <div className="scuts">
      <div className="scuts-types" role="group" aria-label="Tool access">
        {['', 'Free', 'Subscription', 'Licensed'].map((type) => (
          <button
            key={type}
            aria-pressed={(query.access || '') === type}
            onClick={() => change({ ...query, access: type || undefined })}
          >
            {type || 'All tools'}{' '}
            <span>
              {type ? all.filter((x) => x.kind === 'tool' && x.access === type).length : all.length}
            </span>
          </button>
        ))}
      </div>
      <div className="row">
        <button className="btn" onClick={categories}>
          <LayoutGrid /> {query.category || 'Categories'}
        </button>
        {query.category && (
          <button
            className="icon-btn"
            aria-label="Clear category"
            onClick={() => change({ ...query, category: undefined })}
          >
            <X size={17} />
          </button>
        )}
      </div>
    </div>
  )
}
export function CategoryPicker({
  rows,
  query,
  choose,
  close,
}: Base & { choose: (name?: string) => void; close: () => void }) {
  const others = [
    ...new Set(
      rows.map((x) => x.category).filter((x) => x && !systemCategories.some((c) => c[0] === x)),
    ),
  ].sort()
  const filtered = applyQuery(rows, { ...query, category: undefined })
  const all = [...systemCategories, ...others.map((k) => [k, Shapes] as const)]
  return (
    <Modal title="Tool categories" close={close} styleName="cat-dialog">
      <p>
        Counts reflect the other filters in this view. Choose a category to see its tools or add the
        first one.
      </p>
      <div className="cat-choices">
        {all.map(([name, Glyph]) => (
          <button key={name} aria-pressed={query.category === name} onClick={() => choose(name)}>
            <Glyph size={19} />
            <span>{name}</span>
            <strong>{filtered.filter((x) => x.category === name).length}</strong>
          </button>
        ))}
      </div>
      <footer>
        <button className="btn" onClick={() => choose()}>
          All categories
        </button>
      </footer>
    </Modal>
  )
}
export function ResetDemo({
  close,
  reset,
  backup,
}: {
  close: () => void
  reset: () => Promise<void>
  backup: () => void
}) {
  const [checked, allow] = useState(false),
    [busy, setBusy] = useState(false),
    [error, warn] = useState('')
  return (
    <Modal title="Reset Studio North?" close={close}>
      <p>
        Replace all Studio North entries, payment history, files, members and custom templates with fresh
        examples. Personal data, appearance and saved views stay on this device.
      </p>
      <p>
        To keep a copy, download a workspace backup before you reset. An undo option is available until
        the next workspace change or reload.
      </p>
      <button className="btn" onClick={backup}>
        <ArchiveRestore />
        Back up first
      </button>
      <label className="row confirm-reset">
        <input type="checkbox" checked={checked} onChange={(e) => allow(e.target.checked)} />
        Replace my Studio North data
      </label>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <footer>
        <button className="btn" onClick={close}>
          Cancel
        </button>
        <button
          className="btn danger primary"
          disabled={!checked || busy}
          onClick={() => {
            setBusy(true)
            reset().catch((e) => {
              warn(e.message)
              setBusy(false)
            })
          }}
        >
          <Check />
          Reset demo
        </button>
      </footer>
    </Modal>
  )
}
