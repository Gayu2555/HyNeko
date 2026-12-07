import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_PROMPT_BLOCKS, migratePromptBlocks } from '../packages/st-core/src/prompt-blocks.js'

test('migrates legacy blocks by adding director, glossary, and memory', () => {
  const legacy = [
    { id: 'system', name: 'System', role: 'system', content: '{{systemPrompt}}', enabled: true },
    { id: 'history', name: 'Chat History', role: 'chat', content: '', enabled: true },
  ]
  const migrated = migratePromptBlocks(legacy)
  const ids = migrated.map((b) => b.id)
  assert.equal(ids[0], 'nsfw')
  assert.ok(ids.includes('director'))
  assert.ok(ids.includes('glossary'))
  assert.ok(ids.includes('memory'))
  assert.ok(ids.indexOf('glossary') < ids.indexOf('character') || !ids.includes('character'))
  assert.ok(ids.indexOf('memory') < ids.indexOf('example') || !ids.includes('example'))
})

test('migration is idempotent and keeps user edits', () => {
  const blocks = DEFAULT_PROMPT_BLOCKS.map((b) => ({ ...b, enabled: b.id !== 'nsfw' }))
  blocks.find((b) => b.id === 'system').content = 'Edited system'
  const once = migratePromptBlocks(blocks)
  const twice = migratePromptBlocks(once)
  assert.deepEqual(twice.map((b) => b.id), once.map((b) => b.id))
  assert.equal(twice.find((b) => b.id === 'system').content, 'Edited system')
})

test('glossary and memory placeholders exist in defaults', () => {
  const glossary = DEFAULT_PROMPT_BLOCKS.find((b) => b.id === 'glossary')
  const memory = DEFAULT_PROMPT_BLOCKS.find((b) => b.id === 'memory')
  assert.match(glossary.content, /\{\{glossary\}\}/)
  assert.match(memory.content, /\{\{memory\}\}/)
})
