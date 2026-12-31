// What an unguided staff test elsewhere taught us, tried here: a way back from
// a submitted record, a link straight to an item, refusals that say what to do,
// and a search that forgives spelling (see app.mjs for how it runs).
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import { button, close, desk, dialog, main, open, phone, sound, view, visitor } from './app.mjs'

const origin = 'http://localhost:3450'
before(() => open(3450))
after(close)
const shot = (page, name) =>
  process.env.SHOTS ? page.screenshot({ path: process.env.SHOTS + '/' + name + '.png' }) : undefined

async function register(page, name) {
  await button(page, 'Create a free account').click()
  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Email').fill(randomUUID() + '@example.com')
  await page.getByLabel('Password').fill('lessons-' + randomUUID())
  await button(page, 'Create account').click()
}
// Something a person would set up by hand, sent as the page would send it.
const api = (page, method, path, body) =>
  page.evaluate(
    async ([method, path, body]) => {
      const answer = await fetch('/api/v2/' + path, {
        method,
        headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
        body: body && JSON.stringify(body),
      })
      if (!answer.ok) throw Error(path + ': ' + (await answer.text()))
      return answer.json()
    },
    [method, path, body],
  )

test('staff take back a submitted record, and links and refusals lead somewhere', async () => {
  const lead = await visitor(desk)
  await lead.goto(origin)
  await register(lead, 'Adjoa Lead')
  await lead.getByRole('heading', { name: 'Start your personal tracker' }).waitFor()
  await lead.locator('.workspace-switch').click()
  await button(lead, 'Set up or join a team').click()
  await lead.getByLabel('Or start a team').fill('Harbor Works')
  await button(lead, 'Create team').click()
  await view(lead, 'team')
  await button(lead, 'Invite member').click()
  await lead.getByLabel('Full name').fill('Kofi Staff')
  await button(lead, 'Create invitation').click()
  const invitation = await lead.getByLabel('Link to share').inputValue()

  const staff = await visitor(phone)
  await staff.goto(invitation)
  await register(staff, 'Kofi Staff')
  await button(staff, 'Join team').click()
  await staff.getByRole('heading', { name: 'Members' }).waitFor()

  // The same link a second time explains itself.
  const late = await visitor(phone)
  await late.goto(invitation)
  await register(late, 'Yaw Late')
  await button(late, 'Join team').click()
  await late.getByText('This invitation link doesn’t work any more').waitFor()
  await shot(late, 'used-link')

  const spaces = await api(lead, 'GET', 'workspaces')
  const team = spaces.entries.find((w) => w.kind === 'organization').id
  const form = await api(lead, 'POST', `workspaces/${team}/templates`, {
    name: 'Inspection',
    fields: [{ id: 'result', label: 'Result', kind: 'text', required: true }],
  })
  const record = await api(staff, 'POST', `workspaces/${team}/records`, {
    name: 'Boiler check',
    category: 'E-commerce',
    templateId: form.id,
    templateVersion: 1,
    status: 'Complete',
    values: { result: 'Passed' },
  })

  // The link of a reminder email opens the item itself, also after signing in.
  const link = `${origin}/#/open/${team}/${record.id}`
  const fresh = await staff.context().newPage()
  await fresh.goto(link)
  await fresh.getByRole('heading', { name: 'Record details' }).waitFor()
  await fresh.close()
  await staff.goto(link)
  const review = staff.getByLabel('Approval workflow')
  await review.getByRole('button', { name: 'Submit for review' }).click()
  await review.getByText('Take it back to change something first').waitFor()
  await sound(staff, 'Submitted record')
  await review.scrollIntoViewIfNeeded()
  await shot(staff, 'submitted')

  await lead.goto(link)
  await lead.getByLabel('Approval workflow').getByRole('button', { name: 'Approve' }).waitFor()
  assert.equal(await button(lead, 'Take back').count(), 0)

  await review.getByRole('button', { name: 'Take back' }).click()
  await review.getByRole('button', { name: 'Submit for review' }).waitFor()
  await dialog(staff).getByRole('button', { name: 'Edit', exact: true }).waitFor()
  await review.getByText('Review history (2)').click()
  await review.getByText('Taken back · Kofi Staff').last().waitFor()

  // The supervisor still has the submission on screen; approving it is refused.
  await lead.getByLabel('Approval workflow').getByRole('button', { name: 'Approve' }).click()
  await lead.getByText('Reload to see the latest version').first().waitFor()

  // Someone outside the team learns that the link is not for them.
  await late.goto(link)
  await late.getByText('this account can’t see it').waitFor()

  await staff.reload()
  await button(staff, 'Close').click()
  await view(staff, 'records')
  await staff.getByPlaceholder(/Search/).first().fill('ecommerce')
  await main(staff).getByRole('button', { name: /^Boiler check/ }).first().waitFor()
})
