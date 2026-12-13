import test from 'node:test'
import assert from 'node:assert/strict'
import { isPrivateHost, assertSafeUpstreamUrl, timingSafeStringEqual } from '../packages/st-core/src/ssrf.js'
import { checkRateLimit, resetAllRateLimits, resetRateLimit } from '../packages/st-core/src/rate-limit.js'

test('timingSafeStringEqual matches only identical strings', () => {
  assert.equal(timingSafeStringEqual('secret', 'secret'), true)
  assert.equal(timingSafeStringEqual('secret', 'secreT'), false)
  assert.equal(timingSafeStringEqual('', ''), true)
  assert.equal(timingSafeStringEqual('a', 'aa'), false)
})

test('isPrivateHost flags loopback, private, link-local and metadata hosts', () => {
  assert.equal(isPrivateHost('127.0.0.1'), true)
  assert.equal(isPrivateHost('localhost'), true)
  assert.equal(isPrivateHost('10.0.0.5'), true)
  assert.equal(isPrivateHost('192.168.1.20'), true)
  assert.equal(isPrivateHost('172.16.0.1'), true)
  assert.equal(isPrivateHost('172.31.255.255'), true)
  assert.equal(isPrivateHost('169.254.169.254'), true)
  assert.equal(isPrivateHost('100.64.0.1'), true)
  assert.equal(isPrivateHost('metadata.google.internal'), true)
  assert.equal(isPrivateHost('::1'), true)
  assert.equal(isPrivateHost('fd00::1'), true)
  assert.equal(isPrivateHost('fe80::1'), true)
  assert.equal(isPrivateHost('api.openai.com'), false)
  assert.equal(isPrivateHost('8.8.8.8'), false)
  assert.equal(isPrivateHost('172.32.0.1'), false)
})

test('assertSafeUpstreamUrl rejects private hosts and embedded credentials', () => {
  assert.throws(() => assertSafeUpstreamUrl('http://127.0.0.1:11434/v1'), /privat/i)
  assert.throws(() => assertSafeUpstreamUrl('http://169.254.169.254/latest/meta-data'), /privat/i)
  assert.throws(() => assertSafeUpstreamUrl('http://user:pass@api.example.com/v1'), /kredensial/i)
  assert.equal(assertSafeUpstreamUrl('https://api.openai.com/v1'), 'https://api.openai.com/v1')
  assert.equal(assertSafeUpstreamUrl(''), '')
})

test('assertSafeUpstreamUrl allows private hosts listed in allowlist env', () => {
  const prev = process.env.YUME_ALLOW_PRIVATE_UPSTREAM
  process.env.YUME_ALLOW_PRIVATE_UPSTREAM = '127.0.0.1, localhost'
  try {
    assert.equal(assertSafeUpstreamUrl('http://127.0.0.1:1234/v1'), 'http://127.0.0.1:1234/v1')
    assert.equal(assertSafeUpstreamUrl('http://localhost:1234/v1'), 'http://localhost:1234/v1')
    // Host privat lain tetap diblokir.
    assert.throws(() => assertSafeUpstreamUrl('http://192.168.1.5:1234/v1'), /privat/i)
  } finally {
    if (prev === undefined) delete process.env.YUME_ALLOW_PRIVATE_UPSTREAM
    else process.env.YUME_ALLOW_PRIVATE_UPSTREAM = prev
  }
})

test('rate limit allows up to the limit then blocks with retry-after', () => {
  resetAllRateLimits()
  const now = 1_000_000
  for (let i = 0; i < 3; i++) {
    const r = checkRateLimit('login', 'ip|a@b.c', 3, 60_000, now)
    assert.equal(r.allowed, true)
  }
  const blocked = checkRateLimit('login', 'ip|a@b.c', 3, 60_000, now)
  assert.equal(blocked.allowed, false)
  assert.ok(blocked.retryAfterSeconds >= 1)

  // Jendela baru setelah reset waktu.
  const later = checkRateLimit('login', 'ip|a@b.c', 3, 60_000, now + 61_000)
  assert.equal(later.allowed, true)

  // Reset manual membebaskan kunci.
  resetRateLimit('login', 'ip|a@b.c')
  assert.equal(checkRateLimit('login', 'ip|a@b.c', 3, 60_000, now).allowed, true)
  resetAllRateLimits()
})

test('rate limit buckets are independent per key', () => {
  resetAllRateLimits()
  const now = 2_000_000
  for (let i = 0; i < 2; i++) checkRateLimit('login', 'ip|one@x.y', 2, 60_000, now)
  assert.equal(checkRateLimit('login', 'ip|one@x.y', 2, 60_000, now).allowed, false)
  assert.equal(checkRateLimit('login', 'ip|two@x.y', 2, 60_000, now).allowed, true)
  resetAllRateLimits()
})
