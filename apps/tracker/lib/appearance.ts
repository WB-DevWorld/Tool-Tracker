import { useEffect } from 'react'

export type Theme = 'light' | 'dark' | 'system'

// A setting kept in this browser, where the browser allows it.
export function read(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
export function savedAppearance(): Theme {
  const value = read('tt03-theme')
  return value === 'light' || value === 'dark' ? value : 'system'
}
export function applyTheme(theme: Theme = savedAppearance()) {
  if (typeof window === 'undefined') return
  const dark =
    theme === 'dark' ||
    (theme === 'system' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
}
export function useAppearance() {
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-color-scheme: dark)')
    const apply = () => applyTheme()
    const onSave = (event: StorageEvent) => {
      if (!event.key || event.key === 'tt03-theme') apply()
    }
    apply()
    query?.addEventListener?.('change', apply)
    window.addEventListener('storage', onSave)
    return () => {
      query?.removeEventListener?.('change', apply)
      window.removeEventListener('storage', onSave)
    }
  }, [])
}
