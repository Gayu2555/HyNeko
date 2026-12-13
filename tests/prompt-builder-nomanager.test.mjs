import test from 'node:test'
import assert from 'node:assert/strict'
import { buildChatPrompt } from '../packages/st-core/src/index.js'
import { DEFAULT_PROMPT_BLOCKS } from '../packages/st-core/src/index.js'
import { fitHistory } from '../packages/st-core/src/index.js'

// Jalur tanpa manager (promptManager null): sebelumnya TIDAK ada test yang
// menjangkau jalur ini, sehingga dua bug lolos: summary terduplikasi dan
// LANGUAGE_RULE hanya hidup di jalur ini. Test di sini adalah penjaganya.

function noManager(overrides = {}) {
  return {
    systemPrompt: 'You are a roleplay character.',
    personaDescription: 'Name: Jane\nA curious traveler.',
    glossary: 'Ari: tetap Ari.',
    historySummary: 'Jane arrived at the inn and met Ari.',
    character: { name: 'Jasmine', description: 'A calm innkeeper.' },
    chatHistory: [
      { role: 'user', content: 'Hello Jasmine, how is the inn?' },
      { role: 'assistant', content: 'The inn is quiet tonight, Jane.' },
      { role: 'user', content: 'Tell me about the storm outside.' },
    ],
    macros: { char: 'Jasmine', user: 'Jane' },
    contextSize: 4096,
    maxTokens: 512,
    ...overrides,
  }
}

test('no-manager path: summary appears exactly once', () => {
  const built = buildChatPrompt(noManager())
  const all = built.messages.map((m) => m.content).join('\n')
  const hits = (all.match(/Jane arrived at the inn/g) || []).length
  assert.equal(hits, 1, `summary muncul ${hits} kali di jalur tanpa-manager (bug: dobel)`)
})

test('no-manager path: LANGUAGE_RULE present as first system message', () => {
  const built = buildChatPrompt(noManager())
  assert.match(built.messages[0].content, /same language as the user's latest message/i)
  assert.equal(built.messages[0].role, 'system')
})

test('manager path: LANGUAGE_RULE also present (not only no-manager)', () => {
  const built = buildChatPrompt(noManager({ promptManager: DEFAULT_PROMPT_BLOCKS }))
  const all = built.messages.map((m) => m.content).join('\n')
  const hits = (all.match(/same language as the user's latest message/gi) || []).length
  assert.ok(hits >= 1, `LANGUAGE_RULE hilang di jalur manager (ditemukan ${hits} kali)`)
})

test('breakdown totals equal the tokens of messages actually sent', () => {
  // Invarian: jumlah breakdown == token seluruh pesan yang dikirim
  // (di ukur ulang independen dari pesan akhir). Mencegah drift antara
  // perhitungan baseTokens dan isi pesan nyata.
  for (const [label, input] of [
    ['no-manager', noManager()],
    ['manager', noManager({ promptManager: DEFAULT_PROMPT_BLOCKS })],
  ]) {
    const built = buildChatPrompt(input)
    assert.ok(built.context, `${label}: context harus ada`)
    const tracked = Object.values(built.context.breakdown).reduce((a, b) => a + b, 0)
    // Token pesan aktual (setiap pesan sebagai satu pesan chat).
    const actual = built.messages.reduce((sum, m) => sum + fitHistory([m], { budget: 0 }).used, 0)
    assert.ok(
      Math.abs(tracked - actual) <= Math.max(4, actual * 0.02),
      `${label}: breakdown (${tracked}) jauh dari pesan terkirim (${actual})`,
    )
    assert.equal(built.context.usedTokens, actual, `${label}: usedTokens harus sama dengan token pesan final`)
  }
})

test('manager with history block disabled: breakdown history follows reality', () => {
  const blocks = DEFAULT_PROMPT_BLOCKS.map((b) => (b.id === 'history' ? { ...b, enabled: false } : b))
  const built = buildChatPrompt(noManager({ promptManager: blocks }))
  const historySent = built.messages.filter((m) => /^Hello Jasmine/.test(m.content) || /^The inn is quiet/.test(m.content) || /^Tell me about/.test(m.content))
  assert.equal(historySent.length, 0, 'history tidak boleh terkirim bila blok history disabled')
  const trackedHistory = built.context.breakdown.history || 0
  assert.equal(trackedHistory, 0, `breakdown.history harus 0 bila history tidak terkirim, dapat ${trackedHistory}`)
})

test('instruct collapse: breakdown reflects the single flattened message', () => {
  const built = buildChatPrompt(noManager({
    promptManager: DEFAULT_PROMPT_BLOCKS,
    instruct: { userPrefix: 'USER: ', userSuffix: '\n', assistantPrefix: 'ASSISTANT: ', assistantSuffix: '\n', systemFallbackToUser: true },
  }))
  assert.equal(built.messages.length, 1)
  const tracked = Object.values(built.context.breakdown).reduce((a, b) => a + b, 0)
  const actual = fitHistory([built.messages[0]], { budget: 0 }).used
  assert.ok(
    Math.abs(tracked - actual) <= Math.max(4, actual * 0.02),
    `instruct: breakdown (${tracked}) harus mengikuti 1 pesan terkirim (${actual})`,
  )
})
