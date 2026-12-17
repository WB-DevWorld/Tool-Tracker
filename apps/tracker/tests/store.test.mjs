import assert from 'node:assert/strict'
import test from 'node:test'
import { browserStore, selectStore } from '../lib/store.ts'
import { loadState, saveState } from '../lib/model.ts'

test('browser storage is the default store', () => {
  for (const name of [undefined, '', '  ', 'browser', 'BROWSER', 'server', 'constructor', '__proto__'])
    assert.equal(selectStore(name), browserStore, String(name))
})

test('the browser store uses the revision-checked IndexedDB functions', () => {
  assert.equal(browserStore.mode, 'browser')
  assert.equal(browserStore.load, loadState)
  assert.equal(browserStore.save, saveState)
})
