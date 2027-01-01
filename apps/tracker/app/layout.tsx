import type { Metadata, Viewport } from 'next'
import '@fontsource-variable/inter/index.css'
import './globals.css'
import { wording } from '../lib/publicPages'
import { accountsEnabled } from '../lib/account'
import { earlyScript } from '../lib/early'

const title = wording?.home.title ?? 'Tool Tracker'
const description =
  wording?.home.description ??
  'Track tools, subscriptions, renewals and custom records in one workspace.'
export const metadata: Metadata = {
  title,
  description,
  // What a chat or social app shows for a link to the site.
  ...(wording && { openGraph: { title, description, type: 'website', siteName: 'Tool Tracker' } }),
  manifest: '/manifest.webmanifest',
  icons: { icon: '/mark.svg', apple: '/icon-192.png' },
}
export const viewport: Viewport = { themeColor: '#ffffff', width: 'device-width', initialScale: 1 }
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      {accountsEnabled() && (
        <head>
          <script dangerouslySetInnerHTML={{ __html: earlyScript }} />
        </head>
      )}
      <body>{children}</body>
    </html>
  )
}
