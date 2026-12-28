import { readWording } from './scripts/wording.mjs'

// The public pages' wording, or '' while there is none (docs/PUBLIC-PAGES.md).
// Without it the security page isn't built and the welcome page stays as it is.
const wording = await readWording()

export default {
  output: 'export',
  devIndicators: false,
  images: { unoptimized: true },
  reactStrictMode: true,
  env: { NEXT_PUBLIC_PAGE_WORDING: wording },
  pageExtensions: wording ? ['tsx', 'ts', 'public.tsx'] : ['tsx', 'ts'],
}
