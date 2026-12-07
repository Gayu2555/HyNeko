import test from 'node:test'
import assert from 'node:assert/strict'
import { expandMacros } from '../packages/st-core/src/macros.js'

test('char, character, charname, user, and username macros expand', () => {
  const text = '{{char}}|{{character}}|{{charname}}|{{user}}|{{username}}'
  assert.equal(expandMacros(text, { char: 'Dewi', user: 'Jane' }), 'Dewi|Dewi|Dewi|Jane|Jane')
})

test('macro names are case-insensitive', () => {
  assert.equal(expandMacros('{{CHAR}} untuk {{USER}}', { char: 'Dewi', user: 'Jane' }), 'Dewi untuk Jane')
})

test('unknown macros stay literal', () => {
  assert.equal(expandMacros('{{nope}}', {}), '{{nope}}')
})
