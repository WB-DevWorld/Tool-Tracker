import { useState, type ReactNode } from 'react'
import { enabled } from '../lib/features'
import type { Receipt } from '../lib/finance'
import type { Item } from '../lib/types'
import { useUnsavedGuard } from './useUnsavedGuard'
import { Check, RotateCcw, ReceiptText } from 'lucide-react'
import { advance, currencies, day, money, type Money, type Subscription } from '../lib/tracker'
import {
  amountTypes,
  balance,
  charge,
  chargeLabel,
  hasPartial,
  latestEntry,
  paidSoFar,
  paymentTotal,
  percentageCost,
  reverseEntry,
  settle,
  type AmountBasis,
} from '../lib/finance'
import { Modal } from './Kit'
import './finance.css'

const fmt = (date: string) =>
  new Date(date + 'T12:00:00').toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
const priceLabel: Record<AmountBasis, string> = {
  Unknown: 'Bill amount',
  Exact: 'Total cost',
  Estimate: 'Estimated total',
  Variable: 'Typical total',
  Range: 'Minimum',
  Percentage: 'Base per cycle',
}
const hint: Partial<Record<AmountBasis, string>> = {
  Range: 'The minimum is used for planning. Enter the actual bill when you pay.',
  Unknown: 'The date stays on the calendar. Enter the actual bill when it arrives.',
  Variable: 'Use a typical amount for planning, then enter the bill for each period.',
  Estimate: 'Enter the actual amount at settlement. The estimate stays on future periods.',
  Percentage: 'The base is a planning figure. Confirm the bill before recording a payment.',
}

export function AmountType({
  value,
  change,
}: {
  value: AmountBasis
  change: (basis: AmountBasis) => void
}) {
  return (
    <label className="label">
      Amount type
      <select
        name="basis"
        className="input"
        value={value}
        onChange={(e) => change(e.target.value as AmountBasis)}
      >
        {amountTypes.map((type) => (
          <option key={type}>{type}</option>
        ))}
      </select>
    </label>
  )
}

// The price of a plan. What kind of amount it is comes from AmountType.
export function PlanTerms({
  basis,
  initial,
  amount,
  money: chosen,
}: {
  basis: AmountBasis
  initial?: Subscription
  // An exact price and its currency to start from, for a new subscription.
  amount?: string
  money?: Money
}) {
  const [currency, changeCurrency] = useState<Money>(chosen ?? initial?.currency ?? 'GHS')
  const [base, setBase] = useState(String(initial?.baseAmount ?? ''))
  const [rate, setRate] = useState(String(initial?.rate ?? ''))
  const [flat, setFlat] = useState(
    amount ??
      String(initial?.basis === 'Unknown' || initial?.basis === 'Percentage' ? '' : (initial?.cost ?? '')),
  )
  let forecast = ''
  if (basis === 'Percentage' && base && rate) {
    try {
      forecast = money(percentageCost(Number(base), Number(rate)), currency)
    } catch {
      forecast = ''
    }
  }
  return (
    <>
      <div className="ed-price">
        <label className="label">
          Currency
          <select
            name="currency"
            className="input"
            defaultValue={chosen ?? initial?.currency ?? 'GHS'}
            disabled={!!initial?.payments.length}
            onChange={(e) => changeCurrency(e.target.value as Money)}
          >
            {currencies.map((code) => (
              <option key={code}>{code}</option>
            ))}
          </select>
        </label>
        {basis === 'Unknown' ? (
          <input type="hidden" name="cost" value="0" />
        ) : (
          <label className="label">
            {priceLabel[basis]}
            <input
              key={basis === 'Percentage' ? 'base' : 'flat'}
              type="number"
              name="cost"
              className="input"
              required
              inputMode="decimal"
              min="0"
              max="999999999.99"
              step="0.01"
              placeholder="0.00"
              defaultValue={basis === 'Percentage' ? base : flat}
              onChange={(e) => (basis === 'Percentage' ? setBase : setFlat)(e.target.value)}
            />
          </label>
        )}
      </div>
      {basis === 'Range' && (
        <label className="label">
          Maximum
          <input
            type="number"
            name="upper"
            className="input"
            inputMode="decimal"
            required
            min="0"
            max="999999999.99"
            step="0.01"
            defaultValue={initial?.upper}
            placeholder="0.00"
          />
        </label>
      )}
      {basis === 'Percentage' && (
        <label className="label">
          Percentage (%)
          <input
            type="number"
            name="rate"
            className="input"
            inputMode="decimal"
            required
            min="0.01"
            max="100"
            step="0.01"
            defaultValue={rate}
            placeholder="20"
            onChange={(e) => setRate(e.target.value)}
          />
        </label>
      )}
      {(hint[basis] || (initial && hasPartial(initial))) && (
        <small className="ed-full ed-hint finance-hint" aria-live="polite">
          {forecast && <strong>{forecast} per cycle. </strong>}
          {hint[basis]}
          {initial &&
            hasPartial(initial) &&
            ' The current bill has a partial payment. Amount changes apply next period.'}
        </small>
      )}
    </>
  )
}

