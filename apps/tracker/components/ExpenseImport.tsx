'use client'
import { enabled } from '../lib/features'
import { useState, useMemo, useRef, useEffect } from 'react'
import { FileSpreadsheet, ChevronDown, Check } from 'lucide-react'
import { Modal } from './Kit'
import { validateRecord } from './RecordFields'
import { useUnsavedGuard } from './useUnsavedGuard'
import { currencies, money, type Money, type Catalog, type RecordItem } from '../lib/tracker'
import type { Workspace } from '../lib/types'
import { monthShift, isDate } from '../lib/schedule'
import {
  bases,
  repeats,
  expenseSheet,
  sampleExpenses,
  expenseKeys,
  expenseHeading,
  expenseTemplate,
  mapExpenses,
  reviewExpenses,
  expenseRecords,
  type ExpenseRow,
  type ImportReview,
} from '../lib/expenseImport'
import './expenseImport.css'

type Props = {
  catalog: Catalog
  workspace: Workspace
  save: (rows: RecordItem[]) => Promise<void>
  close: () => void
}
const pageSize = 10

function amountLabel(r: ExpenseRow, review: ImportReview) {
  if (r.basis === 'Percentage')
    return (
      r.rate +
      '%' +
      (review.values?.calculated
        ? ' · ' + money(Number(review.values.calculated), r.currency as Money)
        : '')
    )
  if (r.basis === 'Unknown' || !r.amount) return r.basis
  return (
    (r.basis === 'Estimate' ? '≈ ' : '') +
    (r.basis === 'Variable' ? 'Variable · ' : '') +
    r.currency +
    ' ' +
    r.amount +
    (r.basis === 'Range' ? ' – ' + r.upper : '')
  )
}

