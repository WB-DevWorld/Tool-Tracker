// A long list in a real browser: it is drawn a part at a time, and nothing in
// it is out of reach. See components/Growing.tsx.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import { button, close, main, open, phone, sound, view, visitor } from './app.mjs'

const origin = 'http://localhost:3450'
before(() => open(3450))
after(close)

test('a list of 150 tools shows them all as someone scrolls, and search finds any', async () => {
  const page = await visitor(phone)
  await page.goto(origin)
  await page
    .getByRole('button', { name: /^Create (an|a free) account$/ })
    .first()
    .click()
  await page.getByLabel('Name').fill('Efua Many')
  await page.getByLabel('Email').fill(randomUUID() + '@example.com')
  await page.getByLabel('Password').fill('long-list-' + randomUUID())
  await button(page, 'Create account').click()
  await page.getByRole('heading', { name: 'Start your personal tracker' }).waitFor()
  await page.evaluate(async () => {
    const { entries } = await (await fetch('/api/v2/workspaces')).json()
    const add = (i) =>
      fetch('/api/v2/workspaces/' + entries[0].id + '/tools', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
        body: JSON.stringify({
          name: 'Item ' + i,
          category: 'Design',
          access: 'Free',
          status: 'Active',
        }),
      }).then((r) => r.ok || Promise.reject(Error('refused ' + r.status)))
    for (let i = 1; i <= 150; i += 10)
      await Promise.all(Array.from({ length: 10 }, (_, n) => add(i + n)))
  })
  await page.reload()
  await view(page, 'tools')
  const rows = main(page).getByRole('button', { name: /Item \d+/ })
  const listed = main(page).locator('.data-row:not(.data-head)')
  await rows.first().waitFor()
  await main(page).getByText('150 items').waitFor()
  assert.ok((await listed.count()) < 150, 'The whole list is drawn at once')
  await sound(page, 'A long list')

  // Selecting all takes the rows that aren't drawn yet as well.
  await main(page).getByRole('checkbox', { name: 'Select all' }).check()
  await main(page).getByText('150 selected').waitFor()
  await main(page).getByRole('button', { name: 'Clear selection' }).click()

  for (let i = 0; i < 20 && (await listed.count()) < 150; i++) {
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
    await page.waitForTimeout(150)
  }
  assert.equal(await listed.count(), 150)
  assert.equal(await button(page, 'Show more').count(), 0)

  // Another list starts short again, and search looks through all of them.
  await page.locator('.search input').fill('Item 7')
  await main(page).getByText('24 items').waitFor()
  await main(page).getByText('Item 77', { exact: true }).waitFor()
  assert.deepEqual(page.faults, [])
})
