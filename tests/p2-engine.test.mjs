import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { INSTRUCT_PRESETS, formatInstruct } from '../packages/st-core/src/index.js'
import { buildChatPrompt } from '../packages/st-core/src/index.js'
import { DEFAULT_PROMPT_BLOCKS } from '../packages/st-core/src/index.js'
import { safetyMarginFor, tokenizerFactorFor, fitHistory, countMessages } from '../packages/st-core/src/index.js'
import { normalizeTags, searchStories, rankingScore, engagementScore } from '../packages/st-core/src/index.js'
import { expandHistoryContent } from '../packages/st-core/src/index.js'
import { directScene } from '../packages/st-core/src/index.js'

// Penjaga P2: instruct system prefix + stop, fit-setelah-expand + margin
// proporsional + faktor provider, discovery word-boundary/tags/likes,
// makro history allowlist, kode mati.

test('llama3/chatml presets keep system prefix (no USER fallback)', () => {
  for (const name of ['llama3', 'chatml']) {
    assert.equal(INSTRUCT_PRESETS[name].systemFallbackToUser, false, `${name} harus systemFallbackToUser:false`)
    const out = formatInstruct([
      { role: 'system', content: 'SYS' },
      { role: 'user', content: 'hi' },
    ], INSTRUCT_PRESETS[name])
    assert.ok(!out.includes('USER: SYS') && !out.includes('user\nSYS'), `${name}: system tidak boleh jadi user`)
    assert.ok(out.includes('SYS'))
  }
})

test('vicuna (no systemPrefix) still falls back system to user', () => {
  assert.notEqual(INSTRUCT_PRESETS.vicuna.systemFallbackToUser, false)
  const out = formatInstruct([{ role: 'system', content: 'SYS' }, { role: 'user', content: 'hi' }], INSTRUCT_PRESETS.vicuna)
  assert.match(out, /USER: SYS/)
})

test('buildChatPrompt exposes instruct stopSequence; handler merges it', () => {
  const built = buildChatPrompt({
    systemPrompt: 'Be helpful.',
    character: { name: 'Ari' },
    chatHistory: [{ role: 'user', content: 'hi' }],
    instruct: INSTRUCT_PRESETS.llama3,
  })
  assert.equal(built.stopSequence, '<|eot_id|>')
  assert.equal(built.messages.length, 1)
  assert.match(built.messages[0].content, /<\|start_header_id\|>system<\|end_header_id\|>/)

  const handler = fs.readFileSync(new URL('../server/api/handlers/prompt.ts', import.meta.url), 'utf8')
  assert.match(handler, /stopSequence/)
  assert.match(handler, /mergedStop/)
})

test('safety margin scales with context (2%, clamped 16..256)', () => {
  assert.equal(safetyMarginFor(0, 0), 16)
  assert.equal(safetyMarginFor(512, 0), 16)
  assert.equal(safetyMarginFor(8192, 0), 164) // 2% dari 8192
  assert.equal(safetyMarginFor(32768, 0), 256) // terclamp atas
})

test('tokenizer factor per provider (claude/local > openai)', () => {
  assert.equal(tokenizerFactorFor('openai'), 1.0)
  assert.ok(tokenizerFactorFor('claude') > 1.0)
  assert.ok(tokenizerFactorFor('local') > tokenizerFactorFor('claude'))
  assert.equal(tokenizerFactorFor('unknown-xyz'), 1.0)
})

test('fitHistory: expanded text is what gets budgeted', () => {
  // History mentah pendek, setelah expand menjadi panjang: fit harus
  // membuangnya karena budget dihitung dari teks final.
  const raw = [{ role: 'user', content: '{{char}} ' + 'x '.repeat(10) }]
  const expanded = [{ role: 'user', content: expandHistoryContent(raw[0].content, { char: 'JasmineTheVeryLongName' }) }]
  const tight = fitHistory(expanded, { budget: 12, baseTokens: 0, safety: 0 })
  assert.ok(tight.used <= 12, `used ${tight.used} harus dalam budget 12 terhadap teks ter-expand`)
})

