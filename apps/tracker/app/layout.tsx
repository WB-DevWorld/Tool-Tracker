import type { Metadata, Viewport } from 'next'
import '@fontsource-variable/inter/index.css'
import './globals.css'
export const metadata: Metadata = {
  title: 'Tool Tracker v0.3 · Workspace',
  description: 'Track tools, subscriptions, renewals and custom records in one workspace.',
  manifest: '/manifest.webmanifest',
  icons: { icon: '/mark.svg', apple: '/icon-192.png' },
}
export const viewport: Viewport = { themeColor: '#ffffff', width: 'device-width', initialScale: 1 }
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
