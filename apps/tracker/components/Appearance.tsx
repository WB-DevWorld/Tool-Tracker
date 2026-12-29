'use client'
import { useAppearance } from '../lib/appearance'

// Applies the visitor's light or dark choice on a page without the app.
export function Appearance() {
  useAppearance()
  return null
}
