// A first visit, start to finish, in a real browser against the real API and
// database. It covers what unit tests can't: whether someone new can get in,
// save their first items and find them again.
//
// Needs a migrated PostgreSQL database (DATABASE_URL), a built API and a
// real-user build of the tracker (NEXT_PUBLIC_TRACKER_STORE=server). It uses
// the installed Chrome, or the browser named in CHROME_PATH.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const WEB = 3410
const API = 3411
const origin = 'http://localhost:' + WEB
const phone = { width: 390, height: 844 }
const desk = { width: 1366, height: 800 }
const axe = createRequire(import.meta.url).resolve('axe-core/axe.min.js')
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

before(async () => {
  assert.ok(process.env.DATABASE_URL, 'Set DATABASE_URL to a migrated test database.')
  start('../../api/', ['dist/main.js'], {
    PORT: String(API),
    BETTER_AUTH_SECRET: randomUUID() + randomUUID(),
    BETTER_AUTH_URL: origin,
    WEB_ORIGIN: origin,
  })
  start('../', ['scripts/serve.mjs'], {
    PORT: String(WEB),
    HOST: '127.0.0.1',
    API_ORIGIN: 'http://127.0.0.1:' + API,
    WEB_ORIGIN: origin,
  })
  const ready = () =>
    fetch('http://127.0.0.1:' + WEB + '/api/auth/accesslobby/options').then(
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
})
after(async () => {
  await browser?.close()
  for (const child of running) child.kill()
})

async function visitor(viewport) {
  const context = await browser.newContext({ viewport })
  // A distant server: the workspace arrives a moment after the page does.
  await context.route('**/api/v2/**', async (route) => {
    await new Promise((done) => setTimeout(done, 300))
    await route.continue()
  })
  const page = await context.newPage()
  page.setDefaultTimeout(10_000)
  page.faults = []
  page.on('pageerror', (e) => page.faults.push(String(e)))
  return page
}
const button = (page, name) => page.getByRole('button', { name, exact: true })
const dialog = (page) => page.getByRole('dialog')
const main = (page) => page.getByRole('main')
const view = (page, name) => page.evaluate((path) => (location.hash = '/' + path), name)

async function register(page, name) {
  await button(page, 'Create a free account').click()
  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Email').fill(randomUUID() + '@example.com')
  await page.getByLabel('Password').fill('first-visit-' + randomUUID())
  await button(page, 'Create account').click()
}
// No sideways scrolling, no script errors and no serious accessibility fault.
async function sound(page, where) {
  const spill = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  assert.ok(spill <= 0, where + ' scrolls sideways by ' + spill + ' px')
  await page.addScriptTag({ path: axe })
  const found = await page.evaluate(async () =>
    (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] })).violations
      .filter((v) => ['serious', 'critical'].includes(v.impact))
      .map((v) => v.id + ': ' + v.nodes.map((n) => n.target.join(' ')).join(', ')),
  )
  assert.deepEqual(found, [], where + ' has accessibility faults')
  assert.deepEqual(page.faults, [], where + ' has script errors')
}

test('a newcomer on a phone saves a first tool and expense and finds them again', async () => {
  const page = await visitor(phone)
  await page.goto(origin)
  await sound(page, 'Welcome')
  await register(page, 'Ama First')
  await page.getByRole('heading', { name: 'Start your personal tracker' }).waitFor()
  await sound(page, 'Overview')

  // Only what a newcomer would fill in: a name, and a website as people say it.
  await view(page, 'tools')
  const add = main(page).getByRole('button', { name: 'Add tool' })
  // Closing a dialog from the keyboard returns to the button that opened it.
  await add.press('Enter')
  await dialog(page).waitFor()
  await page.keyboard.press('Escape')
  await dialog(page).waitFor({ state: 'detached' })
  assert.ok(await add.evaluate((el) => el === document.activeElement), 'focus is lost')
  await add.click()
  await page.getByLabel('Tool name').fill('Canva')
  await page.getByLabel('Website').fill('canva.com')
  await dialog(page).getByRole('button', { name: 'Add tool' }).click()
  await page.getByRole('heading', { name: 'Tool details' }).waitFor()
  await sound(page, 'Tool details')
  await page.reload()
  await main(page).getByRole('button', { name: /^Canva/ }).first().waitFor()
  await sound(page, 'Tools')

  await view(page, 'expenses')
  await button(page, 'New expense').click()
  await page.getByLabel('Expense name').fill('Office rent')
  await button(page, 'Save expense').click()
  await page.getByRole('heading', { name: 'Record details' }).waitFor()
  await page.reload()
  await main(page).getByRole('button', { name: /Office rent/ }).waitFor()
  await sound(page, 'Expenses')
  for (const name of ['subscriptions', 'records', 'calendar', 'templates', 'insights']) {
    await view(page, name)
    await page.getByRole('heading', { level: 1, name: new RegExp(name, 'i') }).waitFor()
    await sound(page, name)
  }
})

