'use client'

import { useMemo } from 'react'
import { useKept } from '../lib/place.ts'
import {
  CalendarDays,
  CheckCheck,
  CircleAlert,
  Download,
  FileUp,
  Plus,
  Printer,
  ReceiptText,
  Search,
  X,
} from 'lucide-react'
import { currencies, day, money, type Money, type Entry, type Catalog } from '../lib/tracker.ts'
import type { Workspace } from '../lib/types.ts'
import { reviewState, visibleToMember } from '../lib/team.ts'
import { asDate } from '../lib/schedule.ts'
import { expenseReport, expenseCSV, type ExpenseLine } from '../lib/expenses.ts'
import { isExpense } from '../lib/obligations.ts'
import './expenses.css'

type Props = {
  catalog: Catalog
  workspace: Workspace
  // What the workspace is called on a printed report.
  space: string
  open: (row: Entry) => void
  create: (currency: Money) => void
  importCSV: () => void
  readOnly: boolean
}
const tabs = { register: 'All expenses', due: 'Scheduled', cash: 'Payments', overdue: 'Overdue' }
type Tab = keyof typeof tabs
const dateLabel = (v: string) =>
  asDate(v).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
function amount(line: Pick<ExpenseLine, 'low' | 'high'>, unit: Money) {
  if (line.low === undefined) return 'Pending'
  return (
    money(line.low, unit) +
    (line.high !== undefined && line.high !== line.low
      ? ' – ' + money(line.high, unit).slice(unit.length + 1)
      : '')
  )
}
function download(lines: ExpenseLine[], currency: Money, name: string) {
  const blob = new Blob(['\ufeff' + expenseCSV(lines, currency)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'Expenses-' + name + '-' + currency + '.csv'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 10000)
}

export function Expenses({ catalog, workspace, space, open, create, importCSV, readOnly }: Props) {
  const today = day(),
    thisMonth = today.slice(0, 7)
  const [currency, pick] = useKept<Money>(workspace, 'currency', () => {
    const available = catalog.entries.flatMap((r) =>
      r.workspace === workspace &&
      r.kind === 'record' &&
      !r.deleted &&
      visibleToMember(catalog, r) &&
      isExpense(r)
        ? [r.values.currency]
        : [],
    )
    return currencies.find((c) => available.includes(c)) ?? 'GHS'
  })
  const [month, setMonth] = useKept(workspace, 'month', thisMonth)
  const [tab, select] = useKept<Tab>(workspace, 'tab', 'register')
  const [query, setQuery] = useKept(workspace, 'query', '')
  const [page, goPage] = useKept(workspace, 'page', 0)
  const report = useMemo(
    () => expenseReport(catalog, workspace, month, currency, today),
    [catalog, workspace, month, currency, today],
  )
  const current = report[tab]
  const needle = query.trim().toLowerCase()
  const shown = needle
    ? current.filter(({ record: r, basis, timing, payment, status }) =>
        [
          r.name,
          r.assignee,
          r.branch,
          r.department,
          r.values.vendor,
          basis,
          timing,
          payment?.note,
          payment?.planName,
          status,
        ]
          .join(' ')
          .toLowerCase()
          .includes(needle),
      )
    : current
  const pageSize = 50,
    last = Math.max(0, Math.ceil(shown.length / pageSize) - 1),
    currentPage = Math.min(page, last)
  const offset = currentPage * pageSize
  const displayed = shown.slice(offset, offset + pageSize)
  function pagination() {
    if (!last) return null
    return (
      <div className="ex-pages">
        <span role="status">
          Rows {offset + 1}–{offset + displayed.length} of {shown.length} · CSV includes all matching
          rows
        </span>
        <div className="ex-controls">
          <button className="btn" onClick={() => goPage(currentPage - 1)} disabled={!currentPage}>
            Previous
          </button>
          <button
            className="btn"
            onClick={() => goPage(currentPage + 1)}
            disabled={currentPage === last}
          >
            Next
          </button>
        </div>
      </div>
    )
  }
  const monthName = asDate(month + '-01').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
  const scope =
    tab === 'register' ? 'All dates' : tab === 'overdue' ? 'As of ' + dateLabel(today) : monthName
  const context = {
    register: readOnly
      ? 'Open an expense to check its details.'
      : 'Open an expense to view its terms or record a payment.',
    overdue:
      'Current unpaid dates before today across all months. Future occurrences stay in Scheduled.',
    due: 'Open balances and projections by due date. Projected dates use the current terms. Settled bills move out of this list.',
    cash: 'Net cash by payment date, including corrections and archived expenses. Waivers do not count as cash.',
  }
  const switchTo = (next: Tab) => {
    select(next)
    setQuery('')
    goPage(0)
  }
  const hasDates = report.due.length > 0
  const countUnknown = report.unknown
  const stats = [
    {
      key: 'due' as const,
      icon: CalendarDays,
      label: 'Scheduled · ' + monthName,
      value:
        hasDates && countUnknown === report.due.length
          ? 'Pending'
          : amount({ low: report.minimum, high: report.maximum }, currency),
      note:
        report.due.length +
        ' due ' +
        (report.due.length === 1 ? 'date' : 'dates') +
        ' · ' +
        report.projected +
        ' projected' +
        (countUnknown ? ' · ' + countUnknown + ' unknown' : ''),
    },
    {
      key: 'cash' as const,
      icon: CheckCheck,
      label: 'Payments · ' + monthName,
      value: money(report.paid, currency),
      note: report.cash.length + ' ledger ' + (report.cash.length === 1 ? 'entry' : 'entries'),
    },
    {
      key: 'overdue' as const,
      icon: CircleAlert,
      label: 'Overdue now',
      value: String(report.overdue.length),
      note: report.overdue.length ? 'Across all months' : 'No past due expenses',
    },
  ]
  return (
    <section className="ex-report" aria-label="Expense report">
      <div className="ex-bar">
        <div className="ex-controls">
          <label>
            Report month
            <input
              className="input"
              type="month"
              min="1000-01"
              max="9998-12"
              value={month}
              onChange={(e) => {
                const value = e.target.value
                if (/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(value) && value <= '9998-12') {
                  setMonth(value)
                  goPage(0)
                }
              }}
            />
          </label>
          <label>
            Currency
            <select
              className="input"
              value={currency}
              onChange={(e) => {
                pick(e.target.value as Money)
                setQuery('')
                goPage(0)
              }}
            >
              {currencies.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          {month !== thisMonth && (
            <button
              className="text-btn"
              onClick={() => {
                setMonth(thisMonth)
                goPage(0)
              }}
            >
              This month
            </button>
          )}
        </div>
        {!readOnly && (
          <div className="ex-controls">
            <button className="btn" onClick={importCSV}>
              <FileUp />
              Import expenses
            </button>
            <button className="btn primary" onClick={() => create(currency)}>
              <Plus />
              New expense
            </button>
          </div>
        )}
      </div>
      <div className="ex-print">
        Tool Tracker · {space} · {monthName} · {currency}
      </div>
      <div className="ex-summary">
        {stats.map(({ key, label, value, note, icon: Icon }) => (
          <button
            key={key}
            className={'panel ex-stat ex-' + key}
            aria-pressed={tab === key}
            onClick={() => switchTo(key)}
          >
            <span>
              <Icon size={17} />
              {label}
            </span>
            <strong>{value}</strong>
            <small>{note}</small>
          </button>
        ))}
      </div>
      <div className="panel ex-details">
        <div className="ex-toolbar">
          <div className="ex-tabs" role="group" aria-label="Expense views">
            {(Object.keys(tabs) as Tab[]).map((key) => (
              <button key={key} aria-pressed={tab === key} onClick={() => switchTo(key)}>
                {tabs[key]} <span>{report[key].length}</span>
              </button>
            ))}
          </div>
          <div className="ex-export">
            <button
              className="btn"
              disabled={!shown.length}
              onClick={() =>
                download(shown, currency, tab + (tab === 'cash' || tab === 'due' ? '-' + month : ''))
              }
            >
              <Download />
              CSV
            </button>
            <button className="btn" onClick={() => window.print()}>
              <Printer />
              {last ? 'Print page' : 'Print'}
            </button>
          </div>
        </div>
        <div className="ex-sub">
          <div>
            <h2>
              {tabs[tab]} · {scope}
            </h2>
            <p>{context[tab]}</p>
            {query && (
              <p className="ex-print">
                Filtered by “{query}” · {shown.length} of {current.length} rows. Summary figures cover
                the full workspace view.
              </p>
            )}
          </div>
          <div className="ex-lookup">
            <Search size={17} />
            <input
              type="text"
              aria-label="Filter expense rows"
              placeholder="Filter this list"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                goPage(0)
              }}
            />
            {query && (
              <button
                className="icon-btn"
                aria-label="Clear expense filter"
                onClick={() => {
                  setQuery('')
                  goPage(0)
                }}
              >
                <X size={16} />
              </button>
            )}
          </div>
        </div>
        {pagination()}
        {shown.length ? (
          <table aria-label={tabs[tab] + ' · ' + scope}>
            <thead>
              <tr>
                <th scope="col">Expense</th>
                <th scope="col">
                  {tab === 'cash' ? 'Payment date' : tab === 'register' ? 'Next due' : 'Due date'}
                </th>
                <th scope="col">Status</th>
                <th scope="col">{tab === 'cash' ? 'Cash amount' : 'Amount'}</th>
              </tr>
            </thead>
            <tbody>
              {displayed.map((line, index) => {
                const r = line.record,
                  review = reviewState(r)
                const detail = [
                  r.branch || r.department,
                  r.assignee,
                  review === 'Approved' ? 'Approved' : '',
                ]
                  .filter(Boolean)
                  .join(' · ')
                const late = tab !== 'cash' && line.date && line.date < today && !line.projected
                const kind =
                  late || line.status === 'Returned'
                    ? 'late'
                    : ['Paid', 'Closed'].includes(line.status)
                      ? 'done'
                      : line.status === 'Projected' || line.status === 'Draft'
                        ? 'muted'
                        : 'active'
                return (
                  <tr key={r.id + '-' + line.date + '-' + index}>
                    <td>
                      <button className="ex-name" onClick={() => open(r)}>
                        <span>{line.payment?.planName || r.name}</span>
                        {detail && <small>{detail}</small>}
                      </button>
                    </td>
                    <td>
                      <span>{line.date ? dateLabel(line.date) : 'No due date'}</span>
                      <small>
                        {line.payment
                          ? line.timing === 'Per event'
                            ? 'Per event'
                            : line.payment.dueOn
                              ? 'Due ' + dateLabel(line.payment.dueOn)
                              : 'Recorded payment'
                          : line.timing}
                      </small>
                    </td>
                    <td>
                      <span className={'ex-tag ex-' + kind}>{line.status}</span>
                      {r.deleted && <small>Archived</small>}
                      {late && line.status !== 'Overdue' && <small>Overdue</small>}
                    </td>
                    <td>
                      <strong>{amount(line, currency)}</strong>
                      <small>
                        {line.payment
                          ? line.payment.waived
                            ? 'Waiver · ' + money(line.payment.waived, currency)
                            : line.payment.receipt
                              ? 'Receipt attached'
                              : line.payment.note || ''
                          : line.status === 'Part paid'
                            ? 'Balance left'
                            : line.basis}
                      </small>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        ) : (
          <div className="ex-empty" role="status">
            <ReceiptText size={26} />
            <h3>
              {needle
                ? 'No matching expenses'
                : tab === 'overdue'
                  ? 'Nothing overdue in ' + currency
                  : tab === 'register'
                    ? 'No expenses in ' + currency
                    : tab === 'cash'
                      ? 'No payments in ' + monthName
                      : 'No open dates in ' + monthName}
            </h3>
            <p>
              {needle
                ? 'Try another name, vendor, status or branch.'
                : tab === 'register'
                  ? readOnly
                    ? 'Try another currency.'
                    : 'Start a record or import a physical expense spreadsheet.'
                  : 'Check all expenses or change the report filters.'}
            </p>
            {needle ? (
              <button
                className="text-btn"
                onClick={() => {
                  setQuery('')
                  goPage(0)
                }}
              >
                Clear filter
              </button>
            ) : tab !== 'register' ? (
              <button className="text-btn" onClick={() => switchTo('register')}>
                View all expenses
              </button>
            ) : null}
          </div>
        )}
      </div>
      <p className="ex-note">
        Totals cover {currency} expense records only. Unknown amounts are excluded. Ranges show the
        minimum and maximum. The register includes drafts and per-event costs, which have no projected
        dates.
      </p>
    </section>
  )
}
