// Runs the built API and tracker for the browser tests, and opens visitors in
// a real browser.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { readWording } from '../scripts/wording.mjs'

export const phone = { width: 390, height: 844 }
export const desk = { width: 1366, height: 800 }
const axe = await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')
// The welcome page's main button, in the words of this build.
export const signUp = JSON.parse((await readWording()) || '{}').home?.action ?? 'Create a free account'
const running = []
let browser

function start(folder, args, env) {
  const child = spawn(process.execPath, args, {
    cwd: fileURLToPath(new URL(folder, import.meta.url)),
    env: { ...process.env, ...env },
    stdio: ['ignore', 'ignore', 'inherit'],
  })
  running.push(child)
}

// The API listens on the port after the web port. `settings` go to the API.
export async function open(web, settings = {}) {
  assert.ok(process.env.DATABASE_URL, 'Set DATABASE_URL to a migrated test database.')
  const origin = 'http://localhost:' + web
  start('../../api/', ['dist/main.js'], {
    PORT: String(web + 1),
    BETTER_AUTH_SECRET: randomUUID() + randomUUID(),
    BETTER_AUTH_URL: origin,
    WEB_ORIGIN: origin,
    ...settings,
  })
  start('../', ['scripts/serve.mjs'], {
    PORT: String(web),
    HOST: '127.0.0.1',
    API_ORIGIN: 'http://127.0.0.1:' + (web + 1),
    WEB_ORIGIN: origin,
  })
  const ready = () =>
    fetch('http://127.0.0.1:' + web + '/api/auth/accesslobby/options').then(
      (r) => r.ok,
      () => false,
    )
  const limit = Date.now() + 30_000
  while (!(await ready())) {
    assert.ok(Date.now() < limit, 'The app did not start.')
    await new Promise((done) => setTimeout(done, 250))
  }
  browser = await chromium.launch(
    process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
  )
}
export async function close() {
  await browser?.close()
  for (const child of running) child.kill()
}

export async function visitor(viewport, options = {}) {
  const context = await browser.newContext({ viewport, ...options })
  // A distant server: the workspace arrives a moment after the page does.
  await context.route('**/api/v2/**', async (route) => {
    await new Promise((done) => setTimeout(done, 300))
    await route.continue()
  })
  const page = await context.newPage()
  page.setDefaultTimeout(10_000)
  page.faults = []
  page.on('pageerror', (e) => page.faults.push(String(e)))
  // Something our own page needs, refused by the rules in serve.mjs.
  page.on('console', (message) => {
    if (message.text().includes('Content Security Policy')) page.faults.push(message.text())
  })
  return page
}
export const button = (page, name) => page.getByRole('button', { name, exact: true })
export const dialog = (page) => page.getByRole('dialog')
export const main = (page) => page.getByRole('main')
export const view = (page, name) => page.evaluate((path) => (location.hash = '/' + path), name)

// No sideways scrolling, no script errors and no serious accessibility fault.
export async function sound(page, where) {
  const spill = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  assert.ok(spill <= 0, where + ' scrolls sideways by ' + spill + ' px')
  // Not as a script tag, which the page rightly refuses to run.
  await page.evaluate(axe)
  const found = await page.evaluate(async () =>
    (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] })).violations
      .filter((v) => ['serious', 'critical'].includes(v.impact))
      .map((v) => v.id + ': ' + v.nodes.map((n) => n.target.join(' ')).join(', ')),
  )
  assert.deepEqual(found, [], where + ' has accessibility faults')
  assert.deepEqual(page.faults, [], where + ' has script errors')
}
