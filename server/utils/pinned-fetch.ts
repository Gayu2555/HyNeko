// Fetch upstream dengan pin DNS sejati (anti-rebinding TOCTOU).
//
// Mekanisme: Agent undici dengan `connect.lookup` kustom yang SELALU
// mengembalikan IP hasil resolusi yang sudah divalidasi di
// assertSafeUpstreamUrlPinned — resolver sistem tidak pernah dipanggil
// dua kali untuk hostname yang sama dalam satu request. URL asli
// dipertahankan apa adanya, jadi header Host dan verifikasi sertifikat
// TLS tetap terhadap hostname asli (bukan IP).
//
// SEMANTIK DISPATCHER (perbaikan): Agent TIDAK ditutup per-request.
// Dulu `finally { await dispatcher.close() }` berjalan begitu fetch
// resolve (headers diterima) — sebelum pemanggil membaca body stream.
// Undici close() ternyata graceful untuk koneksi aktif, tetapi itu
// perilaku yang rapuh dan tidak boleh diandalkan. Kini Agent dipakai
// BERSAMA per (IP, family) dengan keep-alive pendek; tidak ada close
// per-request sama sekali. Cache dibatasi ukuran agar tidak tumbuh
// tanpa batas (LRU sederhana, maks 32 entri).
//
// REDIRECT: kebijakan eksplisit `redirect: 'error'` — upstream tidak
// boleh mengarahkan server ke host lain. Lookup terpin hanya memvalidasi
// hostname pertama; mengikuti redirect lintas-host akan keluar dari
// jaminan pin. Provider LLM tidak membutuhkan redirect.
import { Agent } from 'undici'
// @ts-ignore - implementasi kanonik di st-core
import { assertSafeUpstreamUrlPinned } from '~~/packages/st-core/src/ssrf.js'
import { httpError } from './security'

export interface PinnedFetchResult {
  response: Response
}

// Cache Agent bersama per kunci pin. LRU sederhana (maks 32).
const MAX_CACHED_AGENTS = 32
const agentCache = new Map<string, Agent>()

function getSharedAgent(pinnedIp: string, family: number): Agent {
  const key = `${pinnedIp}|${family}`
  const existing = agentCache.get(key)
  if (existing) {
    // Pindahkan ke posisi terbaru (LRU touch).
    agentCache.delete(key)
    agentCache.set(key, existing)
    return existing
  }
  const agent = new Agent({
    keepAliveTimeout: 4000,
    keepAliveMaxTimeout: 60000,
    connect: {
      lookup: (_hostname: string, options: any, callback: any) => {
        if (options?.all) {
          callback(null, [{ address: pinnedIp, family }])
        } else {
          callback(null, pinnedIp, family)
        }
      },
    },
  })
  agentCache.set(key, agent)
  while (agentCache.size > MAX_CACHED_AGENTS) {
    const oldestKey = agentCache.keys().next().value
    if (oldestKey === undefined) break
    const oldest = agentCache.get(oldestKey)
    agentCache.delete(oldestKey)
    // Tutup LRU yang terbuang TANPA menunggu (fire-and-forget, graceful).
    void (oldest as any)?.close?.().catch(() => {})
  }
  return agent
}

/**
 * Validasi + pin URL upstream, lalu fetch dengannya.
 * @param rawUrl custom_url mentah dari pengguna
 * @param init fetch init (method/headers/body/signal). Redirect SELALU
 *             ditolak (`redirect: 'error'`) demi jaminan pin.
 * @throws httpError 400 bila URL tidak aman / me-resolve ke alamat privat.
 */
export async function pinnedFetch(rawUrl: unknown, init?: RequestInit): Promise<Response> {
  let pinned: Awaited<ReturnType<typeof assertSafeUpstreamUrlPinned>>
  try {
    pinned = await assertSafeUpstreamUrlPinned(rawUrl)
  } catch (error: any) {
    throw httpError(String(error?.message || 'custom_url tidak valid'), 400)
  }

  const originalUrl = new URL(String(rawUrl || '').trim().match(/^https?:\/\//i) ? String(rawUrl) : `http://${String(rawUrl || '').trim()}`)
  const pinnedIp = pinned.pinnedIp
  const family = pinned.family || 4

  if (!pinnedIp) {
    // URL kosong → perilaku lama (fetch ke URL kosong akan gagal dengan jelas).
    return fetch(pinned.url, { ...init, redirect: 'error' } as RequestInit)
  }

  const dispatcher = getSharedAgent(pinnedIp, family)
  return fetch(originalUrl.toString(), {
    ...init,
    redirect: 'error',
    // @ts-ignore - opsi dispatcher undici tidak ada di tipe lib DOM
    dispatcher,
  } as RequestInit)
}
