import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  stripReasoningText,
  parseReasoning,
  findReasoningTemplate,
  DEFAULT_REASONING_TEMPLATES,
} from '../packages/st-core/src/index.js'
import { buildChatPrompt } from '../packages/st-core/src/index.js'
import { DEFAULT_PROMPT_BLOCKS } from '../packages/st-core/src/index.js'
import { expandMacros } from '../packages/st-core/src/index.js'

test('canonical strip: closed thinking removed, answer kept', () => {
  const out = stripReasoningText('<thinking>plan plan</thinking>\nHalo dunia.', 'Think XML')
  assert.equal(out, 'Halo dunia.')
})

test('canonical strip: UNCLOSED thinking never leaks into the reply', () => {
  // Perilaku lama klien: return text utuh (bocor). Kanonik: kosong.
  const out = stripReasoningText('<thinking>secret thoughts without close', 'Think XML')
  assert.equal(out, '')
})

test('canonical strip: no prefix at start means untouched', () => {
  assert.equal(stripReasoningText('just a normal reply', 'Think XML'), 'just a normal reply')
  assert.equal(stripReasoningText('text <thinking>x</thinking> tail', 'Think XML'), 'text <thinking>x</thinking> tail')
})

test('findReasoningTemplate: none/unknown/empty yield null', () => {
  assert.equal(findReasoningTemplate('None'), null)
  assert.equal(findReasoningTemplate('nope'), null)
  assert.equal(findReasoningTemplate(''), null)
  assert.equal(findReasoningTemplate('think xml')?.name, 'Think XML')
})

test('templates have no dead separator field; effort map is gone', () => {
  for (const t of DEFAULT_REASONING_TEMPLATES) {
    assert.equal('separator' in t, false, `${t.name} masih punya field separator mati`)
  }
  const idx = fs.readFileSync(new URL('../packages/st-core/src/index.js', import.meta.url), 'utf8')
  assert.ok(!idx.includes('REASONING_EFFORT_MAP'), 'REASONING_EFFORT_MAP harus dihapus dari barrel')
})

test('client no longer defines its own stripper or templates', () => {
  const shared = fs.readFileSync(new URL('../composables/api/shared.ts', import.meta.url), 'utf8')
  assert.ok(!shared.includes('export function stripReasoningText(text: string, name: string)'), 'duplikat klien harus hilang')
  assert.ok(!shared.includes('REASONING_TEMPLATES = ['), 'salinan template klien harus hilang')
  // Klien mengimpor lewat barrel st-core (satu-satunya pintu publik).
  assert.match(shared, /from '~\/packages\/st-core\/src\/index\.js'/)
  assert.match(shared, /stripReasoningText/)
})

test('manager path expands macros exactly once (setvar mutates once)', () => {
  // {{setvar:counter:}} + {{addvar:counter:5}} + {{getvar:counter}}:
  // bila expand dua kali, addvar berjalan dua kali (counter 10, bukan 5).
  const vars = {}
  const built = buildChatPrompt({
    systemPrompt: '{{setvar:counter:0}}{{addvar:counter:5}}counter={{getvar:counter}}',
    character: { name: 'Jasmine' },
    chatHistory: [{ role: 'user', content: 'hi' }],
    promptManager: DEFAULT_PROMPT_BLOCKS,
    macros: { char: 'Jasmine', user: 'Jane', vars },
  })
  const all = built.messages.map((m) => m.content).join('\n')
  assert.match(all, /counter=5/)
  assert.equal(vars.counter, 5)
})

test('manager path: $-patterns in values are not corrupted by placeholder substitution', () => {
  // Nilai placeholder berisi $$ / $& / $' — dengan replacer string lama,
  // String.replace akan menafsirkannya sebagai pola khusus.
  const built = buildChatPrompt({
    systemPrompt: 'Harga $$ dan $& dan $\' tetap.',
    character: { name: 'Jasmine' },
    chatHistory: [{ role: 'user', content: 'hi' }],
    promptManager: DEFAULT_PROMPT_BLOCKS,
    macros: { char: 'Jasmine', user: 'Jane' },
  })
  const all = built.messages.map((m) => m.content).join('\n')
  assert.ok(all.includes('Harga $$ dan $&'), `nilai $ korup: ${all.slice(0, 200)}`)
})

test('no-manager path still expands character macros exactly once', () => {
  const built = buildChatPrompt({
    systemPrompt: 'Kamu {{char}}.',
    character: { name: 'Jasmine', description: 'Saya {{char}} dan suka {{user}}.' },
    chatHistory: [{ role: 'user', content: 'hi' }],
    macros: { char: 'Jasmine', user: 'Jane' },
  })
  const all = built.messages.map((m) => m.content).join('\n')
  assert.ok(all.includes('Saya Jasmine dan suka Jane.'))
})

test('expandMacros: unknown macro stays literal, setvar returns empty', () => {
  const ctx = { char: 'A', vars: {} }
  assert.equal(expandMacros('a {{unknown:x}} b', ctx), 'a {{unknown:x}} b')
  assert.equal(expandMacros('{{setvar:k:v}}{{getvar:k}}', ctx), 'v')
})
