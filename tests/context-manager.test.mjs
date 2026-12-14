import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveBudget, fitHistory, countMessages } from '../packages/st-core/src/index.js'

test('resolveBudget subtracts output reserve', () => {
  assert.deepEqual(resolveBudget({ contextSize: 4096, maxTokens: 512 }), {
    contextSize: 4096,
    maxTokens: 512,
    budget: 3584,
  })
  assert.deepEqual(resolveBudget({ contextSize: 0, maxTokens: 512 }), {
    contextSize: 0,
    maxTokens: 512,
    budget: 0,
  })
})

test('fitHistory keeps the newest messages and preserves chronological order', () => {
  const history = Array.from({ length: 12 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `message number ${i} with some words` }))
  const full = countMessages(history)
  const result = fitHistory(history, { budget: Math.ceil(full / 3), baseTokens: 0, safety: 0 })
  assert.ok(result.messages.length < history.length)
  assert.ok(result.dropped > 0)
  // E3 pin: pesan pembuka dipin (4 pertama bila muat) — yang dibuang dari
  // tengah. Pesan terbaru tetap harus ikut bila muat setelah pin.
  assert.equal(result.messages[0].content, history[0].content)
  assert.ok(result.messages.some((m) => m.content === history[history.length - 1].content))
  assert.ok(result.used <= Math.ceil(full / 3))
})

test('fitHistory returns everything when there is no budget', () => {
  const history = [{ role: 'user', content: 'hello' }]
  const result = fitHistory(history, { budget: 0 })
  assert.equal(result.messages.length, 1)
  assert.equal(result.dropped, 0)
})
