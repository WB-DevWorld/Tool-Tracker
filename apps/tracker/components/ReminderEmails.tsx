import { useEffect, useState } from 'react'
import { Mail } from 'lucide-react'
import {
  AFTER,
  BEFORE,
  MAX_AFTER,
  MAX_BEFORE,
  SUGGESTED,
  dayLabel,
  describe,
  toggleDay,
  type EmailChoice,
  type EmailDays,
  type EmailDefaults,
  type EmailTarget,
  type ReminderEmails,
} from '../lib/reminderEmails'
import { reminderEmails } from '../lib/store'
import './reminderEmails.css'

const failure = (e: unknown) => (e instanceof Error ? e.message : 'Could not save. Try again.')

function status(live: boolean, sending: boolean) {
  if (!live) return 'This preview keeps your choices in this browser and sends no email.'
  if (!sending) return 'Emails start once the email service is set up. Your choices are saved now.'
  return 'Emails go to the address you sign in with.'
}

// Day buttons: up to 5 before the due date and 3 after it.
function DayPicker({ days, change, disabled }: { days: EmailDays; change: (d: EmailDays) => void; disabled?: boolean }) {
  const [error, fail] = useState('')
  function flip(n: number, after: boolean) {
    try {
      fail('')
      change(
        after
          ? { ...days, after: toggleDay(days.after, n, MAX_AFTER, true) }
          : { ...days, before: toggleDay(days.before, n, MAX_BEFORE) },
      )
    } catch (e) {
      fail(failure(e))
    }
  }
  return (
    <div className="re-days">
      {([false, true] as const).map((after) => (
        <fieldset key={String(after)}>
          <legend>
            {after ? 'After the due date' : 'Before the due date'}{' '}
            <small>(up to {after ? MAX_AFTER : MAX_BEFORE})</small>
          </legend>
          <div>
            {(after ? AFTER : BEFORE).map((n) => (
              <button
                type="button"
                className="btn"
                key={n}
                disabled={disabled}
                aria-pressed={(after ? days.after : days.before).includes(n)}
                onClick={() => flip(n, after)}
              >
                {dayLabel(n, after)}
              </button>
            ))}
          </div>
        </fieldset>
      ))}
      {error && (
        <p className="danger" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

// Preferences: email defaults for everything the person is responsible for.
export function EmailDefaultsForm({
  notify,
  api = reminderEmails(),
}: {
  notify: (message: string) => void
  api?: ReminderEmails
}) {
  const [saved, keep] = useState<EmailDefaults>()
  const [form, edit] = useState<EmailDays & { enabled: boolean }>({ enabled: false, ...SUGGESTED })
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  useEffect(() => {
    let live = true
    api
      .defaults()
      .then((d) => {
        if (!live) return
        keep(d)
        edit({ enabled: d.enabled, before: d.before, after: d.after })
      })
      .catch((e) => live && fail(failure(e)))
    return () => {
      live = false
    }
  }, [api])
  async function save() {
    if (form.enabled && !form.before.length && !form.after.length)
      return fail('Choose at least one day, or switch emails off.')
    wait(true)
    fail('')
    try {
      keep(await api.saveDefaults(form))
      notify('Reminder emails saved')
    } catch (e) {
      fail(failure(e))
    } finally {
      wait(false)
    }
  }
  if (!saved && !error) return <p className="re-note">Loading your reminder emails…</p>
  return (
    <form
      className="re-form"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <label className="re-switch">
        <input
          type="checkbox"
          checked={form.enabled}
          onChange={(e) => edit({ ...form, enabled: e.target.checked })}
        />
        Email me about reminders I'm responsible for
      </label>
      <small className="re-note">
        That is work assigned to you, or that you added and nobody else is assigned to. You can choose differently
        for any one reminder from its details.
      </small>
      <DayPicker days={form} change={(d) => edit({ ...form, ...d })} disabled={!form.enabled} />
      <small className="re-note">{status(api.live, !!saved?.sending)}</small>
      {error && (
        <p className="danger" role="alert">
          {error}
        </p>
      )}
      <footer>
        <button className="btn primary" disabled={busy}>
          Save reminder emails
        </button>
      </footer>
    </form>
  )
}

const MODES: [EmailChoice['mode'], string][] = [
  ['default', 'My defaults'],
  ['off', 'No emails'],
  ['custom', 'Choose days'],
]

// One reminder's emails, in a record's or subscription's details.
export function EmailChoiceSection({
  target,
  api = reminderEmails(),
}: {
  target: EmailTarget
  api?: ReminderEmails
}) {
  const [choice, set] = useState<EmailChoice>()
  const [saved, keep] = useState<EmailChoice>()
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const [open, show] = useState(false)
  useEffect(() => {
    if (!open) return
    let live = true
    api
      .choice(target)
      .then((c) => {
        if (!live) return
        set(c)
        keep(c)
      })
      .catch((e) => live && fail(failure(e)))
    return () => {
      live = false
    }
  }, [api, open, target.id, target.kind, target.workspace])
  async function save() {
    if (!choice) return
    if (choice.mode === 'custom' && !choice.before.length && !choice.after.length)
      return fail('Choose at least one day, or pick No emails.')
    wait(true)
    fail('')
    try {
      const next = choice.mode === 'custom' ? choice : { mode: choice.mode, before: [], after: [] }
      keep(await api.choose(target, next))
    } catch (e) {
      fail(failure(e))
    } finally {
      wait(false)
    }
  }
  const changed = JSON.stringify(choice) !== JSON.stringify(saved)
  return (
    <details className="re-choice" onToggle={(e) => show((e.target as HTMLDetailsElement).open)}>
      <summary>
        <Mail size={16} /> Email reminders
        {saved && (
          <small>
            {saved.mode === 'default' ? 'Your defaults' : saved.mode === 'off' ? 'None' : describe(saved)}
          </small>
        )}
      </summary>
      {!choice && !error && <p className="re-note">Loading…</p>}
      {choice && (
        <>
          <div className="re-modes" role="radiogroup" aria-label="Emails for this reminder">
            {MODES.map(([mode, label]) => (
              <button
                type="button"
                role="radio"
                className="btn"
                key={mode}
                aria-checked={choice.mode === mode}
                onClick={() =>
                  set({
                    mode,
                    ...(mode === 'custom' && !choice.before.length && !choice.after.length ? SUGGESTED : choice),
                  })
                }
              >
                {label}
              </button>
            ))}
          </div>
          {choice.mode === 'custom' && <DayPicker days={choice} change={(d) => set({ ...choice, ...d })} />}
          <small className="re-note">
            {choice.mode === 'default'
              ? 'Your defaults from Preferences apply if this is yours.'
              : choice.mode === 'off'
                ? 'You get no emails about this one.'
                : 'You get these emails even if someone else is responsible.'}
          </small>
          {changed && (
            <button type="button" className="btn primary" disabled={busy} onClick={() => void save()}>
              Save
            </button>
          )}
        </>
      )}
      {error && (
        <p className="danger" role="alert">
          {error}
        </p>
      )}
    </details>
  )
}
