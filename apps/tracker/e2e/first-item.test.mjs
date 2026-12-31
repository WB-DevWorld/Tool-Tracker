// The first item someone adds: one question on the first screen, short forms
// and nothing left as a draft. In a real browser against the real API and
// database (see app.mjs).
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import { button, close, desk, dialog, main, open, phone, signUp, sound, view, visitor } from './app.mjs'

const origin = 'http://localhost:3450'
before(() => open(3450))
after(close)

const ahead = (days) => {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return d.toLocaleDateString('sv-SE')
}
const shot = (page, name) =>
  process.env.SHOTS ? page.screenshot({ path: process.env.SHOTS + '/' + name + '.png' }) : undefined

async function newcomer(viewport, name) {
  const page = await visitor(viewport)
  // Nothing here leaves unsaved work, so a question about it is a fault.
  page.on('dialog', (ask) => {
    page.faults.push('The page asked: ' + ask.message())
    return ask.dismiss()
  })
  await page.goto(origin)
  await button(page, signUp).click()
  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Email').fill(randomUUID() + '@example.com')
  await page.getByLabel('Password').fill('first-item-' + randomUUID())
  await button(page, 'Create account').click()
  await page.getByRole('heading', { name: 'Start your personal tracker' }).waitFor()
  return page
}
// The questions a form shows, without what is folded away.
const asked = (page) => dialog(page).locator('input:visible, select:visible, textarea:visible').count()
const more = (page) => dialog(page).getByText('More details', { exact: true })

test('a first subscription takes one question and three answers', async () => {
  const page = await newcomer(phone, 'Ama Quick')
  const question = page.getByLabel('What do you pay for that renews next?')
  await question.waitFor()
  // Nothing competes with the question.
  assert.equal(await main(page).locator('.btn.primary').count(), 1)
  assert.equal(await main(page).locator('.stats, .plot, .inventory').count(), 0)
  await sound(page, 'First screen')
  await shot(page, 'first-screen')
  await question.fill('Canva')
  await question.press('Enter')

  assert.equal(await page.getByLabel('Subscription name').inputValue(), 'Canva')
  const cost = page.getByLabel('Total cost')
  assert.ok(await cost.evaluate((el) => el === document.activeElement), 'the cost is not next')
  // Name, currency, cost, billing cycle and date.
  assert.equal(await asked(page), 5)
  await sound(page, 'Short subscription form')
  await shot(page, 'subscription')
  await cost.fill('60')
  await page.getByLabel('Next renewal').fill(ahead(20))
  await dialog(page).getByRole('button', { name: 'Add subscription' }).click()
  await page.getByRole('heading', { name: 'Subscription details' }).waitFor()
  // File storage has no settings here: the place shows, and offers nothing that can't work.
  const files = dialog(page).getByRole('region', { name: 'Files' })
  await files.getByText('File storage isn’t connected yet.').waitFor()
  assert.equal(await files.getByRole('button').count(), 0)
  assert.equal(await files.locator('input').count(), 0)
  await files.scrollIntoViewIfNeeded()
  await shot(page, 'files-off')
  await sound(page, 'A saved subscription')
  await page.reload()
  await view(page, 'overview')
  await main(page).locator('.upcoming').getByText('Canva').waitFor()

  // Editing shows everything at once.
  await main(page).locator('.upcoming').getByRole('button', { name: /Canva/ }).click()
  await dialog(page).getByRole('button', { name: 'Edit', exact: true }).click()
  assert.ok(await page.getByLabel('Seats').isVisible())
})

test('a new expense counts at once and says when it repeats', async () => {
  const page = await newcomer(desk, 'Kofi Rent')
  await button(page, 'Add an expense').click()
  // Name, currency, amount and due date.
  assert.equal(await asked(page), 4)
  await sound(page, 'Short expense form')
  await shot(page, 'expense')
  const save = button(page, 'Save expense')
  await page.getByLabel('Expense name').fill('Office rent')
  await save.click()
  await dialog(page).getByText('Enter the amount.').waitFor()
  await page.getByLabel(/^Amount \*/).fill('900')
  await page.locator('.ed-due input').fill(ahead(5))
  // A date brings the question how often, with an answer already there.
  assert.equal(await page.getByLabel('Repeat').inputValue(), 'Monthly')
  await more(page).click()
  assert.equal(await page.getByLabel('Status').inputValue(), 'Complete')
  assert.equal(await page.getByLabel('Repeat').count(), 1)
  await sound(page, 'Whole expense form')
  await shot(page, 'expense-open')
  await more(page).click()
  await page.getByLabel('Repeat').selectOption('Yearly')
  await save.click()
  await page.getByRole('heading', { name: 'Record details' }).waitFor()
  await page.reload()
  await view(page, 'expenses')
  const row = main(page).getByRole('row', { name: /Office rent/ })
  await row.getByText('Upcoming').waitFor()
  await row.getByText('Yearly').waitFor()

  // Without a due date there is nothing to repeat, and it still saves.
  await button(page, 'New expense').click()
  await page.getByLabel('Expense name').fill('Printer paper')
  await page.getByLabel(/^Amount \*/).fill('45')
  await save.click()
  await page.getByRole('heading', { name: 'Record details' }).waitFor()
  await button(page, 'Close').click()
  await main(page).getByRole('row', { name: /Printer paper/ }).getByText('No date').waitFor()

  // An amount nobody knows yet is not a dead end.
  await button(page, 'New expense').click()
  await page.getByLabel('Expense name').fill('Water bill')
  await more(page).click()
  await page.getByLabel('Amount type').selectOption('Unknown')
  await save.click()
  await page.getByRole('heading', { name: 'Record details' }).waitFor()
  await button(page, 'Close').click()

  // Other records still start as a draft, with all their fields in sight.
  await view(page, 'records')
  await main(page).getByRole('button', { name: 'New record' }).first().click()
  assert.equal(await page.getByLabel('Status').inputValue(), 'Draft')
  assert.equal(await more(page).count(), 0)
})

test('what needs attention in the folded part is shown', async () => {
  const page = await newcomer(desk, 'Efua Folds')
  await button(page, 'Continue').click()
  await page.getByLabel('Subscription name').fill('Figma')
  await page.getByLabel('Total cost').fill('120')
  await page.getByLabel('Next renewal').fill(ahead(35))
  const save = dialog(page).getByRole('button', { name: 'Add subscription' })
  const seats = page.getByLabel('Seats')
  await more(page).click()
  await seats.fill('')
  await more(page).click()
  assert.ok(!(await seats.isVisible()))
  await save.click()
  assert.ok(await seats.isVisible())
  await seats.fill('1')
  await page.getByLabel('Last day to cancel').fill(ahead(36))
  await more(page).click()
  await save.click()
  await page.getByText('must be on or before the next renewal').waitFor()
  assert.ok(await page.getByLabel('Last day to cancel').isVisible())
  await sound(page, 'Whole subscription form')
  await shot(page, 'subscription-open')
})
