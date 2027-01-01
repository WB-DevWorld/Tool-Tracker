'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'

const STEP = 60

// A long list, drawn a part at a time. On a phone, drawing 500 rows at once
// held up every key press for a second. More rows are added before the person
// scrolls to them. `list` names what is listed: another list starts short again.
export function Growing<T>({
  rows,
  list,
  children,
  wrap = (more) => more,
}: {
  rows: T[]
  list: string
  children: (row: T) => ReactNode
  // What must stand around the button, such as a table row.
  wrap?: (more: ReactNode) => ReactNode
}) {
  const [shown, show] = useState(STEP)
  const [of, setOf] = useState(list)
  const more = useRef<HTMLButtonElement>(null)
  if (of !== list) {
    setOf(list)
    show(STEP)
  }
  const left = rows.length - shown
  useEffect(() => {
    if (left <= 0) return
    const grow = () => show((n) => n + STEP)
    // Watched anew after each step, so a tall screen fills up.
    const near = new IntersectionObserver(([seen]) => seen.isIntersecting && grow(), {
      rootMargin: '1200px',
    })
    if (more.current) near.observe(more.current)
    // On paper nobody can scroll.
    const all = () => flushSync(() => show(rows.length))
    window.addEventListener('beforeprint', all)
    return () => {
      near.disconnect()
      window.removeEventListener('beforeprint', all)
    }
  }, [shown, left, list])
  return (
    <>
      {rows.slice(0, shown).map(children)}
      {left > 0 &&
        wrap(
          <button ref={more} type="button" className="btn show-more" onClick={() => show(shown + STEP)}>
            Show more ({left})
          </button>,
        )}
    </>
  )
}
