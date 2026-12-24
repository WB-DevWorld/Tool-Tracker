import { useRef, useEffect, useState, type ReactNode, type CSSProperties } from 'react'
import {
  X,
  FileText,
  File,
  Film,
  Music,
  Image as ImageIcon,
  Sheet,
  Archive,
  Check,
  Play,
  Users,
  Star,
} from 'lucide-react'
import { current, type Item, type Tint } from '../lib/types'
import { colors } from '../lib/seed'
export function Brand() {
  return (
    <span className="brand">
      <img src="/mark.svg" width="38" height="38" alt="" />
      Tool Tracker
    </span>
  )
}
export function Icon({
  label,
  children,
  onClick,
  className = '',
  ...rest
}: { label: string; children: ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...rest}
      title={label}
      aria-label={label}
      className={'icon-btn ' + className}
      onClick={onClick}
    >
      {children}
    </button>
  )
}
export function Modal({
  title,
  close,
  children,
  styleName = '',
}: {
  title: string
  close: () => void
  children: ReactNode
  styleName?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    const opener = document.activeElement
    d.showModal()
    d.querySelector<HTMLInputElement>('input[autofocus]')?.focus()
    const old = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = old
      d.close()
      // React has already removed the dialog, so the browser can't do this.
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className={'modal ' + styleName}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialog-inner">
        <header className="dialog-title">
          <h2>{title}</h2>
          <Icon label="Close" onClick={close}>
            <X />
          </Icon>
        </header>
        {children}
      </div>
    </dialog>
  )
}
export function FolderArt({ tint = 'blue', small = false }: { tint?: Tint; small?: boolean }) {
  const [light, mid, dark] = colors[tint]
  return (
    <span
      className={small ? 'dir small' : 'dir'}
      style={{ '--fl': light, '--fm': mid, '--fd': dark } as CSSProperties}
      aria-hidden
    >
      <i />
      <b />
    </span>
  )
}
export const kinds = ['Images', 'Documents', 'Videos', 'Audio', 'Spreadsheets', 'Other']
export function kind(x: Item) {
  const t = current(x)?.type || ''
  return x.tint
    ? 'Folders'
    : t.startsWith('image/')
      ? 'Images'
      : t.startsWith('video/')
        ? 'Videos'
        : t.startsWith('audio/')
          ? 'Audio'
          : /csv|spreadsheet|excel/.test(t)
            ? 'Spreadsheets'
            : /text|pdf|word|officedocument/.test(t)
              ? 'Documents'
              : 'Other'
}
export function TypeIcon({ item: x }: { item: Item }) {
  if (x.tint) return <FolderArt tint={x.tint} small />
  const k = kind(x),
    pdf = current(x)?.type === 'application/pdf'
  const [Glyph, color] =
    k === 'Images'
      ? [ImageIcon, '#396ceb']
      : pdf
        ? [FileText, '#eb4d48']
        : k === 'Videos'
          ? [Film, '#8953ee']
          : k === 'Audio'
            ? [Music, '#ea4490']
            : k === 'Spreadsheets'
              ? [Sheet, '#12986d']
              : k === 'Documents'
                ? [FileText, '#3664ee']
                : x.name.endsWith('.zip')
                  ? [Archive, '#db8d15']
                  : [File, '#666c85']
  return (
    <span className="type-icon" style={{ backgroundColor: color }}>
      <Glyph size={17} strokeWidth={1.95} />
    </span>
  )
}
export function Thumb({ item: x }: { item: Item }) {
  const v = current(x),
    [addr, setAddr] = useState(''),
    [bad, fail] = useState(false)
  useEffect(() => {
    fail(false)
    if (!v?.blob || !v.type.startsWith('image/')) return
    const url = URL.createObjectURL(v.blob)
    setAddr(url)
    return () => {
      URL.revokeObjectURL(url)
      setAddr('')
    }
  }, [v])
  const poster = v?.url?.endsWith('.pdf')
    ? v.url.replace('.pdf', '-preview.png')
    : v?.url?.endsWith('.mp4')
      ? v.url.replace('.mp4', '.jpg')
      : kind(x) === 'Images'
        ? v?.url || addr
        : null
  return (
    <div className="thumb">
      {poster && !bad ? (
        <img className="cover" alt="" src={poster} loading="lazy" onError={() => fail(true)} />
      ) : (
        <div className="placeholder">
          <TypeIcon item={x} />
          <span>{x.name.split('.').at(-1)?.slice(0, 7).toUpperCase()}</span>
        </div>
      )}
      {kind(x) === 'Videos' && (
        <span className="movie">
          <Play size={19} fill="white" />
        </span>
      )}
    </div>
  )
}
export function Selection({
  onChange,
  checked,
  label,
}: {
  onChange: () => void
  checked: boolean
  label: string
}) {
  return (
    <button
      className={'selection ' + (checked ? 'checked' : '')}
      role="checkbox"
      aria-checked={checked}
      onClick={onChange}
      aria-label={label}
    >
      <span>{checked && <Check size={14} strokeWidth={3} />}</span>
    </button>
  )
}
export function Flags({ x }: { x: Item }) {
  return (
    <>
      {x.favorite && (
        <Star size={14} color="#c48508" fill="#ffbd34" strokeWidth={1.3} aria-label="Starred" />
      )}
      {(x.grants.length > 0 || x.owner || x.link) && <Users size={15} aria-label="Shared" />}
    </>
  )
}

// Actions are rendered outside the invoking row so the menu stays visible
// near viewport edges. Give keyboard focus back on Escape.
export function useActionFocus(ref: React.RefObject<HTMLDivElement | null>, key?: string) {
  useEffect(() => {
    if (!key || !ref.current) return
    const menu = ref.current
    const previous = document.activeElement
    const buttons = Array.from(menu.querySelectorAll('button:not(:disabled)')) as HTMLButtonElement[]
    buttons[0]?.focus({ preventScroll: true })
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && previous instanceof HTMLElement) {
        previous.focus({ preventScroll: true })
        return
      }
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && buttons.length) {
        e.preventDefault()
        const next =
          (buttons.indexOf(document.activeElement as HTMLButtonElement) +
            (e.key === 'ArrowDown' ? 1 : -1) +
            buttons.length) %
          buttons.length
        buttons[next]?.focus()
      }
    }
    menu.addEventListener('keydown', onKey)
    return () => menu.removeEventListener('keydown', onKey)
  }, [key, ref])
}
