// The last day to cancel, from the form to the calendar and the reminders, in
// a real browser against the real API and database (see app.mjs).
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import { button, close, dialog, main, open, phone, sound, view, visitor } from './app.mjs'

const origin = 'http://localhost:3440'
before(() => open(3440))
after(close)

const ahead = (days) => {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return d.toLocaleDateString('sv-SE')
}
const shot = (page, name) =>
  process.env.SHOTS ? page.screenshot({ path: process.env.SHOTS + '/' + name + '.png' }) : undefined

test('a last day to cancel is saved, shown first and can be cleared', async () => {
  const page = await visitor(phone)
  await page.goto(origin)
  await button(page, 'Create a free account').click()
  await page.getByLabel('Name').fill('Esi Cancel')
  await page.getByLabel('Email').fill(randomUUID() + '@example.com')
  await page.getByLabel('Password').fill('deadlines-' + randomUUID())
  await button(page, 'Create account').click()
  await page.getByRole('heading', { name: 'Start your personal tracker' }).waitFor()

  await view(page, 'subscriptions')
  await main(page).getByRole('button', { name: 'Add subscription' }).first().click()
  await page.getByLabel('Subscription name').fill('Figma')
  await page.locator('input[name="cost"]').fill('120')
  await page.getByLabel('Next renewal').fill(ahead(35))
  await page.getByText('More details').click()
  await page.getByLabel('Last day to cancel').fill(ahead(36))
  await page.getByLabel('Renews automatically').selectOption('yes')
  const save = dialog(page).getByRole('button', { name: 'Add subscription' })
  await save.click()
  await page.getByText('must be on or before the next renewal').waitFor()
  await page.getByLabel('Last day to cancel').fill(ahead(5))
  await page.getByLabel('Last day to cancel').scrollIntoViewIfNeeded()
  await sound(page, 'Add subscription')
  await shot(page, 'form')
  await save.click()
  await page.getByRole('heading', { name: 'Subscription details' }).waitFor()
  await sound(page, 'Subscription details')
  await shot(page, 'details')

  // From the server, not from this page's memory.
  await page.reload()
  await view(page, 'overview')
  await main(page).getByText('Last day to cancel').waitFor()
  await shot(page, 'overview')
  await view(page, 'calendar')
  await page.getByLabel('Jump to date').fill(ahead(5))
  await main(page).getByText('Last day to cancel').first().waitFor()
  await sound(page, 'Calendar')
  await shot(page, 'calendar')

  await view(page, 'subscriptions')
  await main(page).getByRole('button', { name: /^Figma/ }).first().click()
  await dialog(page).getByRole('button', { name: 'Edit', exact: true }).click()
  assert.equal(await page.getByLabel('Last day to cancel').inputValue(), ahead(5))
  assert.equal(await page.getByLabel('Renews automatically').inputValue(), 'yes')
  await page.getByLabel('Last day to cancel').fill('')
  await dialog(page).getByRole('button', { name: 'Save', exact: false }).click()
  await page.getByRole('heading', { name: 'Subscription details' }).waitFor()
  await page.reload()
  await view(page, 'overview')
  await main(page).getByText('Figma').first().waitFor()
  assert.equal(await main(page).getByText('Last day to cancel').count(), 0)
})
