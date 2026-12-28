// Reads the approved wording of the public pages when the tracker is built.
// No file means no public pages. PUBLIC_PAGES_FILE names another file, for
// tests and for a private preview of wording that is not approved yet.
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const approved = fileURLToPath(new URL('../content/public-pages.json', import.meta.url))

const text = (max) => (value) => typeof value === 'string' && !!value.trim() && value.length <= max
const list = (check, least = 1) => (value) => Array.isArray(value) && value.length >= least && value.every(check)
const shape = (parts) => (value) =>
  !!value &&
  typeof value === 'object' &&
  Object.keys(value).every((key) => Object.hasOwn(parts, key)) &&
  Object.entries(parts).every(([key, check]) => check(value[key]))
const block = shape({ title: text(80), text: text(400) })
// Search engines cut longer titles and descriptions short.
const PAGES = {
  home: {
    title: text(60),
    description: text(160),
    heading: list(text(40), 2),
    intro: text(300),
    action: text(40),
    jobs: list(block, 3),
    steps: shape({ title: text(80), items: list(block, 2) }),
    questions: shape({ title: text(80), items: list(block, 2) }),
  },
  security: {
    title: text(60),
    description: text(160),
    heading: text(80),
    intro: text(400),
    sections: list(shape({ title: text(80), points: list(text(400)) }), 2),
  },
}

// What is wrong with a wording file, as "page.part" names.
export function faults(value) {
  const found = Object.entries(PAGES).flatMap(([page, parts]) =>
    Object.entries(parts)
      .filter(([key, check]) => !check(value?.[page]?.[key]))
      .map(([key]) => page + '.' + key),
  )
  return [...found, ...Object.keys(value ?? {}).filter((page) => !Object.hasOwn(PAGES, page))]
}

export async function readWording(file = process.env.PUBLIC_PAGES_FILE) {
  let source
  try {
    source = await readFile(file || approved, 'utf8')
  } catch (error) {
    if (!file && error.code === 'ENOENT') return ''
    throw error
  }
  const value = JSON.parse(source)
  const wrong = faults(value)
  if (wrong.length) throw new Error('Public page wording is missing, unknown or too long: ' + wrong.join(', '))
  return JSON.stringify(value)
}
