import { useState } from 'react'
import { PaymentForm, PaymentHistory } from './Finance'
import { chargeLabel } from '../lib/finance'
import { ScheduleDetail } from './Calendar'
import { isExpense, canLog, canPayExpense, expensePlan, applyExpenseLedger } from '../lib/obligations'
import { scheduleOf, activeRecord } from '../lib/schedule'
import { Workflow } from './Team'
import { canEdit, reviewState } from '../lib/team'
import { departments } from '../lib/views'
import { linkedHistory } from '../lib/workspace'
import type { RecordItem } from '../lib/tracker'
import { Pencil, ExternalLink, Plus, Star, Paperclip, Check, CalendarCheck, Trash2 } from 'lucide-react'
import {
  type Entry,
  type Subscription,
  type Catalog,
  day,
  money,
  monthly,
  advance,
} from '../lib/tracker'
import { type Item, id, when } from '../lib/types'
import { Logo, calendar, relative, moment } from './Overview'
import { Modal, Icon, TypeIcon } from './Kit'
import { RecordValues } from './RecordFields'
import { EmailChoiceSection } from './ReminderEmails'
import { FileSection, useAttachments } from './Attachments'
export function RecordDetail({
  row,
  catalog,
  files,
  close,
  edit,
  open,
  showFile,
  star,
  addPlan,
  save,
  remove,
  paying = false,
  update,
  saveRecord,
  addRelated,
}: {
  row: Entry
  catalog: Catalog
  files: Item[]
  close: () => void
  edit: () => void
  open: (x: Entry) => void
  showFile: (x: Item, version?: string) => void
  star: () => void
  addPlan: () => void
  save: (s: Subscription) => Promise<void>
  remove: () => void
  paying?: boolean
  saveRecord: (r: RecordItem) => Promise<void>
  update: (c: Catalog, action: string) => Promise<void>
  addRelated: (parent: Entry, service: boolean) => void
}) {
  const [pay, set] = useState(paying)
  const readOnly = !canEdit(catalog, row)
  const shelf = useAttachments({ id: row.id, kind: row.kind, workspace: row.workspace }, row.modified)
  const receipts = (payment: string) => <FileSection shelf={shelf} payment={payment} />
  const operational = canLog(catalog, row)
  const bill = row.kind === 'record' && isExpense(row) ? expensePlan(row) : undefined
  const saveBill = async (ledger: Subscription) => {
    if (row.kind !== 'record' || !operational) throw Error('This expense is read-only.')
    await saveRecord(applyExpenseLedger(row, ledger))
    set(false)
  }
  const activity = linkedHistory(row, catalog.entries)
  const parent = catalog.entries.find((e) => e.id === row.relatedId && !e.deleted)
  const services = activity.filter(
    (e) => e.template.id === e.workspace + '-service' && e.status === 'Complete',
  )
  const linked = catalog.entries.filter(
    (x) =>
      !x.deleted &&
      (row.kind === 'tool'
        ? x.kind === 'subscription' && x.toolId === row.id
        : row.kind === 'subscription' && row.toolId === x.id),
  )
  const memberships = catalog.collections.filter((c) => row.collections.includes(c.id))
  if (pay && bill && row.kind === 'record' && operational && canPayExpense(row))
    return <PaymentForm files={files} row={bill} close={() => set(false)} save={saveBill} />
  if (pay && row.kind === 'subscription' && !readOnly)
    return <PaymentForm files={files} row={row} close={close} save={save} />
  return (
    <Modal
      title={
        row.kind === 'tool'
          ? 'Tool details'
          : row.kind === 'subscription'
            ? 'Subscription details'
            : 'Record details'
      }
      close={close}
      styleName="record-detail"
    >
      <div className="entity-head">
        <Logo row={row} />
        <div>
          <h2>{row.name}</h2>
          <small>{[row.category, ...departments(row)].filter(Boolean).join(' · ')}</small>
        </div>
        {!readOnly && (
          <Icon
            label={row.favorite ? 'Remove from starred' : 'Add to starred'}
            className="push"
            onClick={star}
          >
            <Star
              fill={row.favorite ? '#ffbc33' : 'none'}
              color={row.favorite ? '#c18200' : 'currentColor'}
            />
          </Icon>
        )}
      </div>
      {row.kind === 'record' && reviewState(row) === 'Returned' && (
        <p className="review-note">
          Returned by {row.reviews?.at(-1)?.by} on {moment(row.reviews!.at(-1)!.at)}: {row.reviews?.at(-1)?.note}
          {!readOnly && ' Edit it, then resubmit it under Review.'}
        </p>
      )}
      <div className="entry-stamp">
        <span>Added {when(row.created ?? row.modified)}</span>
        <span>Updated {when(row.modified)}</span>
      </div>
      {row.description && <p>{row.description}</p>}
      {(row.branch || row.assignee) && (
        <div className="metric">
          Assigned to<b>{[row.assignee, row.branch].filter(Boolean).join(' · ')}</b>
        </div>
      )}
      {parent && (
        <button className="metric text-btn wide" onClick={() => open(parent)}>
          Related item<b>{parent.name}</b>
        </button>
      )}
      <div className="metric">
        Status<b>{row.status}</b>
      </div>
      {row.kind === 'tool' && (
        <>
          <div className="metric">
            Access<b>{row.access}</b>
          </div>
          {row.website && /^https?:\/\//i.test(row.website) && (
            <a target="_blank" rel="noreferrer" className="metric text-btn" href={row.website}>
              <span className="truncate">{row.website}</span>
              <ExternalLink size={16} />
            </a>
          )}
        </>
      )}
      {row.kind === 'record' && (
        <>
          <h3>
            {row.template.name} · v{row.template.version}
          </h3>
          <RecordValues
            record={row}
            entries={catalog.entries.filter((e) => !e.deleted)}
            files={files}
            open={open}
            showFile={showFile}
          />
          {reviewState(row) === 'Approved' && operational && (
            <p className="review-note">
              Approved fields are locked. New {bill ? 'payments' : 'follow-ups'} are logged separately.
            </p>
          )}
          <ScheduleDetail row={row} save={saveRecord} readOnly={!operational} />
          {!['off', 'event'].includes(scheduleOf(row).source) && (
            <EmailChoiceSection target={{ id: row.id, kind: 'record', workspace: row.workspace }} />
          )}
          {bill && (
            <section className="expense-finance">
              <div className="metric">
                <span>
                  {scheduleOf(row).closed
                    ? 'Settled'
                    : bill.expenseCadence === 'Per event'
                      ? 'Per event'
                      : 'Current bill'}
                </span>
                <b>{scheduleOf(row).closed ? 'Closed' : chargeLabel(bill)}</b>
              </div>
              {operational && canPayExpense(row) && (
                <button className="btn primary wide record-pay" onClick={() => set(true)}>
                  <CalendarCheck />
                  Record payment
                </button>
              )}
              {operational && !activeRecord(row) && (
                <small>Payments are available for a completed expense outside pending review.</small>
              )}
              <PaymentHistory
                files={files}
                showFile={showFile}
                row={bill}
                save={saveBill}
                readOnly={!operational || !activeRecord(row)}
                receipts={receipts}
              />
            </section>
          )}
          <Workflow row={row} catalog={catalog} update={update} files={files} showFile={showFile} />
        </>
      )}
      {row.kind === 'subscription' && (
        <>
          <div className="metric">
            Plan
            <b>
              {row.plan ? row.plan + ' · ' : ''}
              {row.seats} seat{row.seats === 1 ? '' : 's'}
            </b>
          </div>
          <div className="metric">
            Billing
            <b>
              {chargeLabel(row)} · {row.cycle}
            </b>
          </div>
          {row.cycle !== 'Monthly' && row.basis !== 'Unknown' && (
            <div className="metric">
              Monthly equivalent<b>{money(monthly(row), row.currency)}</b>
            </div>
          )}
          <div className="metric">
            {row.status === 'Active' ? 'Next renewal' : 'Scheduled date'}
            <b>
              {calendar(row.renewal)} {row.status === 'Active' ? ' · ' + relative(row.renewal) : ''}
            </b>
          </div>
          {row.cancelBy && (
            <div className="metric">
              Last day to cancel
              <b>
                {calendar(row.cancelBy)}
                {row.status === 'Active' &&
                  ' · ' + (row.cancelBy < day() ? 'Passed' : relative(row.cancelBy))}
              </b>
            </div>
          )}
          {row.trialEnds && (
            <div className="metric">
              {row.trialEnds < day() ? 'Trial ended' : 'Trial ends'}
              <b>
                {calendar(row.trialEnds)}
                {row.status === 'Active' && row.trialEnds >= day() && ' · ' + relative(row.trialEnds)}
              </b>
            </div>
          )}
          {row.autoRenew !== undefined && (
            <div className="metric">
              Renews automatically<b>{row.autoRenew ? 'Yes' : 'No'}</b>
            </div>
          )}
          {row.status === 'Active' && (
            <EmailChoiceSection target={{ id: row.id, kind: 'subscription', workspace: row.workspace }} />
          )}
          {!readOnly && row.status === 'Active' && (
            <button className="btn primary wide record-pay" onClick={() => set(true)}>
              <CalendarCheck />
              Record payment
            </button>
          )}
          <PaymentHistory
            files={files}
            showFile={showFile}
            row={row}
            save={save}
            readOnly={readOnly}
            receipts={receipts}
          />
        </>
      )}
      {linked.map((x) => (
        <button className="metric text-btn wide" key={x.id} onClick={() => open(x)}>
          {x.kind === 'subscription' ? 'Subscription' : 'Linked tool'}
          <b>
            {x.name} {x.kind === 'subscription' ? '· ' + x.plan : ''}
          </b>
        </button>
      ))}
      {!readOnly && row.kind === 'tool' && (
        <button className="btn record-pay" onClick={addPlan}>
          <Plus />
          Add subscription
        </button>
      )}
      {row.kind !== 'subscription' && (
        <>
          {activity.length > 0 && (
            <section className="history-stack">
              <h3>Linked history · {activity.length}</h3>
              {!!services.length && (
                <div className="metric">
                  Recorded parts cost
                  <b>
                    {money(
                      services.reduce((n, x) => n + (Number(x.values.total) || 0), 0),
                      'GHS',
                    )}
                  </b>
                </div>
              )}
              {activity.map((x) => (
                <button key={x.id} className="metric wide" onClick={() => open(x)}>
                  <span>
                    {x.name}
                    <small>
                      {x.template.name} · {x.status}
                    </small>
                  </span>
                  <b>
                    {typeof x.values.date === 'string' && x.values.date
                      ? calendar(x.values.date)
                      : calendar(day(new Date(x.modified)))}
                  </b>
                </button>
              ))}
            </section>
          )}
          {canEdit(catalog) && (
            <div className="row link-buttons">
              <button className="btn" onClick={() => addRelated(row, false)}>
                <Plus />
                Linked record
              </button>
              {row.kind === 'record' && row.template.id === row.workspace + '-asset' && (
                <button className="btn" onClick={() => addRelated(row, true)}>
                  <Plus />
                  Service visit
                </button>
              )}
            </div>
          )}
        </>
      )}
      {memberships.length > 0 && (
        <div className="metric">
          Collections<b>{memberships.map((c) => c.name).join(', ')}</b>
        </div>
      )}
      <FileSection shelf={shelf} />
      {row.attachments.length > 0 && (
        <>
          <h3>Attachments · DonLoft preview</h3>
          {row.attachments.map((key) => {
            const f = files.find((x) => x.id === key)
            return f ? (
              <button key={key} className="link-file" onClick={() => showFile(f)}>
                <TypeIcon item={f} />
                <span className="truncate">
                  {f.name}
                  <small>
                    {row.pins?.[key]
                      ? f.versions.some((v) => v.id === row.pins?.[key])
                        ? 'Pinned · Version ' +
                          (f.versions.length - f.versions.findIndex((v) => v.id === row.pins?.[key])) +
                          (f.versions[0].id !== row.pins[key] ? ' · Newer version available' : '')
                        : 'Pinned version unavailable'
                      : 'DonLoft preview'}
                  </small>
                </span>
                <Paperclip size={16} />
              </button>
            ) : (
              <p key={key}>File unavailable. Check the file trash.</p>
            )
          })}
        </>
      )}
      {!readOnly ? (
        <footer>
          <button className="btn danger" onClick={remove}>
            <Trash2 />
            Move to trash
          </button>
          <button className="btn primary" onClick={edit}>
            <Pencil />
            Edit
          </button>
        </footer>
      ) : (
        <p className="locked-note">
          Read-only ·{' '}
          {row.kind === 'record' && reviewState(row) !== 'Open' ? reviewState(row) : 'Limited access'}
        </p>
      )}
    </Modal>
  )
}
