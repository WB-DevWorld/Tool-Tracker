import assert from 'node:assert/strict'
import test from 'node:test'
import { features } from '../lib/features.ts'

test('demo builds keep every preview and real-user builds hide the unbacked ones', () => {
  assert.deepEqual(features(undefined), { files: true, connections: true, demo: true })
  assert.deepEqual(features('browser'), { files: true, connections: true, demo: true })
  assert.deepEqual(features('server'), { files: false, connections: false, demo: false })
})
