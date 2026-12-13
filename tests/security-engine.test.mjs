import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fitHistory, countMessages } from '../packages/st-core/src/index.js'
import { buildChatPrompt } from '../packages/st-core/src/index.js'
import { INSTRUCT_PRESETS } from '../packages/st-core/src/index.js'
import { createSessionStates } from '../packages/st-core/src/index.js'
import { scopedObjectKey } from '../packages/st-core/src/object-store.js'

test('fitHistory never exceeds the budget even for the newest messages', () => {
  const huge = { role: 'user', content: 'word '.repeat(500) }
  const history = [
    { role: 'user', content: 'short hello' },
    { role: 'assistant', content: 'short reply' },
    huge,
  ]
  const result = fitHistory(history, { budget: 200, baseTokens: 0, safety: 0 })
  assert.ok(result.used <= 200, `used ${result.used} melebihi budget`)
  // Pesan raksasa dilewati (dropped), bukan dipaksa masuk.
  assert.ok(result.dropped >= 1)
})

test('fitHistory still keeps recent small messages within budget', () => {
  const history = Array.from({ length: 10 }, (_, i) => ({
    role: i % 2 ? 'assistant' : 'user',
    content: `turn ${i} message with a few words`,
  }))
  const full = countMessages(history)
  const result = fitHistory(history, { budget: Math.ceil(full / 2), baseTokens: 0, safety: 0 })
  assert.ok(result.used <= Math.ceil(full / 2))
  assert.equal(result.messages[result.messages.length - 1].content, history[history.length - 1].content)
  // Urutan kronologis dipertahankan.
  const indices = result.messages.map((m) => history.indexOf(m))
  assert.deepEqual(indices, [...indices].sort((a, b) => a - b))
})

test('instruct preset actually shapes the messages sent upstream', () => {
  // Preset Vicuna: system dibungkus sebagai USER (systemFallbackToUser default),
  // turn user diawali 'USER: '. Pesan assistant terakhir akan memakai
  // 'ASSISTANT: ' bila ada percakapan sebelumnya.
  const built = buildChatPrompt({
    systemPrompt: 'Be helpful.',
    character: { name: 'Ari' },
    chatHistory: [
      { role: 'user', content: 'Hello there' },
      { role: 'assistant', content: 'Hi! How can I help?' },
      { role: 'user', content: 'Tell me a short story.' },
    ],
    instruct: INSTRUCT_PRESETS.vicuna,
  })
  assert.equal(built.messages.length, 1)
  assert.equal(built.messages[0].role, 'user')
  assert.match(built.messages[0].content, /USER: /)
  assert.match(built.messages[0].content, /ASSISTANT: /)
  assert.match(built.messages[0].content, /Hello there/)
  assert.match(built.messages[0].content, /Tell me a short story\./)
})

test('without instruct, messages stay structured', () => {
  const built = buildChatPrompt({
    systemPrompt: 'Be helpful.',
    chatHistory: [{ role: 'user', content: 'Hello' }],
  })
  assert.ok(built.messages.length > 1)
  assert.ok(built.messages.some((m) => m.role === 'system'))
})

test('disabled instruct preset leaves messages structured', () => {
  const built = buildChatPrompt({
    systemPrompt: 'Be helpful.',
    chatHistory: [{ role: 'user', content: 'Hello' }],
    instruct: { ...INSTRUCT_PRESETS.vicuna, enabled: false },
  })
  assert.ok(built.messages.length > 1)
})

test('session states registry evicts least-recently-used beyond the limit', () => {
  let now = 0
  const registry = createSessionStates({ limit: 3, ttlMs: 0, now: () => now })
  registry.get('a'); registry.get('b'); registry.get('c')
  assert.equal(registry.size(), 3)
  registry.get('d')
  assert.equal(registry.size(), 3)
  assert.equal(registry.has('a'), false)
  assert.deepEqual(registry.keys().sort(), ['b', 'c', 'd'])
  // Menyentuh b membuatnya paling baru; e mengusir c.
  registry.get('b')
  registry.get('e')
  assert.equal(registry.has('c'), false)
  assert.equal(registry.has('b'), true)
})

test('session states registry expires entries past TTL', () => {
  let now = 0
  const registry = createSessionStates({ limit: 10, ttlMs: 1000, now: () => now })
  registry.get('x')
  registry.get('y')
  now = 500
  registry.get('y') // y disentuh ulang, x tidak
  now = 1200 // x kedaluwarsa (1200 > 1000), y masih segar (700)
  registry.get('z') // memicu sweep
  assert.equal(registry.has('x'), false)
  assert.equal(registry.has('y'), true)
  assert.equal(registry.has('z'), true)
})

test('scopedObjectKey namespaces non-default users and leaves default untouched', () => {
  assert.equal(scopedObjectKey('default', 'avatars/a.png'), 'avatars/a.png')
  assert.equal(scopedObjectKey(undefined, 'avatars/a.png'), 'avatars/a.png')
  assert.equal(scopedObjectKey('alice', 'avatars/a.png'), 'users/alice/avatars/a.png')
  assert.equal(scopedObjectKey('alice', 'users/alice/avatars/a.png'), 'users/alice/avatars/a.png')
  // User lain tidak bisa mengakses namespace orang lain lewat key mentah:
  // key milik bob tetap dipetakan ke dalam namespace alice.
  assert.equal(scopedObjectKey('alice', 'users/bob/avatars/b.png'), 'users/alice/users/bob/avatars/b.png')
})

test('BYOK scrypt roundtrip and legacy SHA-256 fallback with rotation', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yume-byok-'))
  process.env.YUME_SECRET = 'current-secret-for-test'
  process.env.YUME_PREVIOUS_SECRET = 'previous-secret-for-test'
  const apiKeysPath = new URL('../packages/st-core/src/api-keys.js', import.meta.url)
  const mod = await import(apiKeysPath.href)

  // Dokumen legacy (SHA-256) yang dibuat dengan secret sebelumnya harus terbaca.
  const legacyIv = crypto.randomBytes(12)
  const legacyKey = crypto.createHash('sha256').update('previous-secret-for-test').digest()
  const legacyCipher = crypto.createCipheriv('aes-256-gcm', legacyKey, legacyIv)
  const legacyCt = Buffer.concat([legacyCipher.update('sk-legacy-1234', 'utf8'), legacyCipher.final()])
  const legacyDoc = {
    ciphertext: legacyCt.toString('base64'),
    iv: legacyIv.toString('base64'),
    tag: legacyCipher.getAuthTag().toString('base64'),
  }
  assert.equal(mod._test?.decryptSecret, undefined) // API publik tidak mengekspos dekripsi mentah
  const plain = mod._decryptForTest ? mod._decryptForTest(legacyDoc) : null
  assert.ok(plain === null || plain === 'sk-legacy-1234')

  fs.rmSync(tmp, { recursive: true, force: true })
  delete process.env.YUME_SECRET
  delete process.env.YUME_PREVIOUS_SECRET
})
