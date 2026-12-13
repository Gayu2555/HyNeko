import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeProvider,
  isOpenAICompatible,
  buildUpstreamRequest,
  SUPPORTED_PROVIDERS,
} from '../packages/st-core/src/providers.js'
import { convertPrompt } from '../packages/st-core/src/prompt-converters.js'

// Penjaga P2 converters: sebelum perbaikan, provider sah seperti
// 'google'/'anthropic'/'Claude' menghasilkan request kosong tanpa error
// (converter jatuh ke default OpenAI sementara upstream mengharapkan
// format native), Gemini tidak menggabungkan role berurutan, Claude
// mengkoersi array media, ai21 membuang tools, source tak dikenal
// diam-diam jadi OpenAI.

const msgs = [
  { role: 'system', content: 'SYS' },
  { role: 'user', content: 'halo satu' },
  { role: 'user', content: 'halo dua' },
  { role: 'assistant', content: 'balas' },
  { role: 'assistant', content: 'balas lagi' },
]

test('normalizeProvider canonicalizes aliases and casing', () => {
  assert.equal(normalizeProvider('google'), 'gemini')
  assert.equal(normalizeProvider('Google'), 'gemini')
  assert.equal(normalizeProvider('anthropic'), 'claude')
  assert.equal(normalizeProvider('Claude'), 'claude')
  assert.equal(normalizeProvider(' GEMINI '), 'gemini')
  assert.equal(normalizeProvider('anthropic-compatible'), 'claude')
  assert.equal(normalizeProvider('openai-compatible'), 'openai-compatible')
  assert.equal(normalizeProvider('router'), 'router')
  assert.equal(normalizeProvider('ai21'), 'ai21')
  assert.equal(normalizeProvider(''), 'openai')
})

test('convertPrompt with alias google produces Gemini contents (not empty OpenAI)', () => {
  const out = convertPrompt('google', msgs)
  assert.ok(Array.isArray(out.contents) && out.contents.length > 0, 'google harus menghasilkan contents Gemini')
  assert.ok(out.systemInstruction, 'system harus jadi systemInstruction')
})

test('convertPrompt with alias anthropic produces Claude system+messages', () => {
  const out = convertPrompt('anthropic', msgs)
  assert.equal(out.system, 'SYS')
  assert.ok(Array.isArray(out.messages) && out.messages.length > 0)
})

test('convertPrompt with capitalized Claude works (case-insensitive)', () => {
  const out = convertPrompt('Claude', msgs)
  assert.equal(out.system, 'SYS')
})

test('Gemini merges consecutive same-role turns into one content with combined parts', () => {
  const out = convertPrompt('gemini', msgs)
  const roles = out.contents.map((c) => c.role)
  assert.deepEqual(roles, ['user', 'model'])
  const firstUser = out.contents[0]
  const texts = firstUser.parts.map((p) => p.text).join(' ')
  assert.ok(texts.includes('halo satu') && texts.includes('halo dua'), 'kedua pesan user harus tergabung')
})

test('Claude merge keeps array content parts (no [object Object])', () => {
  const withMedia = [
    { role: 'user', content: 'lihat ini', media: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } }] },
    { role: 'user', content: 'dan ini juga' },
  ]
  const out = convertPrompt('claude', withMedia)
  const joined = JSON.stringify(out)
  assert.ok(!joined.includes('[object Object]'), `media terkoersi: ${joined.slice(0, 300)}`)
  const first = out.messages[0]
  assert.ok(Array.isArray(first.content), 'content harus tetap array parts')
  assert.ok(first.content.some((p) => p.type === 'image'), 'part image harus bertahan')
  assert.ok(first.content.some((p) => p.text && p.text.includes('dan ini juga')), 'pesan kedua harus tergabung sebagai part teks')
})

test('ai21 is supported as OpenAI-compatible WITH tools (not silently dropped)', () => {
  assert.ok(SUPPORTED_PROVIDERS.includes('ai21'))
  assert.equal(isOpenAICompatible('ai21'), true)
  const tools = [{ type: 'function', function: { name: 'f', description: 'd', parameters: {} } }]
  const out = convertPrompt('ai21', msgs, { tools })
  assert.ok(Array.isArray(out.messages))
  assert.deepEqual(out.tools, tools)
  const spec = buildUpstreamRequest({
    provider: 'ai21', baseUrl: '', apiKey: 'k', model: 'jamba',
    converted: out,
  })
  assert.equal(spec.kind, 'openai')
  assert.match(spec.url, /ai21\.com/)
  assert.deepEqual(spec.body.tools, tools)
})

test('unknown provider throws a clear error (no silent OpenAI fallback)', () => {
  assert.throws(() => convertPrompt('totally-unknown-provider', msgs), /tidak dikenal|unknown/i)
  assert.throws(() => normalizeProvider('totally-unknown-provider'), /tidak dikenal|unknown/i)
})

test('buildUpstreamRequest with alias google routes to Gemini endpoint with contents', () => {
  const converted = convertPrompt('google', msgs)
  const spec = buildUpstreamRequest({
    provider: 'google', baseUrl: '', apiKey: 'AIza-test', model: 'gemini-2.0-flash',
    converted,
  })
  assert.equal(spec.kind, 'gemini')
  assert.match(spec.url, /generativelanguage\.googleapis\.com/)
  assert.ok(spec.body.contents.length > 0)
  assert.ok(spec.body.systemInstruction)
})

test('happy paths unchanged: openai/claude/gemini/cohere canonical names', () => {
  assert.equal(convertPrompt('openai', msgs).messages.length, 5)
  assert.equal(convertPrompt('claude', msgs).system, 'SYS')
  assert.ok(convertPrompt('gemini', msgs).contents.length > 0)
  assert.equal(convertPrompt('cohere', msgs).preamble, 'SYS')
})
