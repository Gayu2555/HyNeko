// Helper untuk test yang BENAR-BENAR butuh Postgres/Redis hidup.
// Dipakai hanya oleh suite terpisah (test:db). Unit test murni tidak
// mengimpor file ini — mereka tidak boleh menyentuh jaringan sama sekali.
//
// Kontrak:
// - Bila env database tidak terisi (PGHOST/DATABASE_URL kosong) ATAU
//   koneksi gagal dalam timeout tegas, suite di-SKIP dengan alasan jelas
//   (bukan gagal, bukan menggantung).
// - Bila YUME_TEST_REQUIRE_DB=1, kegagalan koneksi menjadi GAGAL keras
//   (untuk CI/nightly yang memang menyalakan DB).

import net from 'node:net'

export const REQUIRE_DB = process.env.YUME_TEST_REQUIRE_DB === '1'

/** True bila env DB terisi (host atau URL). */
export function dbEnvConfigured() {
  return Boolean(process.env.DATABASE_URL || process.env.PGHOST)
}

/** Probe TCP cepat dengan timeout tegas (default 2 detik). */
export function probeTcp(host, port, timeoutMs = 2000) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port: Number(port) || 5432 })
    const done = (value) => { socket.destroy(); resolve(value) }
    socket.setTimeout(timeoutMs, () => done(false))
    socket.once('connect', () => done(true))
    socket.once('error', () => done(false))
  })
}

/**
 * @param {import('node:test').TestContext} t
 * @returns {Promise<boolean>} true bila DB terjangkau dan suite boleh jalan.
 */
export async function ensureDb(t) {
  if (!dbEnvConfigured()) {
    if (REQUIRE_DB) throw new Error('YUME_TEST_REQUIRE_DB=1 tetapi PGHOST/DATABASE_URL kosong')
    t.skip('DB tidak dikonfigurasi (PGHOST/DATABASE_URL kosong) — jalankan `npm run test:db` dengan DB hidup, atau abaikan')
    return false
  }
  const host = process.env.PGHOST || '127.0.0.1'
  const port = Number(process.env.PGPORT || 5432)
  const reachable = await probeTcp(host, port, 2000)
  if (!reachable) {
    if (REQUIRE_DB) throw new Error(`Postgres tidak terjangkau di ${host}:${port} (2s timeout)`)
    t.skip(`Postgres tidak terjangkau di ${host}:${port} — suite DB dilewati`)
    return false
  }
  return true
}
