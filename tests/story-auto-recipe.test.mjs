import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { buildArchitectPrompt, parseArchitectOutput } from '../packages/st-core/src/index.js'

// /api/story/auto kini resep tipis di atas architect (wizard legacy pensiun).
// Test ini menjaga: (1) prompt ideas/draft dibangun lewat architect yang sama,
// (2) parsing output memakai parseArchitectOutput (recovery bawaan),
// (3) modul story-wizard.js benar-benar sudah tidak ada.

test('story-wizard.js is retired (file gone)', () => {
  assert.equal(fs.existsSync(new URL('../packages/st-core/src/story-wizard.js', import.meta.url)), false)
})

test('architect prompt for ideas (suggest) builds with suggestions schema', () => {
  const built = buildArchitectPrompt({
    action: 'suggest',
    stage: 'description',
    input: 'cerita horror di stasiun kereta',
    count: 4,
    contextSize: 8192,
    maxTokens: 1400,
  })
  const all = built.messages.map((m) => m.content).join('\n')
  assert.match(all, /suggestions/i)
  assert.match(all, /cerita horror di stasiun kereta/)
})

test('parseArchitectOutput maps suggest suggestions to payloads (ideas source)', () => {
  const raw = JSON.stringify({
    suggestions: [
      { title: 'Kereta Terakhir', description: 'Horor di stasiun', why: 'atmosfer kuat', payload: { concept: 'Kereta terakhir menuju kota hilang', genre: 'Horor' } },
    ],
  })
  const parsed = parseArchitectOutput(raw, { stage: 'description', action: 'suggest', context: {} })
  assert.ok(Array.isArray(parsed.suggestions))
  assert.equal(parsed.suggestions[0].title, 'Kereta Terakhir')
  assert.equal(parsed.suggestions[0].payload.concept, 'Kereta terakhir menuju kota hilang')
})

test('handler /story/auto delegates to architect (no wizard import)', () => {
  const src = fs.readFileSync(new URL('../server/api/handlers/story.ts', import.meta.url), 'utf8')
  assert.ok(!src.includes("from '~~/packages/st-core/src/story-wizard.js'"), 'impor wizard harus hilang')
  assert.match(src, /buildArchitectPrompt/)
  assert.match(src, /parseArchitectOutput/)
})
