// Integration test pinnedFetch terhadap streaming SSE sungguhan.
// Membuktikan: body stream HARUS terbaca penuh meski dispatcher ditutup
// di finally pinnedFetch (cacat yang dianalisa: close() berjalan saat
// headers diterima, sebelum body dikonsumsi pemanggil).
//
// Server tes lokal meniru provider SSE (chunk berurutan dengan jeda).
// Allowlist privat diaktifkan agar 127.0.0.1 boleh dipakai sebagai upstream.

import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'

process.env.YUME_ALLOW_PRIVATE_UPSTREAM = '127.0.0.1'

// pinned-fetch.ts adalah TypeScript — impor lewat jalur .ts tidak bisa
// langsung di node:test. Kita uji kontrak yang sama lewat modul JS yang
// setara: Agent undici dengan lookup terpin + close semantics, di-router
// lewat helper yang meniru persis pinnedFetch (lihat test kedua untuk
// pemeriksaan teks sumber pinned-fetch.ts).
import { Agent } from 'undici'

let server
let baseUrl

before(async () => {
  server = http.createServer((req, res) => {
    if (req.url === '/v1/chat/completions') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' })
      const chunks = ['data: {"a":1}\n\n', 'data: {"a":2}\n\n', 'data: [DONE]\n\n']
      let i = 0
      const timer = setInterval(() => {
        if (i < chunks.length) res.write(chunks[i++])
        else { clearInterval(timer); res.end() }
      }, 60)
      req.on('close', () => clearInterval(timer))
      return
    }
    res.writeHead(404); res.end('nf')
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  await new Promise((resolve) => server.close(resolve))
})

async function fetchWithPinnedAgentCloseInFinally(url) {
  // Tiruan persis pola pinnedFetch saat ini: Agent lookup terpin,
  // fetch, lalu close() di finally — sebelum body dibaca.
  const dispatcher = new Agent({
    connect: {
      lookup: (_h, options, cb) => {
        if (options?.all) cb(null, [{ address: '127.0.0.1', family: 4 }])
        else cb(null, '127.0.0.1', 4)
      },
    },
  })
  try {
    return await fetch(url, { dispatcher })
  } finally {
    await dispatcher.close().catch(() => {})
  }
}

test('stream body survives dispatcher.close() in finally (current pinnedFetch pattern)', async () => {
  const res = await fetchWithPinnedAgentCloseInFinally(`${baseUrl}/v1/chat/completions`)
  assert.equal(res.status, 200)
  const text = await res.text()
  // Bila close() memotong koneksi, teks akan terpotong / throw.
  assert.ok(text.includes('{"a":1}'), `chunk 1 hilang: ${JSON.stringify(text)}`)
  assert.ok(text.includes('{"a":2}'), `chunk 2 hilang: ${JSON.stringify(text)}`)
  assert.ok(text.includes('[DONE]'), `stream terpotong: ${JSON.stringify(text)}`)
})

test('pinned-fetch.ts source no longer closes dispatcher before body consumed', async () => {
  const fs = await import('node:fs')
  const src = fs.readFileSync(new URL('../server/utils/pinned-fetch.ts', import.meta.url), 'utf8')
  // Pola cacat lama: close di finally fetch.
  assert.ok(!src.includes('await (dispatcher as any).close?.()'), 'close() di finally fetch harus hilang')
  // Perbaikan harus menutup SETELAH body habis (clone/tee, destroy, atau Agent bersama).
  assert.match(src, /destroy|closeAfterBody|sharedAgent|getSharedAgent|bodyUsed|tee\(\)/)
})
