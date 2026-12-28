// A first visit, start to finish, in a real browser against the real API and
// database. It covers what unit tests can't: whether someone new can get in,
// save their first items and find them again.
//
// Needs a migrated PostgreSQL database (DATABASE_URL), a built API and a
// real-user build of the tracker (NEXT_PUBLIC_TRACKER_STORE=server). It uses
// the installed Chrome, or the browser named in CHROME_PATH.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import { button, close, desk, dialog, main, open, phone, sound, view, visitor } from './app.mjs'

const origin = 'http://localhost:3410'
before(() => open(3410))
after(close)

async function register(page, name) {
  await button(page, 'Create a free account').click()
  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Email').fill(randomUUID() + '@example.com')
  await page.getByLabel('Password').fill('first-visit-' + randomUUID())
  await button(page, 'Create account').click()
}

test('a newcomer on a phone saves a first tool and expense and finds them again', async () => {
  const page = await visitor(phone)
  await page.goto(origin)
  await sound(page, 'Welcome')
  await register(page, 'Ama First')
  await page.getByRole('heading', { name: 'Start your personal tracker' }).waitFor()
  assert.equal(await page.title(), 'Overview · Tool Tracker')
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
  assert.equal(await page.title(), 'Tools · Tool Tracker')
  await page.reload()
  await main(page).getByRole('button', { name: /^Canva/ }).first().waitFor()
  await sound(page, 'Tools')

  await view(page, 'expenses')
  await button(page, 'New expense').click()
  await page.getByLabel('Expense name').fill('Office rent')
  await page.getByLabel(/^Amount \*/).fill('900')
  await button(page, 'Save expense').click()
  await page.getByRole('heading', { name: 'Record details' }).waitFor()
  await page.reload()
  await main(page).getByRole('button', { name: /Office rent/ }).waitFor()
  await sound(page, 'Expenses')

  // Coming back to the page asks the server little (at most 10 requests).
  const asked = []
  page.on('request', (r) => r.url().includes('/api/') && asked.push(new URL(r.url()).pathname))
  const answer = page.waitForResponse((r) => r.url().endsWith('/snapshot'))
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  assert.equal((await answer).status(), 304)
  assert.ok(asked.length <= 10, 'Returning to the page sends ' + asked.join(', '))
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

test('someone in two teams reaches both, and each keeps its own items', async () => {
  const other = await visitor(desk)
  await other.goto(origin)
  await register(other, 'Abena Client')
  await other.getByRole('heading', { name: 'Start your personal tracker' }).waitFor()
  await other.locator('.workspace-switch').click()
  await button(other, 'Set up or join a team').click()
  await other.getByLabel('Or start a team').fill('Client Two')
  await button(other, 'Create team').click()
  await view(other, 'team')
  await button(other, 'Invite member').click()
  await other.getByLabel('Full name').fill('Kojo Books')
  await button(other, 'Create invitation').click()
  const link = await other.getByLabel('Link to share').inputValue()

  const page = await visitor(phone)
  const menu = async () => {
    await button(page, 'Open navigation').click()
    await page.locator('.workspace-switch').click()
  }
  const add = async (name) => {
    await view(page, 'tools')
    await main(page).getByRole('button', { name: 'Add tool' }).click()
    await page.getByLabel('Tool name').fill(name)
    await dialog(page).getByRole('button', { name: 'Add tool' }).click()
    await page.getByRole('heading', { name: 'Tool details' }).waitFor()
    await button(page, 'Close').click()
  }
  const lists = async (shown, hidden) => {
    await view(page, 'tools')
    await main(page).getByRole('button', { name: new RegExp('^' + shown) }).first().waitFor()
    assert.equal(await main(page).getByRole('button', { name: new RegExp('^' + hidden) }).count(), 0)
  }
  await page.goto(origin)
  await register(page, 'Kojo Books')
  await page.getByRole('heading', { name: 'Start your personal tracker' }).waitFor()
  await menu()
  await button(page, 'Set up or join a team').click()
  await page.getByLabel('Or start a team').fill('Client One')
  await button(page, 'Create team').click()
  await view(page, 'team')
  await page.getByRole('heading', { name: 'Members' }).waitFor()
  await add('Trello')

  // An invitation to a second team is offered, though there is a team already.
  await page.goto(link)
  await page.getByRole('heading', { name: 'Another team' }).waitFor()
  await sound(page, 'Another team')
  await button(page, 'Join team').click()
  await page.getByText('Abena Client').first().waitFor()
  await add('Slack')
  await lists('Slack', 'Trello')

  await menu()
  await button(page, 'Client One').click()
  await page.getByText('Client One workspace').waitFor()
  await lists('Trello', 'Slack')
  // The choice stays after a refresh.
  await page.reload()
  await lists('Trello', 'Slack')
  await menu()
  await button(page, 'Client Two').click()
  await lists('Slack', 'Trello')

  // Starting one more can be called off.
  await menu()
  await button(page, 'Start or join another team').click()
  await page.getByRole('heading', { name: 'Another team' }).waitFor()
  await button(page, 'Back to Client Two').click()
  await page.getByRole('heading', { name: 'Members' }).waitFor()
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

test('a refused request leaves the page and what was typed in place', async () => {
  const page = await visitor(desk)
  await page.goto(origin)
  await register(page, 'Esi Busy')
  await page.getByRole('heading', { name: 'Start your personal tracker' }).waitFor()
  await view(page, 'tools')
  await main(page).getByRole('button', { name: 'Add tool' }).click()
  await page.getByLabel('Tool name').fill('Figma')
  const refuse = (route) => route.fulfill({ status: 429, contentType: 'application/problem+json', body: '{}' })
  await page.route('**/api/v2/**', refuse)
  // Coming back to the tab asks for the workspace again.
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await page.getByText('Too many requests at once').first().waitFor()
  assert.equal(await page.getByLabel('Tool name').inputValue(), 'Figma')
  await dialog(page).getByRole('button', { name: 'Add tool' }).click()
  await dialog(page).getByText('Too many requests at once').waitFor()
  assert.equal(await page.getByLabel('Tool name').inputValue(), 'Figma')
  await sound(page, 'A refused save')
  await page.unroute('**/api/v2/**', refuse)
  await dialog(page).getByRole('button', { name: 'Add tool' }).click()
  await page.getByRole('heading', { name: 'Tool details' }).waitFor()

  await page.route('**/api/v2/shared-collections/**', refuse)
  await view(page, 'collection-preview/' + randomUUID())
  await page.getByRole('heading', { name: 'Too many visits at once' }).waitFor()
  await sound(page, 'A busy shared collection')
})
