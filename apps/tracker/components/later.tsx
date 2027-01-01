'use client'
import { Suspense, use, type ComponentType } from 'react'

type Loaded<P> = Promise<ComponentType<P>>
const parts: (() => unknown)[] = []

// A part of the app that the first page doesn't need. It is a file of its
// own, so a phone opens the first page sooner. `fetchParts` brings the rest
// once that page is up; from then on a part appears at once.
export function later<P extends object>(load: () => Promise<ComponentType<P>>) {
  let part: Loaded<P> | undefined
  const start = () => {
    if (part) return part
    const loading: Loaded<P> = load()
    part = loading
    // React reads these two, and then shows the part without waiting.
    loading.then(
      (value) => Object.assign(loading, { status: 'fulfilled', value }),
      // The connection failed. A try after a few seconds asks again; until then
      // the page says so, instead of asking without end.
      () => setTimeout(() => (part = undefined), 5000),
    )
    return loading
  }
  parts.push(start)
  function Part(props: P) {
    const Now = use(start())
    return <Now {...props} />
  }
  return function Later(props: P) {
    return (
      <Suspense fallback={<span className="part-loading" role="status" aria-label="Loading" />}>
        <Part {...props} />
      </Suspense>
    )
  }
}

export function fetchParts() {
  for (const start of parts) start()
}
