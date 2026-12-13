import test from 'node:test'
import assert from 'node:assert/strict'
import { buildArchitectPrompt, parseArchitectOutput, repairTruncatedJson } from '../packages/st-core/src/index.js'

test('suggest parses a suggestion payload', () => {
  const text = JSON.stringify({
    suggestions: [{
      title: 'A quiet harbor',
      description: 'A foggy port town.',
      why: 'Fits the mystery.',
      implications: 'Adds isolation.',
      payload: { genre: 'Mystery', setting: 'Harbor town', concept: 'A missing ship' },
    }],
  })
  const parsed = parseArchitectOutput(text, { stage: 'description', action: 'suggest' })
  assert.equal(parsed.suggestions.length, 1)
  assert.equal(parsed.suggestions[0].payload.genre, 'Mystery')
  assert.equal(parsed.suggestions[0].hasPayload, true)
})

test('custom returns normalized stage data', () => {
  const text = JSON.stringify({ data: { premise: 'A debt comes due', theme: 'loyalty' }, notes: 'Kept short.' })
  const parsed = parseArchitectOutput(text, { stage: 'core', action: 'custom' })
  assert.equal(parsed.data.premise, 'A debt comes due')
  assert.equal(parsed.notes, 'Kept short.')
})

test('review falls back to plot for unknown stages', () => {
  const text = JSON.stringify({ summary: 'One issue', issues: [{ severity: 'high', stage: 'unknown', problem: 'contradiction', recommendation: 'fix it' }] })
  const parsed = parseArchitectOutput(text, { stage: 'review', action: 'review' })
  assert.equal(parsed.issues[0].stage, 'plot')
  assert.equal(parsed.issues[0].severity, 'high')
})

test('rewrite returns the four plain-language fields', () => {
  const text = JSON.stringify({
    description: 'A foggy harbor.',
    about: 'The town lives on fishing and smuggling.',
    episode: 'Mira waits at the dock.',
    narrator: 'Direct, observant narration.',
    notes: 'Removed metaphors.',
  })
  const parsed = parseArchitectOutput(text, { action: 'rewrite', stage: 'description' })
  assert.equal(parsed.data.description, 'A foggy harbor.')
  assert.equal(parsed.data.narrator, 'Direct, observant narration.')
  assert.equal(parsed.notes, 'Removed metaphors.')
})

test('rewrite prompt asks for plain language and preserves facts', () => {
  const built = buildArchitectPrompt({
    action: 'rewrite',
    stage: 'description',
    input: JSON.stringify({ about: 'The sea was a mouth that swallowed the sun.' }),
  })
  // Periksa gabungan semua pesan system: buildChatPrompt menyisipkan
  // LANGUAGE_RULE sebagai pesan system pertama, jadi .find() saja rapuh.
  const system = built.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n')
  assert.match(system, /plain, concrete, modern language/i)
  assert.match(system, /Do not add new plot events/i)
})

test('truncated JSON is repaired for suggestions', () => {
  const text = '{"suggestions":[{"title":"One","description":"A place","payload":{"genre":"Noir"'
  const repaired = repairTruncatedJson(text)
  assert.equal(repaired.suggestions[0].title, 'One')
  const parsed = parseArchitectOutput(text, { stage: 'description', action: 'suggest' })
  assert.equal(parsed.recovered, true)
  assert.equal(parsed.suggestions[0].title, 'One')
})
