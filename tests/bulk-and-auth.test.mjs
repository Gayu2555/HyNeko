import test from 'node:test'
import assert from 'node:assert/strict'

// Test untuk logika murni di balik fitur sesi ini:
// - SQL listData memuat data+liked dalam satu query (tidak bisa diuji
//   tanpa Postgres, jadi kita verifikasi bentuk query-nya dari sumber).
// - isAuthRequired() di server: pure env check.

import fs from 'node:fs'

test('store.listData selects data, updated_at and liked in one query', () => {
  const src = fs.readFileSync(new URL('../packages/st-core/src/store.js', import.meta.url), 'utf8')
  assert.match(src, /export async function listData/)
  assert.match(src, /LEFT JOIN documents l/)
  assert.match(src, /COALESCE\(l\.data->>'liked'/)
  assert.match(src, /ORDER BY d\.updated_at DESC/)
})

test('server marks authRequired via env flag or static token', () => {
  const src = fs.readFileSync(new URL('../server/api/[...path].ts', import.meta.url), 'utf8')
  assert.match(src, /isAuthRequired/)
  assert.match(src, /YUME_REQUIRE_AUTH/)
  assert.match(src, /login diperlukan/)
  const authSrc = fs.readFileSync(new URL('../server/api/handlers/auth.ts', import.meta.url), 'utf8')
  assert.match(authSrc, /authRequired/)
})

test('client no longer hardcodes user default in doc calls', () => {
  const src = fs.readFileSync(new URL('../composables/api/docs.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(src, /user:\s*'default'/)
  assert.match(src, /\/api\/doc\/list-data/)
})

test('route guard exists and pages opt in via meta auth', () => {
  const mw = fs.readFileSync(new URL('../middleware/auth.ts', import.meta.url), 'utf8')
  assert.match(mw, /defineNuxtRouteMiddleware/)
  const chat = fs.readFileSync(new URL('../pages/chat/[id].vue', import.meta.url), 'utf8')
  assert.match(chat, /auth: true/)
})
