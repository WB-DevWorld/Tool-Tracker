import { useState } from 'react'
import { Download, Paperclip, ChartPie, Boxes, CalendarDays } from 'lucide-react'
import type { Entry, Subscription, Money } from '../lib/tracker'
import { money, monthly, currencies, shift } from '../lib/tracker'
import { activeSubs, pastMonths } from '../lib/catalog'
import { historyCSV } from '../lib/finance'
import { dueItems } from '../lib/schedule'
import type { Query } from '../lib/views'
import { departments } from '../lib/views'
import { downloadVersion } from '../lib/model'
import { bytes, when, type Item } from '../lib/types'
import { Modal } from './Kit'
import { Costs, Logo, calendar } from './Overview'
import Viewer from './Viewer'

export function exportLedger(plans: Subscription[]) {
  const uri = URL.createObjectURL(
    new Blob(['\uFEFF' + historyCSV(plans)], { type: 'text/csv;charset=utf-8' }),
  )
  const link = document.createElement('a')
  link.href = uri
  link.download = 'Tool-Tracker-payments.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(uri), 15000)
}

export function Evidence({
  file,
  versionId,
  manage,
  close,
}: {
  file?: Item
  versionId?: string
  manage?: () => void
  close: () => void
}) {
  const [error, warn] = useState('')
  const v = versionId ? file?.versions.find((x) => x.id === versionId) : file?.versions[0]
  return (
    <Modal title={file?.name || 'Attachment unavailable'} close={close} styleName="pin-dialog">
      {file && v ? (
        <>
          <p>
            {versionId ? 'Pinned evidence' : 'Current file'} · Version{' '}
            {file.versions.length - file.versions.indexOf(v)} of {file.versions.length} · {when(v.at)} ·{' '}
            {bytes(v.size)}
          </p>
          {file.versions[0].id !== v.id && (
            <p className="review-note">
              This record still points to the earlier version. A newer file exists in DonLoft.
            </p>
          )}
          <div className="evidence-view">
            <Viewer version={v} name={file.name} />
          </div>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <footer>
            {manage && (
              <button className="btn" onClick={manage}>
                <Paperclip />
                Manage file
              </button>
            )}
            <button
              className="btn primary"
              onClick={() => downloadVersion(v, file.name).catch((e) => warn(e.message))}
            >
              <Download />
              Download version
            </button>
          </footer>
        </>
      ) : (
        <p>The original version is unavailable. Check DonLoft trash or ask the owner to restore it.</p>
      )}
    </Modal>
  )
}

type Props = {
  rows: Entry[]
  ledger: Subscription[]
  currency: Money
  setCurrency: (c: Money) => void
  drill: (target: string, criteria: Query) => void
  open: (x: Entry) => void
}
export function Insights({ rows, ledger, currency, setCurrency, drill, open }: Props) {
  const tools = rows.filter((e) => e.kind === 'tool')
  const plans = activeSubs(rows).filter((p) => p.currency === currency)
  const monthlyCost = plans.reduce((n, p) => n + monthly(p), 0)
  const latest = pastMonths(ledger, 1, currency)[0]
  const upcoming = dueItems(rows).filter((d) => !d.event && d.date <= shift(30))
  const categories = new Map<string, number>(),
    depts = new Map<string, number>()
  for (const t of tools) {
    if (t.category) categories.set(t.category, 1 + (categories.get(t.category) || 0))
    for (const d of departments(t)) depts.set(d, 1 + (depts.get(d) || 0))
  }
  const access = ['Free', 'Licensed', 'Subscription'].map((key) => ({
    key,
    value: tools.filter((t) => t.access === key).length,
  }))
  const colors = ['#3563ed', '#8b68df', '#14a091']
  const start = (100 * access[0].value) / (tools.length || 1)
  const middle = start + (100 * access[1].value) / (tools.length || 1)
  function bars(map: Map<string, number>, kind: 'category' | 'department') {
    const list = [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    return (
      <section className="panel insight-group">
        <h2>Tools by {kind}</h2>
        {!list.length && <p>Assign a {kind} to a tool to see it here.</p>}
        {list.map(([k, n]) => (
          <button
            className="insight-bar"
            key={k}
            onClick={() => drill('tools', kind === 'category' ? { category: k } : { departments: [k] })}
          >
            <span className="truncate">{k}</span>
            <span>
              <i style={{ width: (100 * n) / list[0][1] + '%' }} />
            </span>
            <b>{n}</b>
          </button>
        ))}
      </section>
    )
  }
  return (
    <div className="insights">
      <div className="row insight-toolbar">
        <label className="row">
          Report currency{' '}
          <select
            className="input"
            value={currency}
            onChange={(e) => setCurrency(e.target.value as Money)}
          >
            {currencies.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <button className="btn" onClick={() => exportLedger(ledger)}>
          <Download />
          Payments CSV
        </button>
      </div>
      <div className="insight-facts">
        <button className="panel" onClick={() => drill('subscriptions', { status: 'Active', currency })}>
          <small>Monthly plan cost</small>
          <strong>{money(monthlyCost, currency)}</strong>
          <small>{plans.length} active plans</small>
        </button>
        <section className="panel">
          <small>Paid in {latest.label}</small>
          <strong>{money(latest.amount, currency)}</strong>
          <small>Includes archived plans</small>
        </section>
        <button className="panel" onClick={() => drill('calendar', {})}>
          <small>Overdue or due in 30 days</small>
          <strong>{upcoming.length}</strong>
          <small>Current deadlines only</small>
        </button>
      </div>
      <p className="caption">
        Forecasts use the lower amount for ranges and exclude unknown costs. Payments CSV includes every
        currency and archived plans.
      </p>
      <div className="insight-panels">
        <Costs rows={ledger} currency={currency} />
        <section className="panel insight-group">
          <h2>Access type</h2>
          <div
            className="donut"
            style={{
              background: tools.length
                ? 'conic-gradient(' +
                  colors[0] +
                  ' 0% ' +
                  start +
                  '%, ' +
                  colors[1] +
                  ' ' +
                  start +
                  '% ' +
                  middle +
                  '%, ' +
                  colors[2] +
                  ' ' +
                  middle +
                  '% 100%)'
                : 'var(--line)',
            }}
          >
            <span>
              {tools.length}
              <small>Tools</small>
            </span>
          </div>
          {access.map((item, i) => (
            <button
              key={item.key}
              className="legend-line"
              onClick={() => drill('tools', { access: item.key })}
            >
              <i style={{ background: colors[i] }} />
              {item.key}
              <b>{item.value}</b>
            </button>
          ))}
        </section>
      </div>
      <div className="insight-panels even">
        {bars(categories, 'category')}
        {bars(depts, 'department')}
      </div>
    </div>
  )
}
