'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowUpRight, Check, Copy, File, Link2, LockKeyhole, Monitor, UserRound, X } from 'lucide-react'
import { current, id, type Grant, type Item, type Update } from '../lib/types'
import './share.css'

type Props = { item: Item; update: Update; notify: (message: string) => void }
const hour = 60 * 60 * 1000

function Role({
  value,
  label,
  change,
  disabled,
}: {
  value: Grant['role']
  label: string
  change: (role: Grant['role']) => void
  disabled: boolean
}) {
  return (
    <select
      className="share-role"
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(e) => change(e.target.value === 'Editor' ? 'Editor' : 'Viewer')}
    >
      <option>Viewer</option>
      <option>Editor</option>
    </select>
  )
}

function FileSharing({ item, update, notify }: Props) {
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Grant['role']>('Viewer')
  const [duration, setDuration] = useState(24 * 7)
  const [download, setDownload] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [manualCopy, setManualCopy] = useState(false)
  const address = useRef<HTMLInputElement>(null)
  const [now, setNow] = useState(() => Date.now())
  const latest = current(item)
  const { link, grants, name } = item
  const pinned = link && item.versions.findIndex((v) => v.id === link.version)
  const expired = link && (link.expires <= now || pinned === -1)
  const route = link ? '#/s/' + encodeURIComponent(link.key) : ''
  const url = route && typeof window !== 'undefined' ? new URL(route, location.href).href : ''

  const expires = link?.expires
  useEffect(() => {
    if (!expires) return
    let timer: number
    function checkExpiry() {
      window.clearTimeout(timer)
      const time = Date.now()
      setNow(time)
      if (expires && expires > time) {
        timer = window.setTimeout(checkExpiry, Math.min(2147483647, expires - time + 50))
      }
    }
    checkExpiry()
    window.addEventListener('focus', checkExpiry)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', checkExpiry)
    }
  }, [expires])

  useEffect(() => {
    setManualCopy(false)
    setCopied(false)
  }, [url])

  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 2200)
    return () => window.clearTimeout(timer)
  }, [copied])

  async function save(patch: Partial<Item>, action: string) {
    if (saving) return false
    setSaving(true)
    setError('')
    try {
      if (await update(patch, action)) return true
    } catch {
      // Keep the entered values so the user can retry the same change.
    } finally {
      setSaving(false)
    }
    setError('Could not save these sharing changes. Please try again.')
    return false
  }

  async function addPerson(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = email.trim().toLowerCase()
    if (!value) return
    if (grants.some((g) => g.email.toLowerCase() === value)) {
      setError('This person already has access. Change their role below.')
      return
    }
    if (await save({ grants: [...grants, { email: value, role }] }, 'Added a person to ' + name)) {
      setEmail('')
      setRole('Viewer')
      notify('Person added to the preview')
    }
  }

  async function copyLink() {
    if (!link || Date.now() >= link.expires) {
      setNow(Date.now())
      return
    }
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setManualCopy(false)
      notify('Local link copied')
    } catch {
      setManualCopy(true)
      address.current?.focus()
      address.current?.select()
    }
  }

  async function createLink() {
    if (!latest) return
    const newLink = { key: id(), version: latest.id, expires: Date.now() + duration * hour, download }
    if (await save({ link: newLink }, 'Created a link for ' + name)) notify('Local link created')
  }

  if (!latest || item.deleted) return <p>Choose an active file to manage access.</p>
  if (item.owner)
    return <p>Only {item.owner} can share this file. Make a copy to share your own version.</p>

  return (
    <div className="share-panel">
      <div className="share-filename">
        <File size={16} aria-hidden /> <span title={name}>{name}</span>
      </div>
      <div className="share-note">
        <Monitor size={16} aria-hidden />
        <span>Sharing is simulated in this browser only. No emails are sent. Use sample addresses.</span>
      </div>

      <section aria-label="People with access">
        <h3>People with access</h3>
        <form className="share-add" onSubmit={addPerson}>
          <input
            className="input"
            aria-label="Email address"
            type="email"
            placeholder="Email address"
            required
            autoComplete="off"
            maxLength={254}
            disabled={saving}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value)
              setError('')
            }}
          />
          <Role value={role} label="New person’s role" change={setRole} disabled={saving} />
          <button className="btn" disabled={saving || !email.trim()} type="submit">
            Add
          </button>
        </form>
        {error && (
          <div className="share-error" role="alert">
            {error}
          </div>
        )}
        <div className="share-members">
          <div className="share-member">
            <span className="share-avatar">
              <UserRound size={15} aria-hidden />
            </span>
            <span className="share-identity">You</span>
            <span className="share-owner">Owner</span>
          </div>
          {grants.map((person) => (
            <div key={person.email} className="share-member">
              <span className="share-avatar" aria-hidden>
                {person.email.slice(0, 1).toUpperCase()}
              </span>
              <span className="share-identity" title={person.email}>
                {person.email}
              </span>
              <Role
                value={person.role}
                label={'Role for ' + person.email}
                disabled={saving}
                change={(next) =>
                  void save(
                    { grants: grants.map((g) => (g.email === person.email ? { ...g, role: next } : g)) },
                    'Changed access to ' + name,
                  )
                }
              />
              <button
                className="icon-btn"
                type="button"
                aria-label={'Remove ' + person.email}
                title="Remove access"
                disabled={saving}
                onClick={async () => {
                  if (
                    await save(
                      { grants: grants.filter((g) => g.email !== person.email) },
                      'Removed a person from ' + name,
                    )
                  )
                    notify('Person removed')
                }}
              >
                <X size={15} aria-hidden />
              </button>
            </div>
          ))}
        </div>
      </section>

      <section aria-label="Link access" className="share-link">
        <h3>
          {link && !expired ? <Link2 size={17} aria-hidden /> : <LockKeyhole size={16} aria-hidden />}{' '}
          Link access
        </h3>
        {!link || expired ? (
          <>
            <p>
              {expired ? 'This link is no longer active. ' : ''}Create a local link to version{' '}
              {item.versions.length}. Later edits stay private.
            </p>
            <div className="share-options">
              <label>
                Expires in
                <select
                  aria-label="Link expiry"
                  value={duration}
                  disabled={saving}
                  onChange={(e) => setDuration(Number(e.target.value))}
                >
                  <option value={1}>1 hour</option>
                  <option value={24}>1 day</option>
                  <option value={24 * 7}>7 days</option>
                  <option value={24 * 30}>30 days</option>
                </select>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={download}
                  disabled={saving}
                  onChange={(e) => setDownload(e.target.checked)}
                />
                Show download button
              </label>
            </div>
            <button className="btn primary" type="button" disabled={saving} onClick={createLink}>
              <Link2 size={16} aria-hidden />
              {expired ? 'Create new link' : 'Create link'}
            </button>
          </>
        ) : (
          <>
            <p>
              Version {item.versions.length - (pinned ?? 0)} of {item.versions.length} · Expires{' '}
              {new Date(link.expires).toLocaleString('en-GB', {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </p>
            {pinned !== 0 && (
              <p>This links to a previous version. Revoke and create a link to share the latest file.</p>
            )}
            <div className="share-copy">
              <input
                className="input"
                aria-label="Local link"
                ref={address}
                readOnly
                value={url}
                onFocus={(e) => e.target.select()}
              />
              <button type="button" className="btn primary" onClick={copyLink}>
                {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
                {copied ? 'Copied' : 'Copy link'}
              </button>
            </div>
            {manualCopy && (
              <p role="status">Copy the selected link using your browser’s Copy command.</p>
            )}
            <div className="share-options">
              <label>
                <input
                  type="checkbox"
                  checked={link.download}
                  disabled={saving}
                  onChange={(e) =>
                    void save(
                      { link: { ...link, download: e.target.checked } },
                      'Updated link settings for ' + name,
                    )
                  }
                />
                Show download button
              </label>
              <a href={route}>
                Open link
                <ArrowUpRight size={15} aria-hidden />
              </a>
            </div>
          </>
        )}
        {link && (
          <button
            type="button"
            className="share-revoke"
            disabled={saving}
            onClick={async () => {
              if (await save({ link: undefined }, 'Revoked a link for ' + name)) {
                setDownload(false)
                notify('Link revoked')
              }
            }}
          >
            {expired ? 'Remove expired link' : 'Revoke link'}
          </button>
        )}
      </section>
    </div>
  )
}

export default function SharePanel(props: Props) {
  return <FileSharing key={props.item.id} {...props} />
}
