import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import test from 'node:test'
import { client } from '../lib/api.ts'
import { fileError as refusal } from '../lib/attachments.ts'
import { matches, sameSpelling } from '../lib/tracker.ts'

test('a search finds the same thing in another spelling', () => {
  assert.ok(matches('E-commerce', 'ecommerce'))
  assert.ok(matches('Ecommerce', 'e commerce'))
  assert.ok(matches('1Password', '1 password'))
  assert.ok(matches('Café Lumière', 'cafe lumiere'))
  assert.ok(matches('Figma Team plan', 'plan figma'))
  assert.ok(matches('Anything', '  '))
  assert.ok(!matches('Figma', 'figjam'))
  assert.ok(!matches('On fire', 'nf'))
})

test('a category keeps the spelling already in use', () => {
  assert.equal(sameSpelling('design', ['Finance', 'Design ']), 'Design')
  assert.equal(sameSpelling('E commerce', ['E-commerce']), 'E-commerce')
  assert.equal(sameSpelling('Designers', ['Design']), 'Designers')
  assert.equal(sameSpelling('', ['Design', undefined]), '')
  assert.equal(sameSpelling('デザイン', ['Design', '財務']), 'デザイン')
})

test('every refusal of the server says what helps, not only that it failed', async () => {
  const source = new URL('../../api/src/workspaces/', import.meta.url)
  const codes = new Set()
  for (const name of await readdir(source))
    if (name.endsWith('.ts') && !name.endsWith('.spec.ts'))
      for (const [, code] of (await readFile(new URL(name, source), 'utf8')).matchAll(
        /(?:new Problem\(\s*(?:403|409),|failed\(\s*'[^']*',)\s*'(\w+)'/g,
      ))
        codes.add(code)
  assert.ok(codes.size > 20)
  // Only a fault in the tracker leads to these; the usual words fit them.
  for (const code of ['FORBIDDEN', 'IDEMPOTENCY_KEY_REUSED', 'PERSONAL_WORKSPACE', 'TEMPLATE_KEY_TAKEN'])
    codes.delete(code)
  const said = async (code) =>
    refusal(
      await client(async () => new Response(JSON.stringify({ code }), { status: 409 }))('x').then(
        () => undefined,
        (e) => e,
      ),
    )
  const usual = await said('OTHER')
  for (const code of codes) assert.notEqual(await said(code), usual, code)
})
