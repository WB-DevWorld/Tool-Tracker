// The public pages in a real browser, with and without scripts. Skipped while
// the build has none, because their wording is not approved yet. To run it
// before that, build with PUBLIC_PAGES_FILE (docs/PUBLIC-PAGES.md).
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { button, close, desk, open, phone, sound, visitor } from './app.mjs'
import { readWording } from '../scripts/wording.mjs'

const origin = 'http://localhost:3430'
const built = existsSync(new URL('../out/security.html', import.meta.url))
const skip = built ? false : 'this build has no public pages'
const { home, security } = built ? JSON.parse(await readWording()) : {}
before(() => built && open(3430))
after(close)

test('without scripts both pages can be read and lead to each other', { skip }, async () => {
  const page = await visitor(phone, { javaScriptEnabled: false })
  await page.goto(origin)
  assert.equal(await page.title(), home.title)
  await page.getByText(home.intro).waitFor()
  for (const { title } of home.questions.items) await page.getByText(title).waitFor()
  assert.equal(await page.locator('.skeleton').isVisible(), false)
  await page.getByRole('navigation').getByRole('link', { name: 'Security' }).click()
  await page.getByRole('heading', { level: 1, name: security.heading }).waitFor()
  assert.equal(await page.title(), security.title)
  for (const point of security.sections.flatMap((x) => x.points)) await page.getByText(point).waitFor()
})

test('with scripts the welcome page tells the same story and starts an account', { skip }, async () => {
  for (const size of [phone, desk]) {
    const page = await visitor(size)
    await page.goto(origin)
    await button(page, home.action).first().waitFor()
    assert.equal(await page.locator('h1').count(), 1)
    await sound(page, 'Welcome')
    // At the foot too, because a phone has no room for it at the top.
    await button(page, 'How it works').last().click()
    const steps = page.getByRole('heading', { name: home.steps.title })
    assert.ok(await steps.evaluate((el) => el === document.activeElement), 'focus did not move to the steps')
    await button(page, home.action).first().click()
    await page.getByRole('dialog').waitFor()
    await page.goto(origin + '/security')
    await page.getByRole('heading', { level: 1, name: security.heading }).waitFor()
    await sound(page, 'Security')
    assert.deepEqual(page.faults, [])
  }
})
