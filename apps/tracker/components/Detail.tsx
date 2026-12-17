import { useState } from 'react'
import {
  Download,
  Upload,
  RotateCcw,
  MessageSquareText,
  History,
  Info,
  Share2,
  Send,
  Star,
} from 'lucide-react'
import { type Item, type Update, type Version, bytes, when, id, MAX_FILE, current } from '../lib/types'
import { downloadVersion } from '../lib/model'
import { Icon, Modal } from './Kit'
import Viewer from './Viewer'
export default function Detail({
  item,
  update,
  share,
  close,
  path,
  notify,
  initial,
}: {
  item: Item
  update: Update
  share: () => void
  close: () => void
  path: string
  notify: (s: string) => void
  initial: string
}) {
  const [tab, setTab] = useState(initial),
    [versionId, pick] = useState(''),
    [comment, text] = useState(''),
    [error, warn] = useState('')
  const v = item.versions.find((a) => a.id === versionId) || current(item)!
  const latest = v.id === current(item)?.id
  async function save(ver: Version, verb: string) {
    const ok = await update(
      { modified: Date.now(), versions: [{ ...ver, id: id(), at: Date.now() }, ...item.versions] },
      verb + ' ' + item.name,
    )
    if (ok) {
      pick('')
      warn('')
      notify('New version saved')
    }
  }
  async function replace(file?: File) {
    if (!file) return
    if (file.size > MAX_FILE) return warn('Choose a file up to 32 MB.')
    if (item.name.split('.').pop()?.toLowerCase() !== file.name.split('.').pop()?.toLowerCase())
      return warn('Choose a file with the same extension as the original.')
    await save(
      {
        id: id(),
        at: Date.now(),
        type: file.type || 'application/octet-stream',
        blob: file.slice(0, file.size, file.type),
        size: file.size,
      },
      'Uploaded a new version of',
    )
  }
  async function send() {
    const message = comment.trim()
    if (
      message &&
      (await update(
        { comments: [...(item.comments || []), { message, at: Date.now() }] },
        'Commented on ' + item.name,
      ))
    )
      text('')
  }
  return (
    <Modal styleName="inspector" title={item.name} close={close}>
      <div className="inspect-grid">
        <div className="screen">
          <Viewer key={v.id} version={v} name={item.name} />
          <div className="viewer-bar">
            <span>
              Version {item.versions.length - item.versions.indexOf(v)} · {bytes(v.size)}
            </span>
            <Icon
              label={item.favorite ? 'Remove star' : 'Add star'}
              onClick={() =>
                update(
                  { favorite: !item.favorite },
                  (item.favorite ? 'Unstarred ' : 'Starred ') + item.name,
                )
              }
            >
              <Star fill={item.favorite ? '#ffbd34' : 'none'} />
            </Icon>
            <Icon
              label="Download this version"
              onClick={() =>
                downloadVersion(v, item.name)
                  .then(() => notify('Download started'))
                  .catch((e) => notify(e.message))
              }
            >
              <Download />
            </Icon>
            {!item.owner && (
              <button className="btn primary" onClick={share}>
                <Share2 />
                Share
              </button>
            )}
          </div>
        </div>
        <aside className="detail">
          <div className="detail-tabs">
            {[
              ['Details', Info],
              ['Versions', History],
              ['Comments', MessageSquareText],
            ].map(([title, Icon]) => (
              <button
                key={String(title)}
                aria-pressed={tab === title}
                onClick={() => setTab(String(title))}
              >
                <Icon size={18} />
                {String(title)}
              </button>
            ))}
          </div>
          {tab === 'Details' ? (
            <>
              <dl>
                {[
                  ['Location', path],
                  ['Owner', item.owner || 'You'],
                  ['Modified', when(item.modified)],
                  ['Type', v.type],
                  ['Size', bytes(v.size)],
                  [
                    'Access',
                    item.owner
                      ? 'Shared with you'
                      : item.grants.length +
                        ' people · ' +
                        (!item.link
                          ? 'No link'
                          : item.link.expires <= Date.now()
                            ? 'Link expired'
                            : 'Local link enabled'),
                  ],
                  ['Tags', item.tags?.join(', ') || 'None'],
                ].map(([k, val]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{val}</dd>
                  </div>
                ))}
              </dl>
              {!item.owner && (
                <form
                  className="small-form"
                  onSubmit={async (e) => {
                    e.preventDefault()
                    const tags = String(new FormData(e.currentTarget).get('tags'))
                      .split(',')
                      .map((x) => x.trim())
                      .filter(Boolean)
                    if (await update({ tags: [...new Set(tags)] }, 'Updated tags on ' + item.name))
                      notify('Tags saved')
                  }}
                >
                  <input
                    aria-label="Tags, separated by commas"
                    name="tags"
                    placeholder="Add tags, separated by commas"
                    className="input"
                    defaultValue={item.tags?.join(', ')}
                    maxLength={160}
                  />
                  <button className="btn">Save</button>
                </form>
              )}
            </>
          ) : tab === 'Versions' ? (
            <div className="v-list">
              {!item.owner && (
                <>
                  <label className="btn wide file-label">
                    <Upload />
                    Upload new version
                    <input
                      type="file"
                      aria-label="Upload new version"
                      onChange={(e) => {
                        replace(e.target.files?.[0])
                        e.target.value = ''
                      }}
                    />
                  </label>
                  {error && (
                    <p className="error" role="alert">
                      {error}
                    </p>
                  )}
                  <p className="muted">
                    Previous versions stay in history. Shared links keep their original version.
                  </p>
                </>
              )}
              {item.versions.map((r, i) => (
                <button
                  className="revision"
                  key={r.id}
                  aria-pressed={v === r}
                  onClick={() => pick(r.id)}
                >
                  <b>
                    Version {item.versions.length - i} {i === 0 ? ' · Current' : ''}
                  </b>
                  <span>
                    {when(r.at)} · {bytes(r.size)}
                  </span>
                </button>
              ))}
              {!latest && !item.owner && (
                <button className="btn wide" onClick={() => save(v, 'Restored an earlier version of')}>
                  <RotateCcw />
                  Restore as latest
                </button>
              )}
            </div>
          ) : (
            <div className="v-list">
              {!item.comments?.length ? (
                <p className="muted">No comments on this file yet.</p>
              ) : (
                item.comments.map((c) => (
                  <div key={c.at} className="comment">
                    <b>You</b> · {when(c.at)}
                    <p>{c.message}</p>
                  </div>
                ))
              )}
              {!item.owner && (
                <form
                  className="small-form"
                  onSubmit={(e) => {
                    e.preventDefault()
                    send()
                  }}
                >
                  <input
                    required
                    maxLength={800}
                    value={comment}
                    onChange={(e) => text(e.target.value)}
                    className="input"
                    placeholder="Add a local comment"
                    aria-label="Add a comment"
                  />
                  <button className="btn primary" aria-label="Send comment">
                    <Send />
                  </button>
                </form>
              )}
            </div>
          )}
        </aside>
      </div>
    </Modal>
  )
}