test('a team starts, invites a viewer and the viewer stays in it', async () => {
  const lead = await visitor(desk)
  await lead.goto(origin)
  await register(lead, 'Kofi Lead')
  await lead.getByRole('heading', { name: 'Start your personal tracker' }).waitFor()
  await lead.locator('.workspace-switch').click()
  await button(lead, 'Set up or join a team').click()
  // Before there is a team, nothing offers a form that can't be saved.
  await lead.getByRole('heading', { name: 'Team workspace' }).waitFor()
  assert.equal(await main(lead).getByRole('button', { name: /Add/ }).count(), 0)
  await lead.getByLabel('Or start a team').fill('Harbor Works')
  await button(lead, 'Create team').click()
  await view(lead, 'tools')
  await main(lead).getByRole('button', { name: 'Add tool' }).click()
  await lead.getByLabel('Tool name').fill('Trello')
  await dialog(lead).getByRole('button', { name: 'Add tool' }).click()
  await lead.getByRole('heading', { name: 'Tool details' }).waitFor()
  await button(lead, 'Close').click()
  await view(lead, 'team')
  await button(lead, 'Invite member').click()
  await lead.getByLabel('Full name').fill('Efua Viewer')
  await lead.getByLabel('Role').selectOption('Viewer')
  await button(lead, 'Create invitation').click()
  const link = await lead.getByLabel('Link to share').inputValue()

  const guest = await visitor(phone)
  await guest.goto(link)
  await guest.getByText('You’re invited to join a team').waitFor()
  await register(guest, 'Efua Viewer')
  await button(guest, 'Join team').click()
  await guest.getByRole('heading', { name: 'Members' }).waitFor()
  await sound(guest, 'Team')
  await view(guest, 'overview')
  // Reloading keeps the team open, and offers nothing a viewer can't do.
  await guest.reload()
  await main(guest).getByRole('button', { name: /^Trello/ }).first().waitFor()
  assert.equal(await main(guest).getByRole('button', { name: /Add|New|Start/ }).count(), 0)
  await sound(guest, 'Team overview')
})

test('opening the welcome address keeps a sign-in; signing out ends it', async () => {
  const page = await visitor(desk)
  await page.goto(origin)
  await register(page, 'Yaa Tabs')
  await page.getByRole('heading', { name: 'Start your personal tracker' }).waitFor()
  // The browser can suggest the welcome address for a new tab.
  const tab = await page.context().newPage()
  await tab.goto(origin + '/#/welcome')
  await tab.getByRole('heading', { name: 'Start your personal tracker' }).waitFor()
  const session = () => page.evaluate(() => fetch('/api/auth/get-session').then((r) => r.json()))
  assert.ok(await session())
  await tab.evaluate(() => (location.hash = '/welcome'))
  await tab.getByRole('button', { name: 'Create a free account' }).first().waitFor()
  while (await session()) await tab.waitForTimeout(50)
  // Signed out, the address shows the welcome page.
  const last = await page.context().newPage()
  await last.goto(origin + '/#/welcome')
  await last.getByRole('button', { name: 'Create a free account' }).first().waitFor()
})

test('Fill from text works from the keyboard and says when it is reading', async () => {
  const page = await visitor(desk)
  // The AI service is stood in for; the rest is real.
  await page.route('**/api/v2/me/drafts', (route) => route.fulfill({ json: { enabled: true } }))
  await page.route('**/api/v2/workspaces/*/drafts', async (route) => {
    await new Promise((done) => setTimeout(done, 1000))
    await route.fulfill({ json: { fields: { name: 'Figma' }, quotes: { name: 'Figma, Inc.' } } })
  })
  await page.goto(origin)
  await register(page, 'Esi Keys')
  await page.getByRole('heading', { name: 'Start your personal tracker' }).waitFor()
  await view(page, 'tools')
  await main(page).getByRole('button', { name: 'Add tool' }).click()
  await button(page, 'Fill from text').press('Enter')
  await page.keyboard.type('Receipt from Figma, Inc.')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await page.getByText('Reading the text.').waitFor()
  const read = button(page, 'Fill in the form')
  const focused = () => read.evaluate((el) => el === document.activeElement)
  assert.ok(await focused(), 'focus is lost while reading')
  await page.getByText('Check each one before you save').waitFor()
  assert.ok(await focused(), 'focus is lost after reading')
  assert.equal(await page.getByLabel('Tool name').inputValue(), 'Figma')
  await sound(page, 'Fill from text')
})
