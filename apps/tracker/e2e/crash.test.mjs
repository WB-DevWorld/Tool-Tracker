// What someone sees when the page itself crashes. In a real browser against
// the real API and database (see app.mjs).
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import { button, close, desk, main, open, phone, sound, view, visitor } from './app.mjs'

const origin = 'http://localhost:3470'
before(() => open(3470))
after(close)

for (const [name, viewport] of Object.entries({ phone, desk }))
  test('a crashed page gives a number and a way on: ' + name, async () => {
    const page = await visitor(viewport)
    await page.goto(origin)
    await button(page, 'Create a free account').click()
    await page.getByLabel('Name').fill('Ama Crash')
    await page.getByLabel('Email').fill(randomUUID() + '@example.com')
    await page.getByLabel('Password').fill(randomUUID())
    await button(page, 'Create account').click()
    await page.getByRole('heading', { name: 'Start your personal tracker' }).waitFor()

    // An answer the page can't draw: a tool whose name isn't text.
    const tool = { id: randomUUID(), name: { secret: 'Ama' }, category: 'Other', departments: [] }
    const broken = async (route) => {
      const response = await route.fetch()
      const body = await response.json()
      await route.fulfill({ response, json: { ...body, tools: [{ ...tool, revision: 1 }] } })
    }
    const reports = []
    page.on('request', (r) => r.url().endsWith('/browser-errors') && reports.push(r.postData()))
    await page.route('**/snapshot', broken)
    await view(page, 'tools')
    await page.reload()
    await page.getByRole('heading', { name: 'This page stopped working' }).waitFor()
    await main(page)
      .getByText(/^Error number: \d{3}-\d{3}-\d{3}$/)
      .waitFor()
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/crash-' + name + '.png' })
    assert.equal(reports.length, 1)
    const { kind, view: part, places } = JSON.parse(reports[0])
    assert.match(kind, /Error$/)
    assert.equal(part, 'tools')
    assert.ok(places.length)
    assert.doesNotMatch(reports[0], /Ama|secret/)
    await sound(page, 'A crashed page')

    await page.unroute('**/snapshot', broken)
    await button(page, 'Go to Overview').click()
    await page.getByRole('heading', { name: 'Start your personal tracker' }).waitFor()
  })
