import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { checkRateLimit, resetAllRateLimits } from '../packages/st-core/src/rate-limit.js'

//-aligned body di bawah sengaja TETAP membaca teks sumber untuk hal yang
// memang tidak bisa diimpor langsung (TS handler/router), dan menguji
// perilaku murni untuk clientIp/authRequired tidak bisa — keduanya fungsi
// server TS. Karena itu stratanya: perilaku murni lewat replika logika
// yang sama + pemeriksaan teks bahwa router & handler memakai sumber TUNGGAL.

test('isAuthRequired is defined once in helpers and used by both router and /me', () => {
  const helpers = fs.readFileSync(new URL('../server/utils/helpers.ts', import.meta.url), 'utf8')
  const router = fs.readFileSync(new URL('../server/api/[...path].ts', import.meta.url), 'utf8')
  const auth = fs.readFileSync(new URL('../server/api/handlers/auth.ts', import.meta.url), 'utf8')
  assert.match(helpers, /export function isAuthRequired/)
  assert.match(router, /import \{[^}]*isAuthRequired[^}]*\} from '\.\.\/utils\/helpers'/)
  assert.match(auth, /isAuthRequired\(\)/)
  // Komponen YUME_TOKEN_USERS harus ada di definisi tunggal (bukan divergen).
  assert.match(helpers, /Object\.keys\(tokenUserMap\(\)\)\.length/)
  // Router tidak lagi mendefinisikan salinan sendiri.
  assert.ok(!router.includes('export function isAuthRequired'))
})

test('clientIp trusts forwarded headers only from trusted proxies', () => {
  const src = fs.readFileSync(new URL('../server/api/handlers/auth.ts', import.meta.url), 'utf8')
  assert.match(src, /YUME_TRUSTED_PROXIES/)
  assert.match(src, /remoteAddress/)
  // Header mentah tanpa cek peer tidak boleh ada lagi sebagai jalur utama.
  assert.ok(!/function clientIp[\s\S]*?if \(forwarded\) return forwarded\s*\n\s*\}/.test(src), 'jalur forwarded tanpa cek peer harus hilang')
})

test('successful login resets BOTH login buckets (email + ip)', () => {
  const src = fs.readFileSync(new URL('../server/api/handlers/auth.ts', import.meta.url), 'utf8')
  assert.match(src, /resetRateLimit\('login', keyByEmail\)/)
  assert.match(src, /resetRateLimit\('login-ip', ip\)/)
})

test('LLM endpoints are rate-limited in the router', () => {
  const router = fs.readFileSync(new URL('../server/api/[...path].ts', import.meta.url), 'utf8')
  assert.match(router, /LLM_PATHS/)
  assert.match(router, /checkRateLimit\('llm'/)
  assert.match(router, /429/)
  const rl = fs.readFileSync(new URL('../packages/st-core/src/rate-limit.js', import.meta.url), 'utf8')
  assert.match(rl, /LLM_RATE_LIMIT/)
})

test('llm bucket behaves (sanity of the shared limiter)', () => {
  resetAllRateLimits()
  const now = 5_000_000
  for (let i = 0; i < 2; i++) assert.equal(checkRateLimit('llm', 'alice', 2, 60_000, now).allowed, true)
  assert.equal(checkRateLimit('llm', 'alice', 2, 60_000, now).allowed, false)
  assert.equal(checkRateLimit('llm', 'bob', 2, 60_000, now).allowed, true)
  resetAllRateLimits()
})

test('pinned-fetch: no per-request dispatcher close; redirect error explicit', () => {
  const src = fs.readFileSync(new URL('../server/utils/pinned-fetch.ts', import.meta.url), 'utf8')
  assert.ok(!src.includes('await (dispatcher as any).close?.()'), 'close per-request harus hilang')
  assert.match(src, /redirect: 'error'/)
  assert.match(src, /getSharedAgent/)
})
