import { useEffect, useId, useState } from 'react'
import { Sparkles } from 'lucide-react'
import {
  LABELS,
  MAX_TEXT,
  MIN_TEXT,
  draftError,
  type Draft,
  type DraftField,
  type DraftKind,
} from '../lib/drafts'
import { drafts } from '../lib/store'
import type { Workspace } from '../lib/types'
import './fillFromText.css'

export type Filled = { filled: DraftField[]; missing: DraftField[] }

// Paste a receipt, invoice or email, and the form below is filled in for the
// person to check. Shown only where the server has it switched on.
export function FillFromText({
  kind,
  workspace,
  apply,
  api = drafts(),
}: {
  kind: DraftKind
  workspace: Workspace
  // Puts the draft in the form and says which fields it filled.
  apply: (draft: Draft) => Filled
  api?: ReturnType<typeof drafts>
}) {
  const [on, turn] = useState(false)
  const [open, show] = useState(false)
  const [text, type] = useState('')
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const [result, keep] = useState<Filled & { quotes: Draft['quotes'] }>()
  const note = useId()
  useEffect(() => {
    let live = true
    api
      ?.available()
      .then((yes) => live && turn(yes))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [api])
  if (!api || !on) return null
  // While it reads, the button and the text stay focusable: disabling them
  // would drop the keyboard out of the dialog.
  async function read() {
    if (busy) return
    wait(true)
    fail('')
    keep(undefined)
    try {
      const draft = await api!.read(workspace, kind, text.trim())
      keep({ ...apply(draft), quotes: draft.quotes })
    } catch (e) {
      fail(draftError(e))
    } finally {
      wait(false)
    }
  }
  if (!open)
    return (
      <button type="button" className="btn ft-open" onClick={() => show(true)}>
        <Sparkles size={15} aria-hidden /> Fill from text
      </button>
    )
  return (
    <section className="ft" aria-label="Fill from text">
      <label className="label">
        Paste a receipt, invoice or email
        <textarea
          className="input"
          rows={4}
          autoFocus
          maxLength={MAX_TEXT}
          value={text}
          readOnly={busy}
          aria-describedby={note}
          onChange={(e) => type(e.target.value)}
        />
      </label>
      <p id={note} className="ft-note">
        The text is sent to Claude, an AI service by Anthropic, which may keep it for up to 30 days.
        Remove card numbers and anything private first. Tool Tracker does not keep it.
      </p>
      <button
        type="button"
        className="btn"
        disabled={text.trim().length < MIN_TEXT}
        aria-disabled={busy}
        onClick={() => void read()}
      >
        <Sparkles size={15} aria-hidden /> Fill in the form
      </button>
      <div role="status">
        {busy && <p>Reading the text. This can take up to half a minute.</p>}
        {result &&
          (result.filled.length ? (
            <>
              <p>
                <b>Filled in by AI. Check each one before you save.</b>
              </p>
              <ul>
                {result.filled.map((field) => (
                  <li key={field}>
                    {LABELS[field]}
                    {result.quotes[field] ? (
                      <>
                        {' '}
                        from <q>{result.quotes[field]}</q>
                      </>
                    ) : (
                      ' is a suggestion'
                    )}
                  </li>
                ))}
              </ul>
              {result.missing.length > 0 && (
                <p>
                  Not found: {result.missing.map((field) => LABELS[field].toLowerCase()).join(', ')}.
                </p>
              )}
            </>
          ) : (
            <p>Nothing new was found in that text. The form is unchanged.</p>
          ))}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
