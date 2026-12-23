'use client'
import { useState, useRef } from 'react'
import {
  Archive,
  Download,
  Upload,
  FileCheck2,
  TriangleAlert,
  ShieldCheck,
  CalendarClock,
} from 'lucide-react'
import { countBackup, makeBackup, previewBackup, type RestorePreview } from '../lib/backup'
import { bytes, type State, type Workspace } from '../lib/types'
import { day } from '../lib/tracker'
import { roleOf } from '../lib/team'
import { spaces } from '../lib/seed'
import { enabled } from '../lib/features.ts'
import { serverRestore } from '../lib/serverRestore.ts'
import './backup.css'

type Props = {
  data: State
  workspace: Workspace
  restore: (state: State) => Promise<void>
  notify: (message: string) => void
  close: () => void
}
const columns = ['entries', 'templates', 'payments', 'files', 'versions'] as const
function Facts({
  current,
  incoming,
  now = 'On device',
}: {
  now?: string
  current: RestorePreview['counts']
  incoming?: RestorePreview['counts']
}) {
  return (
    <table className="bk-facts">
      <thead>
        <tr>
          <th scope="col">Workspace</th>
          <th scope="col">{now}</th>
          {incoming && <th scope="col">Backup</th>}
        </tr>
      </thead>
      <tbody>
        {columns.map((key) => (
          <tr key={key}>
            <th scope="row">
              {key === 'versions' ? 'File versions' : key[0].toUpperCase() + key.slice(1)}
            </th>
            <td>{current[key].toLocaleString()}</td>
            {incoming && <td>{incoming[key].toLocaleString()}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
export function Backup({ data, workspace, restore, notify, close }: Props) {
  const chooser = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState('')
  const [error, fail] = useState('')
  const [preview, show] = useState<RestorePreview>()
  const [confirmed, confirm] = useState(false)
  const [downloaded, ready] = useState('')
  if (
    !data.catalog ||
    (workspace === 'team' && (!data.catalog.team || roleOf(data.catalog) !== 'Supervisor'))
  )
    return <p>Only a supervisor can back up or restore {spaces.team}.</p>
  const title = spaces[workspace],
    current = countBackup(data, workspace)
  const busy = !!pending
  const stale = preview && preview.state.revision !== data.revision + 1
  // Real-user builds keep the workspace on the server, where payment and
  // approval history stays for good.
  const server = !enabled.demo
  const plan = preview && server ? serverRestore(data, preview.state, workspace) : undefined
  async function run(label: string, action: () => Promise<void>) {
    if (busy) return
    setPending(label)
    fail('')
    try {
      await action()
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Could not complete the backup operation. Try again.')
    } finally {
      setPending('')
    }
  }
  function download() {
    return run('Preparing backup…', async () => {
      const file = await makeBackup(data, workspace)
      const a = document.createElement('a')
      const uri = URL.createObjectURL(file)
      a.href = uri
      a.download = 'Tool-Tracker-' + workspace + '-' + day() + '.ttbackup'
      document.body.append(a)
      try {
        a.click()
        ready(a.download + ' · ' + bytes(file.size))
      } finally {
        a.remove()
        window.setTimeout(() => URL.revokeObjectURL(uri), 60000)
      }
    })
  }
  function reset() {
    show(undefined)
    confirm(false)
    fail('')
  }
  function read(file: File) {
    reset()
    return run('Checking the workspace and each file version…', async () => {
      show(await previewBackup(file, data, workspace))
    })
  }
  function apply() {
    if (!preview || !confirmed || stale) return
    return run(server ? 'Restoring…' : 'Restoring on this device…', async () => {
      await restore(plan ? plan.state : preview.state)
      close()
      notify(title + (server ? ' restored' : ' restored on this device'))
    })
  }
  return (
    <section className="bk" aria-busy={busy}>
      <div className="bk-head">
        <span>{preview ? <FileCheck2 /> : <Archive />}</span>
        <div>
          <strong>{preview ? 'Review backup' : title}</strong>
          <small>
            {preview
              ? title +
                ' · ' +
                new Date(preview.saved).toLocaleString('en-GB', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })
              : 'Only this workspace is included'}
          </small>
        </div>
      </div>
      <Facts current={current} incoming={preview?.counts} now={server ? 'Now' : 'On device'} />
      {!preview && (
        <small>
          {server
            ? 'Includes trash, payment history, approvals and template versions. Saved views and display preferences stay on this device.'
            : 'Includes trash, collections, activity, payment history, template snapshots and uploaded files. Sample files use the copies supplied with the app. Saved views and display preferences stay on this device.'}
        </small>
      )}
      <button
        type="button"
        className={preview ? 'btn' : 'btn primary'}
        disabled={busy}
        onClick={download}
      >
        <Download />
        {preview ? 'Back up current workspace first' : 'Download backup'}
      </button>
      {downloaded && (
        <small role="status" className="bk-downloaded">
          <ShieldCheck />
          {downloaded}
        </small>
      )}
      {!preview ? (
        <div className="bk-import">
          <div>
            <CalendarClock size={18} />
            Restore a previous backup
          </div>
          <small>
            Choose your own {title} .ttbackup file. The next step checks it and shows the contents before
            any replacement.
          </small>
          <input
            hidden
            ref={chooser}
            type="file"
            accept=".ttbackup"
            aria-label="Backup file"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void read(file)
            }}
          />
          <button type="button" className="btn" disabled={busy} onClick={() => chooser.current?.click()}>
            <Upload />
            Choose backup
          </button>
        </div>
      ) : (
        <>
          <div className="bk-warning">
            <TriangleAlert />
            {plan ? (
              <span>
                Restoring brings {title} back to this backup. {plan.note.trashed} item
                {plan.note.trashed === 1 ? '' : 's'} not in the backup will move to Trash, and{' '}
                {plan.note.added} will come back as new items without their payment or approval history.
                Payments and approvals recorded since stay on {plan.note.kept} item
                {plan.note.kept === 1 ? '' : 's'}, because they can't be undone. Members and your other
                workspace stay unchanged.
              </span>
            ) : (
              <span>
                Restoring replaces all current {title} data, including files and history. Local share links
                will be disabled. Your other workspace stays unchanged.
              </span>
            )}
          </div>
          {stale ? (
            <div role="alert" className="error">
              The workspace changed. Cancel and check the file again.
            </div>
          ) : (
            <label className="bk-confirm">
              <input
                type="checkbox"
                disabled={busy}
                checked={confirmed}
                onChange={(e) => confirm(e.target.checked)}
              />
              I trust this file and want to replace {title}.
            </label>
          )}
          <div className="bk-actions">
            <button type="button" className="btn" disabled={busy} onClick={reset}>
              Cancel
            </button>
            <button
              type="button"
              className="btn primary danger"
              disabled={busy || !confirmed || stale}
              onClick={apply}
            >
              Replace workspace
            </button>
          </div>
        </>
      )}
      {busy && <small role="status">{pending}</small>}
      {error && (
        <div role="alert" className="error">
          {error}
        </div>
      )}
      <small>
        Backups are unencrypted. Keep them private. Checksums detect damage but cannot verify who created
        the file.
      </small>
    </section>
  )
}
