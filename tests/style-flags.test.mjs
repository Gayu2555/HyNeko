import test from 'node:test'
import assert from 'node:assert/strict'
import { activeStyleFlags, buildStyleRules, ENVIRONMENT_FLAGS, CHARACTER_FLAGS, isStyleFlagOn, STYLE_FLAGS } from '../packages/st-core/src/style-flags.js'

test('no active flags produces an empty rule so the prompt is unchanged', () => {
  assert.equal(buildStyleRules({}), '')
  assert.equal(buildStyleRules(null), '')
  assert.equal(buildStyleRules(undefined), '')
  assert.deepEqual(activeStyleFlags({ date: false, mood: false }), [])
})

test('active flags are listed in canonical order with one rule each', () => {
  const rules = buildStyleRules({ mood: true, date: true, weather: true })
  assert.match(rules, /^ROLEPLAY STYLE \(required\):/)
  const lines = rules.split('\n')
  assert.equal(lines[0], 'ROLEPLAY STYLE (required):')
  // date (environment) harus muncul sebelum mood (characters) sesuai urutan kanonik
  const dateAt = lines.findIndex((line) => line.includes('in-story date'))
  const moodAt = lines.findIndex((line) => line.includes('mood'))
  assert.ok(dateAt > 1 && moodAt > dateAt)
  assert.equal(lines.filter((line) => line.startsWith('- ')).length, 3)
})

test('unknown and non-boolean flags are ignored', () => {
  assert.deepEqual(activeStyleFlags({ spaceship: true, date: 'yes', time: 1 }), [])
  assert.equal(isStyleFlagOn({ date: true }, 'date'), true)
  assert.equal(isStyleFlagOn({ date: true }, 'spaceship'), false)
  assert.equal(isStyleFlagOn({ date: 'true' }, 'date'), false)
})

test('every flag key is unique and has a non-empty rule', () => {
  const keys = STYLE_FLAGS.map((flag) => flag.key)
  assert.equal(new Set(keys).size, keys.length)
  for (const flag of STYLE_FLAGS) {
    assert.ok(flag.label && flag.rule.length > 20)
  }
  assert.equal(ENVIRONMENT_FLAGS.length, 5)
  assert.equal(CHARACTER_FLAGS.length, 6)
})
