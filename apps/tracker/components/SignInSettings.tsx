import { useEffect, useState } from 'react'
import { type SignInOptions, accessLobbyPath, disconnectAccessLobby, signInOptions } from '../lib/account'

// Connect or disconnect AccessLobby, in Preferences. Nothing shows while the
// server has no AccessLobby sign-in.
export function SignInSettings({ notify }: { notify: (message: string) => void }) {
  const [options, setOptions] = useState<SignInOptions>()
  const [asking, ask] = useState(false)
  const [pending, wait] = useState(false)
  const [error, warn] = useState('')
  useEffect(() => {
    signInOptions().then(setOptions, () => {})
  }, [])
  if (!options?.accessLobby) return null
  async function disconnect() {
    wait(true)
    warn('')
    try {
      await disconnectAccessLobby()
      // Someone who came in through AccessLobby is signed out by this.
      if (options!.viaAccessLobby) return location.reload()
      setOptions({ ...options!, connected: false })
      ask(false)
      notify('AccessLobby disconnected')
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Something went wrong. Please try again.')
    } finally {
      wait(false)
    }
  }
  const removable = options.passwords && options.hasPassword
  return (
    <fieldset className="tt-prefs-theme">
      <legend>Sign-in</legend>
      {!options.connected ? (
        <>
          <p>Connect AccessLobby to sign in without your Tool Tracker password. You’ll sign in there once.</p>
          <a className="btn" href={accessLobbyPath('connect')}>
            Connect AccessLobby
          </a>
        </>
      ) : asking ? (
        <>
          <p>
            You’ll sign in with your Tool Tracker password again. Devices signed in through AccessLobby are
            signed out.
          </p>
          <div>
            <button className="btn" type="button" disabled={pending} onClick={() => ask(false)}>
              Keep connected
            </button>
            <button className="btn" type="button" disabled={pending} onClick={disconnect}>
              {pending ? 'Please wait…' : 'Disconnect'}
            </button>
          </div>
        </>
      ) : (
        <>
          <p>
            AccessLobby is connected.{' '}
            {options.web && <a href={options.web + '/identity'}>Manage your AccessLobby account</a>}
          </p>
          {removable && (
            <button className="btn" type="button" onClick={() => ask(true)}>
              Disconnect AccessLobby
            </button>
          )}
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  )
}