interface PaymentProps {
  files?: Item[]
  row: Subscription
  save: (s: Subscription) => Promise<void>
}
export function PaymentForm({ row, save, close, files = [] }: PaymentProps & { close: () => void }) {
  const [busy, wait] = useState(false)
  const [err, fail] = useState('')
  const [waive, setWaive] = useState(false)
  const [origin] = useState(row)
  const partial = hasPartial(row)
  const editable = !partial && (row.basis ?? 'Exact') !== 'Exact'
  const initial =
    editable && (row.basis === 'Unknown' || (row.basis === 'Variable' && !row.cost))
      ? ''
      : String(charge(row))
  const [periodBase, changeBase] = useState(String(row.baseAmount ?? ''))
  const [customBill, manualBill] = useState(false)
  const byRate = editable && row.basis === 'Percentage' && !!row.rate && !customBill
  function billFromBase(base: string) {
    if (!base.trim() || !row.rate) return ''
    try {
      return percentageCost(Number(base), row.rate).toFixed(2)
    } catch {
      return ''
    }
  }
  const frequency = row.expenseCadence || row.cycle
  const nextMessage =
    frequency === 'Once'
      ? 'This closes the bill.'
      : frequency === 'Per event'
        ? 'This closes the current event.'
        : 'Next due ' + fmt(advance(row)) + '.'
  const [actual, setActual] = useState(initial)
  const [amount, setAmount] = useState(initial === '' ? '' : String(balance(row)))
  const [dirty, setDirty] = useState(false)
  useUnsavedGuard(dirty && !busy)
  const [receipt, attach] = useState<Receipt>()
  const receipts = files.filter((f) => f.workspace === row.workspace && !f.deleted && f.versions[0])
  const validReceipt =
    !receipt ||
    receipts.some((f) => f.id === receipt.file && f.versions.some((v) => v.id === receipt.version))
  const [discard, confirmDiscard] = useState(false)
  const due = Number(actual)
  const remaining = Math.max(0, Math.round(due * 100) - Math.round(paidSoFar(row) * 100)) / 100
  const paid = waive ? 0 : Number(amount)
  const left = (Math.round(remaining * 100) - Math.round(paid * 100)) / 100
  const moneyHere = (n: number) => money(n, row.currency)
  const maybeClose = () => {
    if (!busy) dirty ? confirmDiscard(true) : close()
  }
  const preview =
    actual === ''
      ? 'Enter the bill amount to see the balance.'
      : waive
        ? 'Waive ' + moneyHere(remaining) + '. ' + nextMessage
        : left < 0
          ? 'Enter an amount up to ' + moneyHere(remaining) + '.'
          : paid <= 0
            ? 'Enter a payment or choose to waive this period.'
            : left === 0
              ? 'Paid in full. ' + nextMessage
              : moneyHere(left) + ' will remain due on ' + fmt(row.renewal) + '.'
  return (
    <Modal title="Record payment" close={maybeClose} styleName="finance-dialog">
      <div className="finance-summary">
        <div>
          <b>
            {row.name}
            {row.plan ? ' · ' + row.plan : ''}
          </b>
          <small>
            {frequency === 'Per event'
              ? 'Per event'
              : frequency === 'Once'
                ? 'One-time expense'
                : 'Due ' + fmt(row.renewal) + ' · ' + frequency}
          </small>
        </div>
        <strong>{chargeLabel(row)}</strong>
      </div>
      <p>{enabled.demo ? 'Save a local entry. No money moves.' : 'Records the payment in your account. No money moves.'}</p>
      <form
        className="pay-form finance-form"
        onChange={() => {
          setDirty(true)
          confirmDiscard(false)
          fail('')
        }}
        onSubmit={async (e) => {
          e.preventDefault()
          if (busy) return
          const f = new FormData(e.currentTarget)
          wait(true)
          try {
            if (JSON.stringify(origin) !== JSON.stringify(row))
              throw new Error(
                'This plan changed in another tab. Reopen it to review the balance before paying.',
              )
            if (!validReceipt)
              throw Error(
                'The selected receipt is unavailable. Choose another file or remove the attachment.',
              )
            if (actual === '') throw new Error('Enter the actual bill amount.')
            await save(
              settle(row, {
                receipt,
                date: String(f.get('date')),
                amount: paid,
                waive,
                actual: due,
                billBase: byRate ? Number(periodBase) : undefined,
                note: String(f.get('note') ?? ''),
              }),
            )
          } catch (e) {
            fail(e instanceof Error ? e.message : 'Unable to save the payment.')
          } finally {
            wait(false)
          }
        }}
      >
        <div className="finance-switch">
          <button
            type="button"
            aria-pressed={!waive}
            onClick={() => {
              setWaive(false)
              fail('')
              confirmDiscard(false)
            }}
          >
            Payment
          </button>
          <button
            type="button"
            aria-pressed={waive}
            onClick={() => {
              setWaive(true)
              fail('')
              confirmDiscard(false)
            }}
          >
            Waive balance
          </button>
        </div>
        {partial && (
          <div className="finance-prior">
            Bill {moneyHere(charge(row))} · Already paid {moneyHere(paidSoFar(row))}
          </div>
        )}
        {editable && row.basis === 'Percentage' && !!row.rate && (
          <div className="finance-basis">
            <label className="label">
              Base for this period ({row.currency}) · {row.rate}%
              <input
                className="input"
                type="number"
                min="0"
                max="999999999.99"
                step="0.01"
                required={!customBill}
                disabled={customBill}
                value={periodBase}
                onChange={(e) => {
                  changeBase(e.target.value)
                  const bill = billFromBase(e.target.value)
                  setActual(bill)
                  setAmount(bill)
                }}
              />
            </label>
            <label className="row">
              <input
                type="checkbox"
                checked={customBill}
                onChange={(e) => {
                  manualBill(e.target.checked)
                  if (!e.target.checked) {
                    const bill = billFromBase(periodBase)
                    setActual(bill)
                    setAmount(bill)
                  }
                }}
              />
              Use the actual invoice instead
            </label>
          </div>
        )}
        {editable && (
          <label className="label">
            Actual bill this period ({row.currency})
            <input
              className="input"
              type="number"
              min="0"
              max="999999999.99"
              inputMode="decimal"
              name="actual"
              readOnly={byRate}
              step="0.01"
              value={actual}
              placeholder="0.00"
              required
              onChange={(e) => {
                if (amount === actual || amount === '') setAmount(e.target.value)
                setActual(e.target.value)
              }}
            />
          </label>
        )}
        {!waive && (
          <label className="label">
            Amount paid ({row.currency})
            <input
              className="input"
              name="amount"
              type="number"
              inputMode="decimal"
              required
              min="0.01"
              step="0.01"
              max={actual !== '' ? remaining : undefined}
              placeholder="Full or partial payment"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
        )}
        <label className="label">
          {waive ? 'Waiver date' : 'Payment date'}
          <input type="date" name="date" className="input" defaultValue={day()} max={day()} required />
        </label>
        <label className="label">
          {waive ? 'Reason for waiver' : 'Note (optional)'}
          <input
            className="input"
            name="note"
            maxLength={200}
            required={waive}
            placeholder={waive ? 'Why is the rest waived?' : 'Payment reference'}
          />
        </label>
        {enabled.files && (
        <label className="label">
          Supporting file · DonLoft preview (optional)
          <select
            className="input"
            value={receipt?.file || ''}
            onChange={(e) => {
              const file = receipts.find((f) => f.id === e.target.value)
              attach(file ? { file: file.id, version: file.versions[0].id, name: file.name } : undefined)
            }}
          >
            <option value="">No attachment</option>
            {!validReceipt && <option value={receipt?.file}>File unavailable</option>}
            {receipts.map((file) => (
              <option key={file.id} value={file.id}>
                {file.name} · v{file.versions.length}
              </option>
            ))}
          </select>
          <small className="finance-hint">
            {receipt
              ? 'This payment keeps the version selected here.'
              : receipts.length
                ? 'Select a file to pin its current version to this entry.'
                : 'Add a file in DonLoft to use it here.'}
          </small>
        </label>
        )}
        <div className="finance-preview" aria-live="polite">
          {preview}
        </div>
        {err && (
          <div role="alert" className="error">
            {err}
          </div>
        )}
        {discard ? (
          <div className="finance-discard">
            <span>Discard this entry?</span>
            <button type="button" className="btn" onClick={() => confirmDiscard(false)}>
              Keep editing
            </button>
            <button type="button" className="btn danger" onClick={close}>
              Discard
            </button>
          </div>
        ) : (
          <footer>
            <button type="button" className="btn" disabled={busy} onClick={maybeClose}>
              Cancel
            </button>
            <button className="btn primary" disabled={busy}>
              <Check />
              {waive ? 'Save waiver' : 'Save payment'}
            </button>
          </footer>
        )}
      </form>
    </Modal>
  )
}

