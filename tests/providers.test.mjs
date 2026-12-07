import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildUpstreamRequest,
  createStreamNormalizer,
  isSamplingFieldError,
} from '../packages/st-core/src/providers.js'

const converted = { messages: [{ role: 'user', content: 'hello' }] }

test('OpenAI-compatible sampling maps penalties and stop', () => {
  const spec = buildUpstreamRequest({
    provider: 'openai',
    baseUrl: 'https://api.example.com/v1',
    apiKey: 'k',
    model: 'm',
    topP: 0.9,
    frequencyPenalty: 0.2,
    presencePenalty: 0.1,
    stop: 'STOP\nEND',
    penaltyMode: 'openai',
    converted,
  })
  assert.equal(spec.body.top_p, 0.9)
  assert.equal(spec.body.frequency_penalty, 0.2)
  assert.equal(spec.body.presence_penalty, 0.1)
  assert.deepEqual(spec.body.stop, ['STOP', 'END'])
})

test('player-turn stop sequences keep the leading newline and cap at four', () => {
  const spec = buildUpstreamRequest({
    provider: 'openai',
    baseUrl: 'https://api.example.com/v1',
    model: 'm',
    stop: ['\nJane:', '\nDian:', 'END1', 'END2', 'END3'],
    penaltyMode: 'openai',
    converted,
  })
  assert.deepEqual(spec.body.stop, ['\nJane:', '\nDian:', 'END1', 'END2'])
})

test('llama.cpp and vLLM use repeat penalty fields', () => {
  const llama = buildUpstreamRequest({
    provider: 'openai-compatible', baseUrl: 'http://localhost:8080/v1', model: 'm',
    repeatPenalty: 1.1, penaltyMode: 'llama', converted,
  })
  assert.equal(llama.body.repeat_penalty, 1.1)
  const vllm = buildUpstreamRequest({
    provider: 'openai-compatible', baseUrl: 'http://localhost:8000/v1', model: 'm',
    repeatPenalty: 1.05, penaltyMode: 'vllm', converted,
  })
  assert.equal(vllm.body.repetition_penalty, 1.05)
})

test('Claude maps top_p and stop_sequences', () => {
  const spec = buildUpstreamRequest({
    provider: 'claude', baseUrl: 'https://api.anthropic.com/v1', model: 'claude', topP: 0.8,
    stop: 'END', converted: { system: 'sys', messages: converted.messages },
  })
  assert.equal(spec.body.top_p, 0.8)
  assert.deepEqual(spec.body.stop_sequences, ['END'])
})

test('sampling false removes sampling fields for fallback retry', () => {
  const spec = buildUpstreamRequest({
    provider: 'openai', baseUrl: 'https://api.example.com/v1', model: 'm',
    topP: 0.9, frequencyPenalty: 1, presencePenalty: 1, stop: 'END',
    penaltyMode: 'openai', sampling: false, converted,
  })
  assert.equal(spec.body.top_p, undefined)
  assert.equal(spec.body.frequency_penalty, undefined)
  assert.equal(spec.body.presence_penalty, undefined)
  assert.equal(spec.body.stop, undefined)
})

test('detects upstream errors about unknown sampling fields', () => {
  assert.equal(isSamplingFieldError('unknown field: frequency_penalty'), true)
  assert.equal(isSamplingFieldError('unsupported parameter top_p'), true)
  assert.equal(isSamplingFieldError('invalid api key'), false)
})

test('native stream normalizer reports finish reason', () => {
  const claude = createStreamNormalizer('claude')
  claude.push('data: {"type":"message_delta","delta":{"stop_reason":"max_tokens"}}\n')
  assert.equal(claude.finishReason, 'length')

  const gemini = createStreamNormalizer('gemini')
  gemini.push('data: {"candidates":[{"content":{"parts":[{"text":"hi"}]},"finishReason":"STOP"}]}\n')
  assert.equal(gemini.finishReason, 'stop')
})