function ExpenseLine({
  row: r,
  review,
  update,
}: {
  row: ExpenseRow
  review: ImportReview
  update: (patch: Partial<ExpenseRow>) => void
}) {
  const [expanded, toggle] = useState(false)
  function number(field: 'base' | 'amount' | 'upper' | 'rate', label: string) {
    return (
      <label className="label">
        {label}
        <input
          type="text"
          inputMode="decimal"
          className="input"
          value={r[field]}
          onChange={(e) => update({ [field]: e.target.value })}
        />
      </label>
    )
  }
  return (
    <section className="ei-item">
      <div className="ei-line">
        <label>
          <input
            type="checkbox"
            aria-label={'Include ' + (r.name || 'row ' + r.line)}
            checked={r.included}
            onChange={(e) => update({ included: e.target.checked })}
          />
        </label>
        <button
          className="ei-edit"
          onClick={() => toggle(!expanded)}
          aria-expanded={expanded}
          aria-label={'Review ' + (r.name || 'row ' + r.line)}
        >
          <span>
            <strong>{r.name || 'Unnamed item'}</strong>
            <small>
              {amountLabel(r, review)} · {r.repeat || 'No frequency'}
              {review.schedule?.date ? ' · ' + review.schedule.date : ''}
            </small>
          </span>
          <span>
            <b className={'ei-tag ei-' + review.status}>
              {review.status === 'Complete' ? 'Ready' : review.status}
            </b>
            {review.reason && <small>{review.reason}</small>}
          </span>
          <ChevronDown size={17} />
        </button>
      </div>
      {expanded && (
        <div className="ei-fields">
          <small className="ei-source">{r.description || 'No additional source details'}</small>
          <label className="label">
            Item
            <input
              type="text"
              className="input"
              maxLength={180}
              value={r.name}
              onChange={(e) => update({ name: e.target.value })}
            />
          </label>
          <label className="label">
            Expense date
            <input
              type="date"
              className="input"
              value={isDate(r.date) ? r.date : ''}
              onChange={(e) => update({ date: e.target.value })}
            />
          </label>
          <label className="label">
            Currency{r.defaultCurrency ? ' (default)' : ''}
            <select
              className="input"
              value={r.currency}
              onChange={(e) => update({ currency: e.target.value, defaultCurrency: false })}
            >
              {!currencies.some((x) => x === r.currency) && (
                <option value={r.currency}>Check currency</option>
              )}
              {currencies.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label className="label">
            Amount type
            <select
              className="input"
              value={r.basis}
              onChange={(e) => update({ basis: e.target.value as ExpenseRow['basis'] })}
            >
              {bases.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
          </label>
          {r.basis === 'Percentage' ? (
            <>
              {number('rate', 'Percentage')}
              {number('base', 'Base amount')}
            </>
          ) : (
            r.basis !== 'Unknown' &&
            number(
              'amount',
              r.basis === 'Range'
                ? 'Lower amount'
                : r.basis === 'Variable'
                  ? 'Typical amount (optional)'
                  : 'Amount',
            )
          )}
          {r.basis === 'Range' && number('upper', 'Upper amount')}
          <label className="label">
            Repeat
            <select
              className="input"
              value={r.repeat}
              onChange={(e) => {
                const repeat = e.target.value as ExpenseRow['repeat']
                update({
                  repeat,
                  anchor: undefined,
                  due: repeat === 'Month end' && r.due ? monthShift(r.due, 0, 31) : r.due,
                })
              }}
            >
              <option value="">Choose frequency</option>
              {repeats.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          {r.repeat !== 'Per event' && (
            <label className="label">
              First due date
              <input
                type="date"
                className="input"
                value={r.due}
                onChange={(e) => {
                  const due = e.target.value
                  update({
                    anchor: undefined,
                    due: due && r.repeat === 'Month end' ? monthShift(due, 0, 31) : due,
                  })
                }}
              />
            </label>
          )}
          <label className="ei-hold">
            <input
              type="checkbox"
              checked={r.hold}
              onChange={(e) => update({ hold: e.target.checked })}
            />
            Keep as draft
          </label>
        </div>
      )}
    </section>
  )
}

export function ExpenseImport({ catalog, workspace, save, close }: Props) {
  const template = expenseTemplate(catalog, workspace)
  const [sheet, setSheet] = useState<ReturnType<typeof expenseSheet>>()
  const [title, titleFile] = useState('')
  const [rows, edit] = useState<ExpenseRow[]>([])
  const [page, turn] = useState(0)
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const [changed, dirty] = useState(false)
  const [leaving, confirm] = useState(false)
  useUnsavedGuard(changed && !busy)
  const reviews = useMemo(
    () => (template ? reviewExpenses(rows, catalog, template, validateRecord) : []),
    [rows, catalog, template],
  )
  const count = (status: ImportReview['status']) => reviews.filter((x) => x.status === status).length
  const valid = count('Complete') + count('Draft')
  function exit() {
    if (!busy) {
      if (changed) confirm(true)
      else close()
    }
  }
  function load(text: string, name: string) {
    try {
      setSheet(expenseSheet(text))
      edit([])
      turn(0)
      warn('')
      titleFile(name)
    } catch (e) {
      warn((e as Error).message)
    }
  }
  async function read(file: File) {
    if (file.size > 2097152) return warn('Choose a CSV up to 2 MB.')
    wait(true)
    try {
      load(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()), file.name)
    } catch {
      warn('Could not read this file. Export it as a UTF-8 CSV and try again.')
    } finally {
      wait(false)
    }
  }
  function preview() {
    if (!sheet) return
    try {
      edit(mapExpenses(sheet))
      turn(0)
      warn('')
    } catch (e) {
      warn((e as Error).message)
    }
  }
  async function submit() {
    if (!template || busy || !valid) return
    wait(true)
    try {
      await save(expenseRecords(rows, catalog, template, validateRecord))
      dirty(false)
    } catch (e) {
      warn((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const results = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!rows.length) return
    results.current?.focus({ preventScroll: true })
    results.current?.scrollIntoView({ block: 'start' })
  }, [page, rows.length])
  const start = page * pageSize
  return (
    <Modal title="Import expenses" styleName="ei-dialog" close={exit}>
      {!template ? (
        <p>Restore the Recurring expense template before importing expenses.</p>
      ) : (
        <>
          <fieldset className="ei-body" disabled={busy}>
            {!sheet ? (
              <div className="ei-start">
                <FileSpreadsheet size={32} />
                <h3>Start with an expense sheet</h3>
                <p>
                  Choose a CSV with an Item and Amount column. Match the remaining columns and review the
                  rows before saving.{enabled.demo && ' Use fictional data only.'}
                </p>
                <label className="label">
                  UTF-8 CSV · Up to 500 expenses, 2 MB
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="input"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      e.target.value = ''
                      if (f) void read(f)
                    }}
                  />
                </label>
                <button
                  className="btn tinted"
                  onClick={() => load(sampleExpenses, 'Sample expenses.csv')}
                >
                  Try a sample CSV
                </button>
              </div>
            ) : !rows.length ? (
              <>
                <h3>Match columns</h3>
                <p>
                  {title} · {sheet.data.length} rows. Without a currency or expense date, rows start with
                  GHS and today’s date. Review these defaults in the next step.
                </p>
                <div className="ei-fields">
                  {expenseKeys.map((k) => (
                    <label className="label" key={k}>
                      {expenseHeading(k)}
                      {['name', 'amount'].includes(k) ? ' (required)' : ''}
                      <select
                        className="input"
                        value={sheet.mapping[k]}
                        onChange={(e) => {
                          setSheet({
                            ...sheet,
                            mapping: { ...sheet.mapping, [k]: Number(e.target.value) },
                          })
                          warn('')
                        }}
                      >
                        <option value={-1}>Unmapped</option>
                        {sheet.header.map((h, i) => (
                          <option key={i} value={i}>
                            {i + 1}. {h || 'Unnamed column'}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              </>
            ) : (
              <>
                <div
                  className="ei-counts"
                  ref={results}
                  tabIndex={-1}
                  style={{ scrollMarginTop: 78 }}
                  role="status"
                >
                  {count('Complete')} ready · {count('Draft')} drafts · {count('Skipped')} skipped ·{' '}
                  {count('Error')} errors
                </div>
                <p>
                  Open a row to check its amount, first due date or status. Drafts have no active
                  reminders. Duplicate names and errors are skipped. No payments are recorded.
                </p>
                <div className="ei-list">
                  {rows.slice(start, start + pageSize).map((row, i) => (
                    <ExpenseLine
                      key={row.line}
                      row={row}
                      review={reviews[start + i]}
                      update={(patch) => {
                        dirty(true)
                        confirm(false)
                        warn('')
                        edit(rows.map((r) => (r === row ? { ...r, ...patch } : r)))
                      }}
                    />
                  ))}
                </div>
                {rows.length > pageSize && (
                  <div className="ei-pages">
                    <button className="btn" disabled={!page} onClick={() => turn(page - 1)}>
                      Previous
                    </button>
                    <small>
                      {start + 1}–{Math.min(rows.length, start + pageSize)} of {rows.length}
                    </small>
                    <button
                      className="btn"
                      disabled={start + pageSize >= rows.length}
                      onClick={() => turn(page + 1)}
                    >
                      Next
                    </button>
                  </div>
                )}
              </>
            )}
          </fieldset>
          {error && (
            <div role="alert" className="error">
              {error}
            </div>
          )}
          {leaving ? (
            <footer>
              <strong>Discard row changes?</strong>
              <button className="btn" onClick={() => confirm(false)}>
                Keep editing
              </button>
              <button className="btn danger" onClick={close}>
                Discard
              </button>
            </footer>
          ) : (
            <footer>
              {rows.length > 0 ? (
                <>
                  <button
                    disabled={busy}
                    className="btn"
                    onClick={() => {
                      if (!changed || window.confirm('Discard row changes and remap the columns?')) {
                        edit([])
                        dirty(false)
                        warn('')
                      }
                    }}
                  >
                    Match columns
                  </button>
                  <button disabled={!valid || busy} className="btn primary" onClick={submit}>
                    <Check size={16} />
                    {busy ? 'Importing…' : 'Import ' + valid + ' expense' + (valid === 1 ? '' : 's')}
                  </button>
                </>
              ) : sheet ? (
                <>
                  <button
                    className="btn"
                    onClick={() => {
                      setSheet(undefined)
                      warn('')
                    }}
                  >
                    Change file
                  </button>
                  <button className="btn primary" onClick={preview}>
                    Review rows
                  </button>
                </>
              ) : (
                <button className="btn" onClick={exit}>
                  Cancel
                </button>
              )}
            </footer>
          )}
        </>
      )}
    </Modal>
  )
}
