import test from 'node:test'
import assert from 'node:assert/strict'
import { assertSafeUpstreamUrlPinned } from '../packages/st-core/src/ssrf.js'

// Test pin DNS dengan resolver injeksi (tanpa jaringan sungguhan):
// - domain yang me-resolve CAMPUR (publik + privat) harus DITOLAK
// - domain publik murni lolos dan URL ter-pin menunjuk IP hasil resolusi
// - host privat yang ter-allowlist lolos
// - IP literal tidak pernah memanggil resolver

test('mixed public+private resolution is rejected (rebinding defense)', async () => {
  const lookup = async () => [
    { address: '93.184.216.34', family: 4 },
    { address: '10.0.0.7', family: 4 },
  ]
  await assert.rejects(
    () => assertSafeUpstreamUrlPinned('https://mixed.example/v1', { lookup }),
    /privat/i,
  )
})

test('pure public resolution pins to the resolved IP', async () => {
  const lookup = async () => [{ address: '93.184.216.34', family: 4 }]
  const pinned = await assertSafeUpstreamUrlPinned('https://api.example.com/v1', { lookup })
  assert.match(pinned.url, /^https:\/\/93\.184\.216\.34\/v1\/?$/)
  assert.equal(pinned.hostHeader, 'api.example.com')
  assert.equal(pinned.serverName, 'api.example.com')
  assert.equal(pinned.pinnedIp, '93.184.216.34')
  assert.equal(pinned.isHttps, true)
})

test('private resolution rejected unless allowlisted', async () => {
  const lookup = async () => [{ address: '192.168.1.50', family: 4 }]
  await assert.rejects(
    () => assertSafeUpstreamUrlPinned('http://router.local:1234/v1', { lookup }),
    /privat/i,
  )
  const prev = process.env.YUME_ALLOW_PRIVATE_UPSTREAM
  process.env.YUME_ALLOW_PRIVATE_UPSTREAM = 'router.local'
  try {
    const pinned = await assertSafeUpstreamUrlPinned('http://router.local:1234/v1', { lookup })
    assert.equal(pinned.pinnedIp, '192.168.1.50')
    assert.match(pinned.url, /^http:\/\/192\.168\.1\.50:1234\/v1\/?$/)
    assert.equal(pinned.hostHeader, 'router.local:1234')
  } finally {
    if (prev === undefined) delete process.env.YUME_ALLOW_PRIVATE_UPSTREAM
    else process.env.YUME_ALLOW_PRIVATE_UPSTREAM = prev
  }
})

test('IP literal never calls the resolver', async () => {
  let calls = 0
  const lookup = async () => { calls++; return [{ address: '1.2.3.4', family: 4 }] }
  const pinned = await assertSafeUpstreamUrlPinned('https://93.184.216.34/v1', { lookup })
  assert.equal(calls, 0)
  assert.equal(pinned.pinnedIp, '93.184.216.34')
  assert.match(pinned.url, /^https:\/\/93\.184\.216\.34\/v1\/?$/)
})

test('unresolvable host is rejected with a clear error', async () => {
  const lookup = async () => { throw new Error('ENOTFOUND') }
  await assert.rejects(
    () => assertSafeUpstreamUrlPinned('https://nope.example.invalid/v1', { lookup }),
    /tidak dapat di-resolve/i,
  )
})

test('empty custom_url passes through as empty', async () => {
  const pinned = await assertSafeUpstreamUrlPinned('', { lookup: async () => [] })
  assert.equal(pinned.url, '')
})
