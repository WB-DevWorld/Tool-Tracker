import type { Metadata } from 'next'
import { Appearance } from '../../components/Appearance'
import { SecurityPage } from '../../components/PublicPages'
import { wording } from '../../lib/publicPages'

// Built only when there is wording; see pageExtensions in next.config.mjs.
const { security } = wording!
export const metadata: Metadata = {
  title: security.title,
  description: security.description,
  openGraph: { title: security.title, description: security.description, type: 'website' },
}
export default function Security() {
  return (
    <>
      <Appearance />
      <SecurityPage security={security} />
    </>
  )
}
