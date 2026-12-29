'use client'
import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { reportCrash } from '../lib/crash'

// Shown instead of the page when it crashes.
export default function Crashed({ error }: { error: Error }) {
  const [number, show] = useState<string>()
  useEffect(() => {
    let here = true
    reportCrash(error).then((n) => here && show(n))
    return () => {
      here = false
    }
  }, [error])
  return (
    <main className="empty">
      <h1>This page stopped working</h1>
      <p>What you saved is safe. Something you were still typing may be lost.</p>
      <p role="status">{number && 'Error number: ' + number}</p>
      <button className="btn" onClick={() => location.reload()}>
        <RefreshCw />
        Reload
      </button>
      <button
        className="text-btn"
        onClick={() => {
          location.hash = '/overview'
          location.reload()
        }}
      >
        Go to Overview
      </button>
    </main>
  )
}