export function PaymentHistory({
  row,
  save,
  readOnly = false,
  files = [],
  showFile,
  receipts,
}: PaymentProps & {
  readOnly?: boolean
  showFile?: (file: Item, version?: string) => void
  // The files the server keeps for one payment.
  receipts?: (payment: string) => ReactNode
}) {
  const [correcting, correct] = useState('')
  const [err, fail] = useState('')
  const [busy, wait] = useState(false)
  const latest = latestEntry(row)
  const total = row.payments.reduce((n, p) => n + Math.round(paymentTotal(row, p) * 100), 0) / 100
  const reversed = new Set(row.payments.map((p) => p.reversalOf))
  return (
    <div className="finance-history">
      {row.basis === 'Percentage' && row.baseAmount !== undefined && (
        <div className="metric">
          Forecast
          <b>
            {row.rate}% of {money(row.baseAmount, row.currency)}
          </b>
        </div>
      )}
      {hasPartial(row) && (
        <div className="metric">
          Outstanding<b>{money(balance(row), row.currency)}</b>
        </div>
      )}
      <details className="pay-history">
        <summary>Payment history ({row.payments.length})</summary>
        {row.payments.length > 0 ? (
          <div className="finance-ledger">
            <div className="metric">
              <ReceiptText size={16} /> Total paid<b>{money(total, row.currency)}</b>
            </div>
            {[...row.payments].reverse().map((p) => {
              const proof = p.receipt
              const attachment =
                proof &&
                files.find(
                  (f) =>
                    f.id === proof.file &&
                    f.workspace === row.workspace &&
                    !f.deleted &&
                    f.versions.some((v) => v.id === proof.version),
                )
              const label =
                p.action === 'Waiver'
                  ? 'Waived'
                  : p.action === 'Reversal'
                    ? 'Reversal'
                    : p.dueOn && !p.movedTo
                      ? 'Partial payment'
                      : 'Payment'
              return (
                <div className="finance-entry" key={p.id}>
                  <div className="finance-line">
                    <strong>
                      {label}
                      {reversed.has(p.id) ? ' · reversed' : ''}
                    </strong>
                    <b>{money(paymentTotal(row, p), p.currency ?? row.currency)}</b>
                  </div>
                  <small>
                    {fmt(p.date)}
                    {p.dueOn ? ' · Due ' + fmt(p.dueOn) : ''}
                    {p.waived ? ' · Waiver ' + money(p.waived, row.currency) : ''}
                  </small>
                  {p.billBase !== undefined && (
                    <small>
                      {p.billRate}% of {money(p.billBase, p.currency ?? row.currency)}
                    </small>
                  )}
                  {p.note && <span>{p.note}</span>}
                  {proof &&
                    (attachment && showFile ? (
                      <button
                        type="button"
                        className="finance-link text-btn"
                        onClick={() => showFile(attachment, proof.version)}
                      >
                        <ReceiptText size={16} />
                        View receipt · {proof.name}
                      </button>
                    ) : (
                      <small>Receipt unavailable · {proof.name}</small>
                    ))}
                  {p.action !== 'Reversal' && receipts?.(p.id)}
                  {!readOnly &&
                    latest?.id === p.id &&
                    (correcting === p.id ? (
                      <form
                        className="finance-correction"
                        onSubmit={async (e) => {
                          e.preventDefault()
                          if (busy) return
                          const form = new FormData(e.currentTarget)
                          wait(true)
                          try {
                            await save(reverseEntry(row, p.id, String(form.get('reason') ?? '')))
                            correct('')
                          } catch (e) {
                            fail(e instanceof Error ? e.message : 'Could not reverse entry.')
                          } finally {
                            wait(false)
                          }
                        }}
                      >
                        <small>
                          Reverse this entry in its original month and keep both lines in history.
                          {p.dueOn && p.movedTo && p.dueOn !== p.movedTo
                            ? ' The due date will return from ' +
                              fmt(p.movedTo) +
                              ' to ' +
                              fmt(p.dueOn) +
                              ' (' +
                              p.cycleAtEntry +
                              ').'
                            : ''}{' '}
                          Record the corrected payment separately.
                        </small>
                        <label className="label">
                          Correction reason
                          <input
                            className="input"
                            name="reason"
                            required
                            maxLength={200}
                            placeholder="e.g. Duplicate entry"
                          />
                        </label>
                        {err && (
                          <div role="alert" className="error">
                            {err}
                          </div>
                        )}
                        <div className="finance-discard">
                          <button
                            type="button"
                            disabled={busy}
                            className="btn"
                            onClick={() => correct('')}
                          >
                            Cancel
                          </button>
                          <button className="btn danger" disabled={busy}>
                            Confirm reversal
                          </button>
                        </div>
                      </form>
                    ) : (
                      <button
                        type="button"
                        className="text-btn finance-link"
                        onClick={() => {
                          correct(p.id)
                          fail('')
                        }}
                      >
                        <RotateCcw size={15} /> Reverse latest entry
                      </button>
                    ))}
                </div>
              )
            })}
          </div>
        ) : (
          <p>No payments recorded.</p>
        )}
      </details>
    </div>
  )
}
