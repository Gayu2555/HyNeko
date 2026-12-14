import test from 'node:test'
import assert from 'node:assert/strict'
import { buildChatPrompt } from '../packages/st-core/src/index.js'
import { DEFAULT_PROMPT_BLOCKS } from '../packages/st-core/src/index.js'

function baseInput(extra = {}) {
  return {
    systemPrompt: 'You are a roleplay character.',
    personaDescription: 'Name: Jane\nA curious traveler.',
    glossary: 'Ari: tetap Ari.\nLonceng Tenggelam: artefak, jangan diterjemahkan.',
    historySummary: 'Jane arrived at the inn and met Ari.',
    character: { name: 'Jasmine', description: 'A calm innkeeper.' },
    chatHistory: Array.from({ length: 20 }, (_, i) => ({
      role: i % 2 ? 'assistant' : 'user',
      content: `turn ${i}: the story continues with enough words to consume tokens.`,
    })),
    promptManager: DEFAULT_PROMPT_BLOCKS,
    macros: { char: 'Jasmine', user: 'Jane' },
    contextSize: 2048,
    maxTokens: 256,
    ...extra,
  }
}

test('prompt contains glossary and summary without literal placeholders', () => {
  const built = buildChatPrompt(baseInput())
  const all = built.messages.map((m) => m.content).join('\n')
  assert.match(all, /Ari: tetap Ari\./)
  assert.match(all, /Jane arrived at the inn and met Ari\./)
  assert.ok(!all.includes('{{glossary}}'))
  assert.ok(!all.includes('{{memory}}'))
  assert.equal((all.match(/Jane arrived at the inn/g) || []).length, 1)
})

test('prompt carries a language-following rule', () => {
  const built = buildChatPrompt(baseInput())
  const all = built.messages.map((m) => m.content).join('\n')
  assert.match(all, /same language as the user's latest message/i)
  assert.match(all, /ENTIRE reply|write fully in Indonesian/i)
  assert.match(all, /no English words|no code-switching/i)
})

test('context exposes token breakdown per component', () => {
  const built = buildChatPrompt(baseInput({ contextSize: 4096 }))
  assert.ok(built.context)
  const breakdown = built.context.breakdown
  assert.ok(breakdown.system > 0)
  assert.ok(breakdown.director > 0)
  assert.ok(breakdown.glossary > 0)
  assert.ok(breakdown.memory > 0)
  assert.ok(breakdown.history > 0)
  assert.ok(built.context.baseTokens > 0)
  assert.ok(built.context.usedTokens >= built.context.baseTokens)
})

test('summary is injected once when the manager has no memory block', () => {
  const blocks = DEFAULT_PROMPT_BLOCKS.filter((b) => b.id !== 'memory')
  const built = buildChatPrompt(baseInput({ promptManager: blocks }))
  const all = built.messages.map((m) => m.content).join('\n')
  assert.equal((all.match(/Jane arrived at the inn/g) || []).length, 1)
})

test('disabled memory block keeps the summary out of the prompt', () => {
  const blocks = DEFAULT_PROMPT_BLOCKS.map((b) => (b.id === 'memory' ? { ...b, enabled: false } : b))
  const built = buildChatPrompt(baseInput({ promptManager: blocks }))
  const all = built.messages.map((m) => m.content).join('\n')
  assert.ok(!all.includes('Jane arrived at the inn'))
})

test('oversized world/scene/NPC sections are capped so history survives', () => {
  const huge = 'world detail '.repeat(800)
  const built = buildChatPrompt(baseInput({
    worldStateText: huge,
    sceneText: huge,
    npcDossiers: huge,
    contextSize: 4096,
  }))
  const truncated = built.messages.filter((m) => m.content.includes('section truncated'))
  assert.ok(truncated.length >= 3)
  for (const message of truncated) assert.ok(message.content.length < 2400)
  assert.ok(built.context.breakdown.history > 0)
})

test('without context budget history is not trimmed', () => {
  const built = buildChatPrompt(baseInput({ contextSize: 0 }))
  assert.equal(built.context, null)
  const historyMessages = built.messages.filter((m) => /^turn \d+/.test(m.content))
  assert.equal(historyMessages.length, 20)
})

test('speaker format rule is the last system message before history', () => {
  const built = buildChatPrompt(baseInput({
    speakerNames: ['Jasmine', 'Ari'],
    openingDirective: 'a sensory detail',
  }))
  const firstHistory = built.messages.findIndex((m) => /^turn 0/.test(m.content))
  const speaker = built.messages.findIndex((m) => /SPEAKER FORMAT/.test(m.content))
  assert.ok(speaker > 0)
  assert.equal(speaker, firstHistory - 1)
  assert.match(built.messages[speaker].content, /Jasmine, Ari/)
  assert.match(built.messages[speaker].content, /Never write a turn for the player/)
  const opening = built.messages.find((m) => /OPENING BEAT/.test(m.content))
  assert.match(opening.content, /start the reply as Jasmine/)
})

test('single speaker keeps the plain prompt without a speaker rule', () => {
  const built = buildChatPrompt(baseInput({ speakerNames: ['Jasmine'] }))
  assert.ok(!built.messages.some((m) => /SPEAKER FORMAT/.test(m.content)))
})

test('style rules sit before history and before the speaker rule', () => {
  const built = buildChatPrompt(baseInput({
    speakerNames: ['Jasmine', 'Ari'],
    styleRules: 'ROLEPLAY STYLE (required):\n- State the in-story date.',
  }))
  const firstHistory = built.messages.findIndex((m) => /^turn 0/.test(m.content))
  const style = built.messages.findIndex((m) => /ROLEPLAY STYLE/.test(m.content))
  const speaker = built.messages.findIndex((m) => /SPEAKER FORMAT/.test(m.content))
  assert.ok(style > 0)
  assert.ok(style < firstHistory)
  assert.ok(style < speaker, 'style rule must come before the speaker rule')
  assert.equal(built.context.breakdown.style > 0, true)
})

test('no style rule message is added when styleRules is empty', () => {
  const built = buildChatPrompt(baseInput({ styleRules: '' }))
  assert.ok(!built.messages.some((m) => /ROLEPLAY STYLE/.test(m.content)))
  assert.equal(built.context.breakdown.style, undefined)
})

test('writing style rule sits before history and is counted in the budget', () => {
  const built = buildChatPrompt(baseInput({ writingStyleRules: 'WRITING STYLE (required): Be concise.' }))
  const firstHistory = built.messages.findIndex((m) => /^turn 0/.test(m.content))
  const style = built.messages.findIndex((m) => /WRITING STYLE/.test(m.content))
  assert.ok(style > 0)
  assert.ok(style < firstHistory)
  assert.equal(built.context.breakdown.writing_style > 0, true)
})

test('no writing style message is added when the rule is empty', () => {
  const built = buildChatPrompt(baseInput({ writingStyleRules: '' }))
  assert.ok(!built.messages.some((m) => /WRITING STYLE/.test(m.content)))
  assert.equal(built.context.breakdown.writing_style, undefined)
})
