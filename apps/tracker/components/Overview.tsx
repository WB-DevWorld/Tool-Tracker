import { useState } from 'react'
import {
  AlarmClock,
  CircleCheck,
  ClipboardCheck,
  Boxes,
  Undo2,
  Wallet,
  ChevronDown,
  ClipboardList,
  CreditCard,
} from 'lucide-react'
import { type Entry, type Money, day, monthly, money, shift } from '../lib/tracker'
import { brandKey, activeSubs, pastMonths } from '../lib/catalog'
import { dueItems } from '../lib/schedule'
import type { answeredReviews } from '../lib/team'
import { chargeLabel } from '../lib/finance'
import { expensePlan, isExpense } from '../lib/obligations'
import type { Query } from '../lib/views'
import { Modal } from './Kit'
export function Logo({ row }: { row: Pick<Entry, 'name'> & { kind?: string } }) {
  const code = row.kind === 'record' ? null : brandKey(row.name)
  return (
    <span
      className={'tool-logo ' + (row.kind === 'record' ? 'record-mark' : code ? '' : 'generic-mark')}
    >
      {code ? (
        <img src={'/brands/' + code + '.svg'} alt="" />
      ) : row.kind === 'record' ? (
        <ClipboardList size={21} />
      ) : (
        row.name.slice(0, 1).toUpperCase()
      )}
    </span>
  )
}
export const moment = (at: number) =>
  new Date(at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
export function calendar(d: string) {
  return new Date(d + 'T12:00:00').toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}
export function relative(d: string) {
  const n = Math.round((Date.parse(d) - Date.parse(day())) / 86400000)
  return n < 0 ? -n + 'd overdue' : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : 'In ' + n + ' days'
}
export function Costs({ rows, currency }: { rows: Entry[]; currency: Money }) {
  const [length, range] = useState(6),
    [cursor, hover] = useState<number | null>(null),
    [details, show] = useState<number | null>(null)
  const data = pastMonths(rows, length, currency)
  const max = Math.max(100, Math.ceil(Math.max(...data.map((m) => m.amount)) / 400) * 400)
  const points = data.map((m, i) => ({
    x: (100 * i) / (data.length - 1),
    y: 100 - (100 * m.amount) / max,
  }))
  const path = points
    .map(({ x, y }, i) => {
      if (!i) return 'M' + x + ',' + y
      const prev = points[i - 1],
        mid = (x + prev.x) * 0.5
      return ' C' + mid + ',' + prev.y + ' ' + mid + ',' + y + ' ' + x + ',' + y
    })
    .join('')
  const index = cursor ?? length - 1
  return (
    <section className="panel plot">
      <div className="panel-head">
        <h2>Spending overview</h2>
        <label className="range">
          <select
            aria-label="Spending period"
            value={length}
            onChange={(e) => {
              hover(null)
              range(Number(e.target.value))
            }}
          >
            {[3, 6, 12].map((n) => (
              <option value={n} key={n}>
                Last {n} months
              </option>
            ))}
          </select>
          <ChevronDown size={14} />
        </label>
      </div>
      <div className="chart-label">
        <span />
        Plans and expenses · {currency}
      </div>
      <div className="plot-body" onMouseLeave={() => hover(null)}>
        {[4, 3, 2, 1, 0].map((n) => (
          <div key={n} className="plot-row" style={{ top: (4 - n) * 25 + '%' }}>
            <span>{((max * n) / 4).toLocaleString('en-GB')}</span>
          </div>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="chart-svg" aria-hidden="true">
          <defs>
            <linearGradient id="inkFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3867fb" stopOpacity=".21" />
              <stop offset="100%" stopColor="#3867fb" stopOpacity=".012" />
            </linearGradient>
          </defs>
          <path d={path + ' L100,100 L0,100 Z'} fill="url(#inkFill)" />
          <path
            d={path}
            stroke="#3867fb"
            vectorEffect="non-scaling-stroke"
            strokeWidth="3"
            fill="none"
            strokeLinecap="round"
          />
        </svg>
        {points.map(({ x, y }, i) => (
          <button
            className={'chart-point' + (index === i ? ' focus' : '')}
            key={data[i].period}
            style={{ left: x + '%', width: Math.min(100 / (length - 1), 24) + '%' }}
            onClick={() => show(i)}
            onFocus={() => hover(i)}
            onBlur={() => hover(null)}
            onMouseEnter={() => hover(i)}
            aria-label={data[i].label + ' payments ' + money(data[i].amount, currency)}
          >
            <i style={{ top: y + '%' }} />
            <span className={length === 12 && i % 2 ? 'skip-label' : ''}>{data[i].label}</span>
            {cursor === i && (
              <b
                style={{
                  bottom: 100 - y + '%',
                  left: x > 80 ? 'auto' : x < 20 ? '50%' : '50%',
                  right: x > 80 ? '50%' : 'auto',
                  transform: x > 80 || x < 20 ? 'none' : 'translateX(-50%)',
                }}
              >
                {money(data[i].amount, currency)}
              </b>
            )}
          </button>
        ))}
      </div>
      {details !== null && (
        <Modal
          title={'Payments · ' + data[details].label + ' ' + data[details].period.slice(0, 4)}
          close={() => show(null)}
        >
          {data[details].payments.map((p) => (
            <div key={p.id} className="metric">
              <span>
                {p.name}
                <small>{calendar(p.date)}</small>
              </span>
              {money(p.amount, currency)}
            </div>
          ))}
          <div className="metric">
            <b>Total paid</b>
            <b>{money(data[details].amount, currency)}</b>
          </div>
          <p>Recorded payments only. The current month may be incomplete.</p>
        </Modal>
      )}
    </section>
  )
}
export function Overview({
  answers,
  showAnswers,
  pendingReviews,
  rows,
  ledger,
  drill,
  currency,
  go,
  open,
}: {
  rows: Entry[]
  pendingReviews: Entry[]
  answers: ReturnType<typeof answeredReviews>
  showAnswers: () => void
  ledger: Entry[]
  drill: (path: string, q: Query) => void
  currency: Money
  go: (view: string) => void
  open: (x: Entry) => void
}) {
  const due = dueItems(rows)
  const late = due.filter((item) => item.date < day())
  const back = answers.filter((x) => x.answer.state === 'Returned')
  const approved = answers.filter((x) => x.answer.state === 'Approved')
  const subs = activeSubs(rows),
    shown = subs.filter((s) => s.currency === currency)
  const spend = shown.reduce((n, s) => n + monthly(s), 0)
  const stats = [
    {
      name: 'Total tools',
      icon: Boxes,
      style: 'sky',
      value: rows.filter((x) => x.kind === 'tool').length,
      view: 'tools',
    },
    {
      name: 'Active subscriptions',
      icon: CreditCard,
      style: 'mint',
      value: subs.length,
      view: 'subscriptions',
    },
    {
      name: 'Monthly plan cost',
      icon: Wallet,
      style: 'purple',
      value: money(spend, currency),
      view: 'subscriptions',
    },
    {
      name: 'Total records',
      icon: ClipboardList,
      style: 'amber',
      value: rows.filter((x) => x.kind === 'record').length,
      view: 'records',
    },
  ]
  return (
    <>
      <div className="stats">
        {stats.map((x) => (
          <button
            key={x.view + x.name}
            onClick={() =>
              x.view === 'subscriptions'
                ? drill(x.view, {
                    status: 'Active',
                    ...(x.name === 'Monthly plan cost' ? { currency } : {}),
                  })
                : go(x.view)
            }
            className="stat panel"
            title={
              x.name === 'Monthly plan cost'
                ? 'Active plans in ' + currency + '. Lower bounds for ranges. Unknown amounts excluded.'
                : x.name
            }
          >
            <span className={'badge-icon ' + x.style}>
              <x.icon size={22} />
            </span>
            <span>
              <span className="stat-name">{x.name}</span>
              <b className={typeof x.value === 'string' ? 'money' : ''}>{x.value}</b>
            </span>
          </button>
        ))}
      </div>
      {(late.length > 0 || pendingReviews.length > 0 || answers.length > 0) && (
        <div className="overview-actions" role="group" aria-label="Needs attention">
          {back.length > 0 && (
            <button onClick={() => (back.length === 1 ? open(back[0].row) : showAnswers())}>
              <Undo2 size={18} />
              <strong>{back.length > 1 && back.length + ' '}Returned to you</strong>
              <span className="truncate">
                {back.length === 1 ? back[0].row.name : 'See what to change'}
              </span>
            </button>
          )}
          {late.length > 0 && (
            <button onClick={() => (late.length === 1 ? open(late[0].entry) : go('calendar'))}>
              <AlarmClock size={18} />
              <strong>{late.length} overdue</strong>
              <span className="truncate">
                {late.length === 1 ? late[0].entry.name : 'View calendar'}
              </span>
            </button>
          )}
          {pendingReviews.length > 0 && (
            <button onClick={() => (pendingReviews.length === 1 ? open(pendingReviews[0]) : go('team'))}>
              <ClipboardCheck size={18} />
              <strong>{pendingReviews.length} awaiting review</strong>
              <span className="truncate">
                {pendingReviews.length === 1 ? pendingReviews[0].name : 'View team queue'}
              </span>
            </button>
          )}
          {approved.length > 0 && (
            <button onClick={() => (approved.length === 1 ? open(approved[0].row) : showAnswers())}>
              <CircleCheck size={18} />
              <strong>{approved.length > 1 && approved.length + ' '}Approved</strong>
              <span className="truncate">
                {approved.length === 1 ? approved[0].row.name : 'See which ones'}
              </span>
            </button>
          )}
        </div>
      )}
      <div className="overview-panels">
        <Costs rows={ledger} currency={currency} />
        <section className="panel upcoming">
          <div className="panel-head">
            <h2>Upcoming</h2>
            <button className="text-btn" onClick={() => go('calendar')}>
              View all
            </button>
          </div>
          <div className="due-list">
            {due.slice(0, 4).map(({ entry: x, date, detail, event }) => (
              <button key={x.id + (event ?? '')} onClick={() => open(x)}>
                <Logo row={x} />
                <span className="due-title">
                  <b className="truncate">{x.name}</b>
                  <small>{calendar(date)}</small>
                </span>
                <span className="due-price">
                  <b>
                    {event
                      ? detail
                      : x.kind === 'subscription'
                      ? chargeLabel(x)
                      : isExpense(x)
                        ? chargeLabel(expensePlan(x))
                        : detail}
                  </b>
                  <small className={date <= shift(3) ? 'urgent' : ''}>{relative(date)}</small>
                </span>
              </button>
            ))}
            {!due.length && (
              <p className="null-text">Scheduled records and subscription renewals will appear here.</p>
            )}
          </div>
        </section>
      </div>
    </>
  )
}
