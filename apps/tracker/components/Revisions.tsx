'use client'

import { useState } from 'react'
import { Columns2, Paperclip } from 'lucide-react'
import type { Entry } from '../lib/tracker'
import type { Item } from '../lib/types'
import { revisionLines, stepName, type Revision, type RevisionCell } from '../lib/revisions'

type Props = {
  versions: Revision[]
  entries: Entry[]
  files: Item[]
  showFile?: (file: Item, version?: string) => void
}
function VersionMeta({ version }: { version: Revision }) {
  const submitted = version.submission
  return (
    <div className="rv-meta">
      <strong>{version.title}</strong>
      {submitted ? (
        <>
          <span>
            {submitted.by} ·{' '}
            {new Date(submitted.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}
          </span>
          {submitted.note && <span className="rv-note">{submitted.note}</span>}
          {version.decisions.length ? (
            version.decisions.map((event, i) => (
              <span key={i}>
                <b>
                  {stepName(event.state)} · {event.by}
                </b>
                {event.note && <span className="rv-note">{event.note}</span>}
              </span>
            ))
          ) : (
            <span>In review</span>
          )}
        </>
      ) : (
        <span>Saved changes since return</span>
      )}
    </div>
  )
}

function Cell({
  cell,
  title,
  showFile,
}: {
  cell?: RevisionCell
  title: string
  showFile?: Props['showFile']
}) {
  const evidence = cell?.evidence
  return (
    <div className="rv-cell">
      <span className="rv-column-name">{title}</span>
      {evidence && showFile ? (
        <button
          type="button"
          className="text-btn"
          onClick={() => showFile(evidence.file, evidence.version)}
        >
          <Paperclip size={14} /> {cell.value}
        </button>
      ) : (
        cell?.value || '—'
      )}
    </div>
  )
}

export function Revisions({ versions, entries, files, showFile }: Props) {
  const [later, selectLater] = useState(versions.length - 1)
  const [earlier, selectEarlier] = useState(versions.length - 2)
  const [only, filter] = useState(true)
  const right = versions[later],
    left = versions[earlier]
  if (!right) return null
  const lines = revisionLines(left?.snapshot, right.snapshot, entries, files)
  const changes = lines.filter((line) => line.change)
  const list = left && only ? changes : lines
  const count = changes.length + ' ' + (changes.length === 1 ? 'change' : 'changes')
  return (
    <details className="rv-panel">
      <summary>
        <Columns2 size={17} aria-hidden="true" />
        {left ? 'Compare versions' : 'View submission'}
        <span>{left ? count : right.title}</span>
      </summary>
      <div className="rv-interior">
        {versions.length > 1 && (
          <div className="rv-grid rv-controls">
            <label className="label">
              Compare with
              <select
                className="input"
                value={earlier}
                disabled={later === 0}
                onChange={(e) => selectEarlier(Number(e.target.value))}
              >
                <option value={-1}>Single version</option>
                {versions.slice(0, later).map((v, i) => (
                  <option key={i} value={i}>
                    {v.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="label">
              Viewing
              <select
                className="input"
                value={later}
                onChange={(e) => {
                  const next = Number(e.target.value)
                  selectLater(next)
                  if (earlier >= next || later === 0) selectEarlier(next - 1)
                }}
              >
                {versions.map((v, i) => (
                  <option key={i} value={i}>
                    {v.title}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        <div className={'rv-grid' + (left ? '' : ' rv-single')}>
          {left && <VersionMeta version={left} />}
          <VersionMeta version={right} />
        </div>
        {left && (
          <div className="rv-filter">
            <span aria-live="polite">{count}</span>
            <label>
              <input type="checkbox" checked={only} onChange={(e) => filter(e.currentTarget.checked)} />{' '}
              Changes only
            </label>
          </div>
        )}
        {left && !list.length && (
          <small>All visible fields match. Clear Changes only to inspect the full submission.</small>
        )}
        {list.map(({ key, left: prior, right: next, change }) => (
          <div key={key} className={'rv-line' + (change ? ' rv-change' : '')}>
            <div className="rv-name">
              <strong>
                {prior && next && prior.label !== next.label
                  ? prior.label + ' / ' + next.label
                  : next?.label || prior?.label}
              </strong>
              {change && <span>{change}</span>}
            </div>
            <div className={'rv-grid' + (left ? '' : ' rv-single')}>
              {left && <Cell cell={prior} title={left.title} showFile={showFile} />}
              <Cell cell={next} title={right.title} showFile={showFile} />
            </div>
          </div>
        ))}
        <small>
          Values and file versions are saved at submission. File and linked item names reflect current
          access.
        </small>
      </div>
    </details>
  )
}
