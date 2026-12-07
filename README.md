# Yume SillyTavern (rewrite)

Rewrite antarmuka SillyTavern dengan **Nuxt 3 SPA + Tailwind v3 + Tauri v2**.
UI dan API berjalan di **satu proses / satu port** lewat Nuxt Nitro. Tidak ada sidecar terpisah.

## ⚠️ Lisensi
Kode turunan dari SillyTavern **wajib AGPL-3.0** (copyleft, harus open-source).
Jangan dipakai untuk produk closed-source.

## Struktur
```
yume-sillytavern/
├─ pages/                # Halaman Nuxt (Home, plots, story, chat, sourcebooks, feed, me)
├─ composables/          # useApi, useLibrary, usePlotStory, useDraft, ...
├─ components/           # UI (StoryCard, ChatDrawer, AppSheet, AppToast, ...)
├─ server/               # Nitro API (satu port dengan UI)
│  ├─ api/[...path].ts   # /api/doc/*, /api/object/*, /api/prompt/generate
│  ├─ routes/version.ts  # GET /version
│  └─ plugins/init.ts    # init Postgres/Redis/MinIO saat startup
├─ packages/st-core/src/ # Engine prompt + store (dipakai Nitro)
├─ src-tauri/            # Shell desktop Tauri (Rust)
└─ scripts/sync-core.mjs # Salin backend asli ke st-core/vendor
```

## Alur
```
Browser / Tauri
      │  satu origin (http://127.0.0.1:3000)
      ▼
Nuxt Nitro ── /api/doc, /api/object, /api/prompt/generate
      ├── PostgreSQL / Redis (dokumen & cache)
      ├── MinIO / S3 (avatar & banner)
      └── LLM upstream (OpenAI-compatible / Claude / Gemini / Cohere)
```

## Setup
1. `npm install`
2. `npm run sync:core` (opsional; salin backend asli ke `packages/st-core/vendor`; **tidak** menimpa `src`)
3. `npm run dev` → UI + API di `http://127.0.0.1:3000`
4. `npm run tauri dev` → shell desktop memakai server dev yang sama

Produksi satu port:
```
npm run build
node --env-file=.env .output/server/index.mjs
```

## Story = Plot
Tidak ada entitas terpisah. Satu dokumen **`plot`** dipakai untuk editor dan tampilan publik:
- `/plots` → daftar plot milikmu
- `/plots/new` → buat/edit plot (termasuk cover, kategori, sourcebook, episode)
- `/story/:id` → tampilan publik dari plot yang sama
- `/story/new` → dialihkan ke `/plots/new`

## Roadmap
- [x] `st-core`: prompt builder murni (`buildChatPrompt`) sebagai sumber tunggal
- [x] API client Vue + persistensi Postgres/Redis/MinIO
- [x] UI dan API satu port (Nitro)
- [x] Story dan plot disatukan
- [ ] Tauri produksi menjalankan Nitro sebagai sidecar
- [ ] Migrasi data dari SillyTavern lama

## Catatan
- `packages/st-core/src/server-sidecar.js` hanya **legacy**; tidak dipakai oleh `npm run dev`.
- Tailwind v3 via `@nuxtjs/tailwindcss` (lihat `nuxt.config.ts` + `tailwind.config.ts`).
