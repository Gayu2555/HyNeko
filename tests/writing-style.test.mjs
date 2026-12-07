import test from 'node:test'
import assert from 'node:assert/strict'
import { buildWritingStyleRules, resolveWritingStyle, WRITING_STYLES } from '../packages/st-core/src/writing-style.js'

test('every writing style resolves to a non-empty rule', () => {
  for (const style of WRITING_STYLES) {
    assert.equal(resolveWritingStyle(style.name)?.name, style.name)
    assert.match(buildWritingStyleRules(style.name), /^WRITING STYLE \(required\): \S/)
  }
})

test('style lookup is case-insensitive and trims whitespace', () => {
  assert.equal(resolveWritingStyle('  cinematic ')?.name, 'Cinematic')
  assert.equal(resolveWritingStyle('POETIC')?.name, 'Poetic')
})

test('unknown or missing style produces no rule so old plots are unchanged', () => {
  assert.equal(resolveWritingStyle('Noir'), null)
  assert.equal(resolveWritingStyle(''), null)
  assert.equal(resolveWritingStyle(undefined), null)
  assert.equal(buildWritingStyleRules('Noir'), '')
  assert.equal(buildWritingStyleRules(null), '')
})

test('style names are unique', () => {
  const names = WRITING_STYLES.map((style) => style.name)
  assert.equal(new Set(names).size, names.length)
})
