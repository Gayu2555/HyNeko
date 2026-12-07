import test from 'node:test'
import assert from 'node:assert/strict'
import { optionToUserMessage, splitResponseOptions } from '../packages/st-core/src/response-options.js'

const BODY = 'The kettle clicks off.\nJasmine: "Tea?"'

test('trailing suggestion lines are split from the reply body', () => {
  const text = `${BODY}\n> Sure, tea sounds good.\n> Ask about the letter.\n> Leave the kitchen.`
  const result = splitResponseOptions(text)
  assert.equal(result.body, BODY)
  assert.deepEqual(result.options, ['Sure, tea sounds good.', 'Ask about the letter.', 'Leave the kitchen.'])
})

test('a reply without suggestions is returned unchanged', () => {
  assert.deepEqual(splitResponseOptions(BODY), { body: BODY, options: [] })
  assert.deepEqual(splitResponseOptions(''), { body: '', options: [] })
  assert.deepEqual(splitResponseOptions(null), { body: '', options: [] })
})

test('only trailing suggestions count, not quotes in the middle of prose', () => {
  const text = '> an early quote\nSome narration follows.\n> Stay quiet.'
  const result = splitResponseOptions(text)
  assert.equal(result.body, '> an early quote\nSome narration follows.')
  assert.deepEqual(result.options, ['Stay quiet.'])
})

test('nested blockquotes are not treated as suggestions', () => {
  const text = 'Narration.\n>> not a suggestion\n> A real suggestion.'
  const result = splitResponseOptions(text)
  assert.equal(result.body, 'Narration.\n>> not a suggestion')
  assert.deepEqual(result.options, ['A real suggestion.'])
})

test('blank lines between suggestions are tolerated and empty options dropped', () => {
  const text = 'Narration.\n\n> First.\n\n>   \n\n> Second.'
  const result = splitResponseOptions(text)
  assert.equal(result.body, 'Narration.')
  assert.deepEqual(result.options, ['First.', 'Second.'])
})

test('a reply made only of suggestions keeps an empty body', () => {
  const result = splitResponseOptions('> Only option.')
  assert.equal(result.body, '')
  assert.deepEqual(result.options, ['Only option.'])
})

test('surrounding quotes are stripped when turning an option into a user message', () => {
  assert.equal(optionToUserMessage('"Ask about the letter."'), 'Ask about the letter.')
  assert.equal(optionToUserMessage('“Stay quiet.”'), 'Stay quiet.')
  assert.equal(optionToUserMessage('  Leave the kitchen.  '), 'Leave the kitchen.')
  assert.equal(optionToUserMessage(''), '')
  assert.equal(optionToUserMessage(undefined), '')
})