test('normalizeTags handles string tags from old documents without throwing', () => {
  assert.deepEqual(normalizeTags('Horror, Fantasy'), ['horror', 'fantasy'])
  assert.deepEqual(normalizeTags(['A', ' B ']), ['a', 'b'])
  assert.deepEqual(normalizeTags(undefined), [])
  const hits = searchStories([{ id: '1', title: 'Lantern', desc: 'party tricks', tags: 'Horror, Fantasy' }], 'lantern')
  assert.ok(hits.length === 1)
})

test('word-boundary: "art" does not match inside "party"', () => {
  const stories = [{ id: '1', title: 'Party Tricks', desc: 'fun party games', tags: ['fun'] }]
  assert.equal(searchStories(stories, 'art').length, 0)
  assert.equal(searchStories(stories, 'party').length, 1)
})

test('likes counted once: rankingScore derives only from engagementScore', () => {
  const a = { id: 'a', messages: 100, likes: 0 }
  const b = { id: 'b', messages: 100, likes: 500 }
  // b lebih tinggi HANYA lewat engagement (likes×20 di dalamnya), bukan jalur kedua.
  assert.ok(engagementScore(b) > engagementScore(a))
  assert.ok(rankingScore(b) > rankingScore(a))
  const src = fs.readFileSync(new URL('../packages/st-core/src/index.js', import.meta.url), 'utf8')
  assert.ok(!src.includes('0.25 * likes'), 'komponen likes terpisah harus hilang')
})

test('history macros: setvar/env/file stay literal, char/user/roll expand', () => {
  const vars = {}
  const ctx = { char: 'Jasmine', user: 'Jane', vars, readFile: () => 'SECRET' }
  const out = expandHistoryContent(
    '{{setvar:x:pwned}}{{env:HOME}}{{file:/etc/passwd}} hai {{char}} dan {{user}}',
    ctx,
  )
  assert.ok(out.includes('{{setvar:x:pwned}}'), 'setvar dari history harus literal')
  assert.ok(out.includes('{{env:HOME}}'))
  assert.ok(out.includes('{{file:/etc/passwd}}'))
  assert.ok(out.includes('hai Jasmine dan Jane'))
  assert.equal(vars.x, undefined, 'vars tidak boleh termutasi oleh konten history')
})

test('dead code gone: scanDepth typedef, PromptResult.text, tick events', () => {
  const wi = fs.readFileSync(new URL('../packages/st-core/src/index.js', import.meta.url), 'utf8')
  assert.ok(!wi.includes('scanDepth'), 'scanDepth typedef harus hilang')
  const pb = fs.readFileSync(new URL('../packages/st-core/src/index.js', import.meta.url), 'utf8')
  assert.ok(!pb.includes('@property {string} [text]'), 'PromptResult.text harus hilang')
  const sd = fs.readFileSync(new URL('../packages/st-core/src/index.js', import.meta.url), 'utf8')
  assert.ok(!sd.includes('const events = []'), 'tick events kosong harus hilang')
})

test('faction power is visible in worldText/snapshot (not seeded-then-hidden)', () => {
  const scene = directScene({
    chatId: 'p2-test',
    plot: {
      title: 'Harbor', setting: 'Harbor', conflict: 'Storm over the guild',
      storyBible: {
        characters: [{ id: 'c1', name: 'Ari', role: 'sailor' }],
        factions: [{ id: 'f1', name: 'Guild', objectives: 'control the harbor' }],
        relationships: [], scenes: [],
      },
    },
    worldState: {}, npcs: [],
    history: [{ role: 'user', content: 'Ari waves from the pier' }],
    characterName: 'Ari', playerName: 'Jane',
  })
  assert.match(scene.worldText, /Guild \(neutral; power: \d\/5/)
  assert.equal(typeof scene.compact.factions[0]?.power, 'number')
})
