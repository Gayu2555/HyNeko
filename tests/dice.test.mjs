import test from 'node:test'
import assert from 'node:assert/strict'
import { isRollCommand, parseRoll, rollDice } from '../packages/st-core/src/index.js'

test('valid roll commands are parsed', () => {
  assert.deepEqual(parseRoll('/roll 1d20'), { count: 1, sides: 20, modifier: 0 })
  assert.deepEqual(parseRoll('/roll 2d6+3'), { count: 2, sides: 6, modifier: 3 })
  assert.deepEqual(parseRoll('/roll 3d10 - 2'), { count: 3, sides: 10, modifier: -2 })
  assert.deepEqual(parseRoll('  /ROLL 4D4  '), { count: 4, sides: 4, modifier: 0 })
})

test('invalid or unrelated messages are not roll commands', () => {
  assert.equal(parseRoll('hello'), null)
  assert.equal(parseRoll('/roll'), null)
  assert.equal(parseRoll('/roll 0d6'), null)
  assert.equal(parseRoll('/roll 21d6'), null)
  assert.equal(parseRoll('/roll 1d1'), null)
  assert.equal(parseRoll('/roll 1d1001'), null)
  assert.equal(parseRoll('please /roll 1d6 now'), null)
  assert.equal(isRollCommand('/roll 1d6'), true)
  assert.equal(isRollCommand('roll 1d6'), false)
  assert.equal(isRollCommand(''), false)
  assert.equal(isRollCommand(undefined), false)
})

test('a roll stays within the dice range and honours the modifier', () => {
  const result = rollDice('/roll 2d6+3', 42)
  assert.equal(result.rolls.length, 2)
  for (const value of result.rolls) assert.ok(value >= 1 && value <= 6)
  assert.equal(result.total, result.rolls[0] + result.rolls[1] + 3)
  assert.match(result.text, /^\[Dice roll 2d6\+3: \d+ \(\d+, \d+\)\]$/)
})

test('the same seed always yields the same roll', () => {
  const first = rollDice('/roll 3d20', 7)
  const second = rollDice('/roll 3d20', 7)
  assert.deepEqual(second, first)
  assert.notDeepEqual(rollDice('/roll 3d20', 8).rolls, first.rolls)
})

test('a negative modifier can bring the total down but rolls stay positive', () => {
  const result = rollDice('/roll 1d2-5', 99)
  assert.ok(result.rolls[0] >= 1)
  assert.equal(result.total, result.rolls[0] - 5)
})

test('rolling something that is not a command returns null', () => {
  assert.equal(rollDice('just talking'), null)
  assert.equal(rollDice(''), null)
})
