// People keep their place: work a supervisor answered reaches the person who
// sent it, and a list is as they left it after saving, Back and a refresh.
// See first-visit.test.mjs for what this needs to run.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import { button, close, desk, dialog, main, open, phone, sound, view, visitor } from './app.mjs'

const origin = 'http://localhost:3430'
before(() => open(3430))
after(close)

async function register(page, name) {
  await button(page, 'Create a free account').click()
  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Email').fill(randomUUID() + '@example.com')
  await page.getByLabel('Password').fill('places-' + randomUUID())
  await button(page, 'Create account').click()
}
const saved = (page) => page.getByRole('heading', { name: 'Tool details' })
const gone = (page) => dialog(page).waitFor({ state: 'detached' })

for (const [size, screen] of Object.entries({ phone, desk }))
  test('a list keeps its filter, and Back and a refresh keep the open item: ' + size, async () => {
  const page = await visitor(screen)
  await page.goto(origin)
  await register(page, 'Yaw Places')
  await page.getByRole('heading', { name: 'Start your personal tracker' }).waitFor()
  await view(page, 'tools')
  for (const [name, access] of [
    ['Alpha', 'Licensed'],
    ['Beta', 'Free'],
  ]) {
    await main(page).getByRole('button', { name: 'Add tool' }).click()
    await page.getByLabel('Tool name').fill(name)
    await dialog(page).getByLabel('Access type').selectOption(access)
    await dialog(page).getByRole('button', { name: 'Add tool' }).click()
    await saved(page).waitFor()
    await button(page, 'Close').click()
  }
  const row = (name) => main(page).getByRole('button', { name: new RegExp(name) }).first()
  const onlyFree = async (when) => {
    await row('Beta').waitFor()
    assert.equal(await main(page).getByRole('button', { name: /Alpha/ }).count(), 0, when)
  }
  await main(page).getByRole('button', { name: /^Free/ }).click()
  await onlyFree('filtered')

  // Saving an edit returns to the item, over the same list.
  await row('Beta').click()
  await button(page, 'Edit').click()
  await page.getByLabel('Tool name').fill('Beta two')
  await dialog(page).getByRole('button', { name: /^Save/ }).click()
  await dialog(page).getByRole('heading', { name: 'Beta two' }).waitFor()
  await page.reload()
  await dialog(page).getByRole('heading', { name: 'Beta two' }).waitFor()
  await page.goBack()
  await gone(page)
  assert.match(page.url(), /#\/tools$/)
  await onlyFree('after Back')

  // Back asks before it drops what was typed.
  await row('Beta two').click()
  await button(page, 'Edit').click()
  await page.getByLabel('Tool name').fill('Not saved')
  page.once('dialog', (ask) => ask.dismiss())
  await page.goBack()
  assert.equal(await page.getByLabel('Tool name').inputValue(), 'Not saved')
  page.once('dialog', (ask) => ask.accept())
  await page.goBack()
  await gone(page)

  // Another page and back, with an item closed in between.
  await row('Beta two').click()
  await button(page, 'Close').click()
  await view(page, 'calendar')
  await page.getByRole('heading', { level: 1, name: 'Calendar' }).waitFor()
  await page.goBack()
  await onlyFree('after another page')
  await page.reload()
  await onlyFree('after a refresh')
  assert.equal(await dialog(page).count(), 0)
  // The closed item left no extra step behind.
  await page.goBack()
  await page.getByRole('heading', { level: 1, name: 'Overview' }).waitFor()
  await page.goForward()
  await onlyFree('after Forward')

  // Choosing the section again starts it fresh.
  if (size === 'phone') await button(page, 'Open navigation').click()
  await page.getByRole('navigation').getByRole('button', { name: /^Tools/ }).click()
  await row('Alpha').waitFor()

  // Further down a long list, Back returns to the same height.
  await page.setViewportSize({ ...screen, height: 420 })
  await page.evaluate(() => window.scrollTo(0, 200))
  const top = await page.evaluate(() => scrollY)
  assert.ok(top > 50)
  await page.waitForTimeout(400)
  await view(page, 'calendar')
  await page.getByRole('heading', { level: 1, name: 'Calendar' }).waitFor()
  await page.goBack()
  await row('Alpha').waitFor()
  await page.waitForFunction((y) => scrollY === y, top)
  await sound(page, 'Tools')
})

// On a slow phone the page can still be finishing its work when someone goes
// back. The new page's empty filter must not replace the one they return to.
test('going back at once keeps the filter on a slow device', async () => {
  const page = await visitor(phone)
  await page.goto(origin)
  await register(page, 'Esi Quick')
  await page.getByRole('heading', { name: 'Start your personal tracker' }).waitFor()
  await view(page, 'tools')
  for (const [name, access] of [
    ['Alpha', 'Licensed'],
    ['Beta', 'Free'],
  ]) {
    await main(page).getByRole('button', { name: 'Add tool' }).click()
    await page.getByLabel('Tool name').fill(name)
    await dialog(page).getByLabel('Access type').selectOption(access)
    await dialog(page).getByRole('button', { name: 'Add tool' }).click()
    await saved(page).waitFor()
    await button(page, 'Close').click()
  }
  const alpha = main(page).getByRole('button', { name: /Alpha/ })
  await main(page).getByRole('button', { name: /^Free/ }).click()
  await alpha.first().waitFor({ state: 'detached' })
  const session = await page.context().newCDPSession(page)
  await session.send('Emulation.setCPUThrottlingRate', { rate: 6 })
  for (let time = 0; time < 12; time++) {
    // Leaves, and goes back within milliseconds of the new page's appearance.
    await page.evaluate(
      (wait) =>
        new Promise((done) => {
          const watch = new MutationObserver(() => {
            if (document.querySelector('main h1')?.textContent !== 'Calendar') return
            watch.disconnect()
            setTimeout(() => done(history.back()), wait)
          })
          watch.observe(document.body, { childList: true, subtree: true, characterData: true })
          location.hash = '/calendar'
        }),
      time % 5,
    )
    await page.getByRole('heading', { level: 1, name: 'Tools' }).waitFor()
    await page.waitForTimeout(500)
    assert.match(page.url(), /#\/tools$/)
    assert.equal(await alpha.count(), 0, 'return ' + (time + 1))
  }
})

// The page can be drawn again while the browser is still announcing a step back.
// A click in the same moment forces that here; on a slow phone it just happens.
test('one press of Back passes a closed item, also while the page is drawn', async () => {
  const page = await visitor(phone)
  await page.goto(origin)
  await register(page, 'Adwoa Back')
  await page.getByRole('heading', { name: 'Start your personal tracker' }).waitFor()
  await view(page, 'tools')
  await main(page).getByRole('button', { name: 'Add tool' }).click()
  await page.getByLabel('Tool name').fill('Gamma')
  await dialog(page).getByRole('button', { name: 'Add tool' }).click()
  await saved(page).waitFor()
  await button(page, 'Close').click()
  await gone(page)
  // Listens before the app does, like the framework.
  await page.addInitScript(() =>
    addEventListener('popstate', () => document.querySelector('[aria-label="Open navigation"]').click(), {
      once: true,
    }),
  )
  await page.reload()
  await main(page).getByRole('button', { name: /Gamma/ }).first().waitFor()
  await page.goBack()
  await page.getByRole('heading', { level: 1, name: 'Overview' }).waitFor()
})

test('returned and approved work reaches the person who sent it', async () => {
  const lead = await visitor(desk)
  await lead.goto(origin)
  await register(lead, 'Kofi Lead')
  await lead.getByRole('heading', { name: 'Start your personal tracker' }).waitFor()
  await lead.locator('.workspace-switch').click()
  await button(lead, 'Set up or join a team').click()
  await lead.getByLabel('Or start a team').fill('Harbor Works')
  await button(lead, 'Create team').click()
  await view(lead, 'team')
  await button(lead, 'Invite member').click()
  await lead.getByLabel('Full name').fill('Efua Staff')
  await lead.getByLabel('Role').selectOption('Staff')
  await button(lead, 'Create invitation').click()
  const link = await lead.getByLabel('Link to share').inputValue()

  const staff = await visitor(phone)
  await staff.goto(link)
  await register(staff, 'Efua Staff')
  await button(staff, 'Join team').click()
  await staff.getByRole('heading', { name: 'Members' }).waitFor()
  await view(staff, 'records')
  await main(staff).getByRole('button', { name: 'New record' }).click()
  await staff.getByLabel('Record name').fill('Generator check')
  await dialog(staff).locator('select').first().selectOption('Complete')
  await staff.getByLabel('Record template').selectOption({ label: 'General log · v1' })
  await dialog(staff).locator('input[type=date]').first().fill('2026-12-26')
  await staff.getByLabel(/^Notes/).fill('Ran 10 minutes')
  await button(staff, 'Save record').click()
  await button(staff, 'Submit for review').click()
  await dialog(staff).getByText('Waiting for a supervisor').waitFor()
  await button(staff, 'Close').click()
  await view(staff, 'overview')

  const answer = async (choice) => {
    await view(lead, 'overview')
    await lead.reload()
    await lead.getByText('awaiting review').click()
    if (choice === 'Return for changes') await lead.getByLabel('Review note').fill('Add the meter reading')
    await button(lead, choice).click()
    await dialog(lead).getByText(choice === 'Approve' ? 'Approved' : 'Returned', { exact: true }).last().waitFor()
    await button(lead, 'Close').click()
    // The person who answered isn't told about their own answer.
    assert.equal(await lead.getByText('Returned to you').count(), 0)
    await staff.reload()
  }
  await answer('Return for changes')
  const notice = main(staff).getByRole('button', { name: /Returned to you/ })
  await notice.waitFor()
  await sound(staff, 'Overview with returned work')
  await staff.setViewportSize(desk)
  await sound(staff, 'Overview with returned work, wide')
  await staff.setViewportSize(phone)
  await button(staff, 'Profile menu').click()
  await button(staff, 'Notifications (1)').click()
  await dialog(staff).getByText(/^Returned by Kofi Lead on .+ \d\d:\d\d: Add the meter reading$/).waitFor()
  await sound(staff, 'Notifications')
  await button(staff, 'Close').click()
  await notice.click()
  await dialog(staff).getByText(/^Returned by Kofi Lead on .+ \d\d:\d\d: Add the meter reading/).waitFor()
  await sound(staff, 'Returned record')
  await button(staff, 'Resubmit').click()
  await dialog(staff).getByText('Waiting for a supervisor').waitFor()
  await staff.goBack()
  await gone(staff)
  await notice.waitFor({ state: 'detached' })

  await answer('Approve')
  const approved = main(staff).getByRole('button', { name: /^Approved/ })
  await approved.click()
  await dialog(staff).getByText('Approved records are locked').waitFor()
  await button(staff, 'Close').click()
  // Once opened, it is no longer news.
  await approved.waitFor({ state: 'detached' })
})
