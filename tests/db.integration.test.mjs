// Integration test DB sungguhan (Postgres hidup) — jalan HANYA lewat
// `npm run test:db`. Di `npm test` biasa file ini di-SKIP dengan alasan
// jelas bila DB tidak terkonfigurasi/tidak terjangkau (probe 2 detik),
// tidak pernah menggantung menunggu jaringan.
//
// Filosofi: unit test murni (tests/*.test.mjs lain) TIDAK menyentuh DB
// sama sekali — mereka mengimpor fungsi murni dari st-core. Suite ini
// satu-satunya yang membuka koneksi, dan itu pun hanya bila DB hidup.

import test, { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'

const { ensureDb } = await import('./helpers/db-skip.mjs')

describe('store roundtrip (Postgres)', () => {
  let store
  let db
  let available = false
  const USER = `test-${Date.now().toString(36)}`

  before(async (t) => {
    // t.skip di dalam before membatalkan hook berikutnya; tangkap agar
    // suite tercatat skipped (bukan cancelled) dan tidak melempar.
    try {
      available = await ensureDb(t)
    } catch {
      available = false
    }
    if (!available) return
    db = await import('../packages/st-core/src/db.js')
    const ready = await db.initDb()
    assert.equal(ready, true, 'initDb harus berhasil bila Postgres hidup')
    store = await import('../packages/st-core/src/store.js')
  })

  after(async () => {
    if (db) await db.closeDb().catch(() => {})
  })

  it('save/load/list/delete dokumen per user', async (t) => {
    if (!available) { t.skip('DB tidak tersedia'); return }
    const id = `doc-${Date.now()}`
    await store.saveDoc(USER, 'plot', id, { title: 'Test Plot', likes: 0 })
    const loaded = await store.getDoc(USER, 'plot', id)
    assert.equal(loaded.title, 'Test Plot')

    const rows = await store.listData(USER, 'plot')
    assert.ok(rows.some((r) => r.id === id && r.liked === false))

    await store.deleteDoc(USER, 'plot', id)
    assert.equal(await store.getDoc(USER, 'plot', id), null)
  })

  it('toggleLike menyimpan dokumen like terpisah', async (t) => {
    if (!available) { t.skip('DB tidak tersedia'); return }
    const id = `plot-like-${Date.now()}`
    await store.saveDoc(USER, 'plot', id, { title: 'Liked Plot', likes: 2 })
    const first = await store.toggleLike(USER, id)
    assert.equal(first.liked, true)
    const rows = await store.listData(USER, 'plot')
    assert.equal(rows.find((r) => r.id === id)?.liked, true)
    await store.deleteDoc(USER, 'plot', id)
  })
})
