// Asking to delete an account and changing one's mind, then really losing it,
// in a real browser against the real API. Invented people only. See
// first-visit.test.mjs for what this needs.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import { button, close, desk, dialog, main, open, phone, signUp, sound, view, visitor } from './app.mjs'

const origin = 'http://localhost:3460'
before(() => open(3460))
after(close)

async function register(page, name) {
  await page.goto(origin)
  await button(page, signUp).click()
  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Email').fill(randomUUID() + '@example.com')
  await page.getByLabel('Password').fill('deletion-' + randomUUID())
  await button(page, 'Create account').click()
  await page.getByRole('heading', { name: 'Start your personal tracker' }).waitFor()
}
async function preferences(page) {
  await button(page, 'Profile menu').click()
  await page.getByRole('button', { name: /Preferences|Profile & appearance/ }).click()
  await dialog(page).waitFor()
}
const notice = (page) => main(page).getByRole('region', { name: 'Account deletion' })

test('someone asks from a phone, sees it everywhere and changes their mind', async () => {
  const page = await visitor(phone)
  await register(page, 'Ama Leaving')
  assert.equal(await notice(page).count(), 0)
  await preferences(page)
  const start = button(page, 'Delete my account')
  await start.press('Enter')
  // The safe choice has the keyboard.
  const keep = dialog(page).getByRole('button', { name: 'Keep my account' })
  assert.ok(await keep.evaluate((el) => el === document.activeElement))
  await dialog(page).getByText('does not delete accounts by itself yet').waitFor()
  await sound(page, 'Before asking')
  await keep.click()
  await start.click()
  await button(page, 'Yes, delete my account').click()
  await dialog(page).getByText('You asked to delete your account.').waitFor()
  await button(page, 'Cancel').click()
  await notice(page).waitFor()
  await sound(page, 'While waiting')
  // Everything else still works, and a reload remembers.
  await view(page, 'tools')
  await page.reload()
  await notice(page).getByRole('button', { name: 'Keep my account' }).click()
  await notice(page).waitFor({ state: 'detached' })
  await page.reload()
  await main(page).getByRole('button', { name: 'Add tool' }).waitFor()
  assert.equal(await notice(page).count(), 0)
})

test('a team’s only supervisor is told whom to ask first', async () => {
  const page = await visitor(desk)
  // Before the page asks for the first time, or that answer can come last.
  await page.route('**/api/v2/me/deletion', (route) =>
    route.fulfill({ json: { days: 30, removing: true, request: null, handOver: [{ id: 'q', name: 'Quay' }] } }),
  )
  await register(page, 'Kofi Lead')
  await preferences(page)
  await dialog(page).getByText('You are the only supervisor of Quay.').waitFor()
  assert.equal(await button(page, 'Delete my account').count(), 0)
  await sound(page, 'Hand over first')
})
