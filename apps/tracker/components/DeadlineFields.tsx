import type { Deadlines } from '../lib/deadlines'

// Cancel-by, trial end and automatic renewal in the subscription form. One
// block that keeps its own inputs, read with readDeadlines() on save.
export function DeadlineFields({ initial }: { initial?: Deadlines }) {
  const renews = initial?.autoRenew
  return (
    <fieldset className="ed-full ed-section">
      <legend>Cancelling and trial</legend>
      <div className="ed-grid">
        <label className="label">
          Last day to cancel
          <input
            className="input"
            name="cancelBy"
            type="date"
            max="9999-12-31"
            defaultValue={initial?.cancelBy}
            aria-describedby="deadline-note"
          />
        </label>
        <label className="label">
          Trial ends
          <input
            className="input"
            name="trialEnds"
            type="date"
            max="9999-12-31"
            defaultValue={initial?.trialEnds}
          />
        </label>
        <label className="label ed-full">
          Renews automatically
          <select
            className="input"
            name="autoRenew"
            defaultValue={renews === undefined ? '' : renews ? 'yes' : 'no'}
          >
            <option value="">Not sure</option>
            <option value="yes">Yes, unless it is cancelled</option>
            <option value="no">No, it stops by itself</option>
          </select>
        </label>
        <small className="ed-full ed-hint" id="deadline-note">
          With a last day to cancel, reminders count from that day instead of the renewal. It moves along
          each time the subscription renews.
        </small>
      </div>
    </fieldset>
  )
}
