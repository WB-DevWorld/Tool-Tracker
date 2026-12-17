import { useEffect } from 'react'

// Closing the browser and using Back inside a hash-based app are distinct.
export function useUnsavedGuard(active: boolean) {
  useEffect(() => {
    if (!active) return
    function exit(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    function change(event: Event) {
      if (!window.confirm('Discard unsaved changes and leave this screen?')) event.preventDefault()
    }
    window.addEventListener('beforeunload', exit)
    window.addEventListener('tracker-before-route', change)
    return () => {
      window.removeEventListener('beforeunload', exit)
      window.removeEventListener('tracker-before-route', change)
    }
  }, [active])
}
