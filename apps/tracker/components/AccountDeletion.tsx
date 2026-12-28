import { useCallback, useEffect, useRef, useState } from 'react'
import {
  type AccountDeletion,
  askDeletion,
  deletionStatus,
  handOverText,
  pendingText,
  warningText,
  withdrawDeletion,
} from '../lib/accountDeletion'
import './accountDeletion.css'

export type DeletionControl = {
  status?: AccountDeletion
  busy: boolean
  error: string
  load: () => Promise<void>
  // True when it worked.
  ask: () => Promise<boolean>
  withdraw: () => Promise<boolean>
}

// One state for the notice on the page and the choice in Preferences.
export function useAccountDeletion(on: boolean): DeletionControl {
  const [status, set] = useState<AccountDeletion>()
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const run = useCallback(async (work: () => Promise<AccountDeletion>) => {
    wait(true)
    warn('')
    try {
      set(await work())
      return true
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Something went wrong. Please try again.')
      return false
    } finally {
      wait(false)
    }
  }, [])
  const load = useCallback(async () => {
    // Nothing on the page depends on this, so a failure stays quiet here;
    // Preferences asks again when it opens.
    await deletionStatus().then(set, () => {})
  }, [])
  useEffect(() => {
    if (on) void load()
  }, [on, load])
  return {
    status,
    busy,
    error,
    load,
    ask: useCallback(() => run(askDeletion), [run]),
    withdraw: useCallback(() => run(withdrawDeletion), [run]),
  }
}

// On every page while a request waits, so nobody is surprised by the day.
export function DeletionNotice({ control }: { control: DeletionControl }) {
  const { status, busy, error, withdraw } = control
  if (!status?.request) return null
  return (
    <section className="ad-notice" aria-label="Account deletion">
      <p>
        <b>{pendingText(status)}</b> {handOverText(status)}
      </p>
      <button className="btn" type="button" disabled={busy} onClick={() => void withdraw()}>
        Keep my account
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}

// In Preferences.
export function DeletionSettings({
  control,
  notify,
}: {
  control: DeletionControl
  notify: (message: string) => void
}) {
  const { status, busy, error, load, ask, withdraw } = control
  const [asking, consider] = useState(false)
  const box = useRef<HTMLFieldSetElement>(null)
  useEffect(() => void load(), [load])
  if (!status) return null
  const blocked = handOverText(status)
  // The button just used is gone, so the keyboard stays in this part.
  const done = (message: string) => {
    consider(false)
    box.current?.focus()
    notify(message)
  }
  return (
    <fieldset className="ad-settings" ref={box} tabIndex={-1}>
      <legend>Delete account</legend>
      {status.request ? (
        <>
          <p>
            {pendingText(status)} {blocked}
          </p>
          <button
            className="btn"
            type="button"
            disabled={busy}
            onClick={async () => (await withdraw()) && done('Your account stays')}
          >
            Keep my account
          </button>
        </>
      ) : blocked ? (
        <p>{blocked}</p>
      ) : asking ? (
        <>
          <p>{warningText(status)}</p>
          <ul>
            <li>Your personal workspace goes, and any team that only you are in.</li>
            <li>Work you added to a team with other members stays with that team, without your name.</li>
            <li>Your AccessLobby account, if you have one, is separate and stays.</li>
            <li>Want a copy first? Use Settings, then Backup and restore.</li>
          </ul>
          <div>
            <button className="btn" type="button" disabled={busy} autoFocus onClick={() => consider(false)}>
              Keep my account
            </button>
            <button
              className="btn danger"
              type="button"
              disabled={busy}
              onClick={async () => (await ask()) && done('Request saved')}
            >
              {busy ? 'Please wait…' : 'Yes, delete my account'}
            </button>
          </div>
        </>
      ) : (
        <button className="btn" type="button" onClick={() => consider(true)}>
          Delete my account
        </button>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  )
}
