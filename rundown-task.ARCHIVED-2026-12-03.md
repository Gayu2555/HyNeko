# Rundown Task — Yume Chat / Auto Create Plot

> **[DIARSIPKAN 10 Des 2026]** Dokumen ini adalah catatan historis per 3–4 Des 2026
> dan **tidak lagi menjadi sumber pekerjaan yang hidup**. Sebagian besar isinya
> sudah selesai atau digantikan. Daftar pekerjaan KANONIK saat ini ada di
> [`To-Do.md`](./To-Do.md); pengetahuan arsitektur terkini ada di
> [`knowledge.md`](./knowledge.md). Jangan eksekusi item dari file ini —
> periksa To-Do.md dulu.

## 0. Prinsip kerja

- Jangan menimpa konten yang sudah disetujui user tanpa konfirmasi.
- Bedakan bug model (loop/repetisi) dari bug UI (chunk dobel) sebelum memperbaiki.
- Perbaiki akar masalah context/prompt dulu, bukan hanya menaikkan penalti.
- Setiap perubahan prompt harus diuji dengan 10 giliran, bukan satu balasan.
- Jangan menambah tabel DB kecuali data model benar-benar butuh.

---

## 1. P0 — Kualitas chat (blocking)

### 1.1 Repetisi & role confusion

Gejala:
- Paragraf yang sama diulang 3–4 kali.
- AI menulis dialog/aksi user (contoh: mengulang “bu, aku pulang”).
- Narasi, aksi, dan dialog bercampur dalam satu blok.

Penyebab yang perlu dicek:
- Context memuat opening scene berulang di `about`, `episode`, `narrator`, dan `world_state`.
- History lama dikirim verbatim; paragraf puitis lama jadi contoh gaya.
- Prompt tidak tegas soal batas user vs AI.
- Temperature tinggi (0.9) + context berat.
- Kemungkinan bug akumulasi chunk SSE (teks dobel di layar).

Task:
- [x] Tambah aturan prompt: “Never write `{{user}}`'s dialogue, thoughts, or actions. Continue from the last message. Never re-narrate the opening.” → blok `director` (default + migrasi blok lama).
- [x] Tambah aturan anti-repetisi: “Do not repeat sentences/paragraphs from previous replies. Max one facial gesture per paragraph.” → blok `director`.
- [x] De-duplikasi context: opening scene hanya di satu tempat (`episode`/opening history), jangan di `about` + `narrator` + world state sekaligus. → `scenario` tidak lagi memakai `openingLine`; `world.conflict` dipotong 240 char dari `description`, bukan seluruh `about`.
- [x] Cek raw SSE vs pesan tersimpan: parser SSE memakai buffer per baris dan tidak menggandakan chunk. Repetisi pada sampel kemungkinan dari model/context, bukan parser. Tetap perlu cek pesan tersimpan saat reproduksi.
- [x] Turunkan default temperature chat ke 0.75–0.85. → default baru 0.8 (nilai lama di localStorage tidak dipaksa berubah).
- [ ] Pertimbangkan `stop` sequence untuk mencegah model menulis giliran user. → ditunda ke task 1.5 (provider-aware).

Acceptance:
- 10 giliran berturut-turut tidak ada paragraf identik berulang.
- AI tidak pernah menulis dialog/aksi user.
- Opening tidak diulang setelah pesan user pertama.

File:
- `packages/st-core/src/prompt-builder.js`
- `packages/st-core/src/scene-director.js`
- `server/api/[...path].ts` (`handleGenerate`)
- `pages/chat/[id].vue`

### 1.2 Context duplication & history policy

Task:
- [x] Audit semua tempat yang menyuntik cerita: `about`, `episode`, `narrator`, `worldText`, `sceneText`, `npcDossiers`. → duplikasi utama: `scenario` vs `openingLine`, dan `world.conflict` vs seluruh `about`.
- [x] Buang duplikasi; pilih satu sumber kanonik per informasi. → `scenario` hanya `narrator`; `world.conflict` ringkas dari `description`.
- [~] Ganti “semua history verbatim” menjadi: N giliran terakhir + ringkasan “sejauh ini”. → window 24 pesan sudah aktif (`maxContext`); ringkasan LLM belum. Sementara timeline world dipakai sebagai ringkasan event.
- [x] Pastikan `fitHistory` hanya memotong history, bukan persona/base prompt. → persona masuk `baseTokens`, bukan `fitHistory`.
- [ ] Tambah observability: token persona, history, world, NPC, Story Bible di `X-Yume-Context`. → saat ini `baseTokens` masih gabungan; breakdown belum.

Acceptance:
- Prompt tidak memuat scene pembuka lebih dari sekali.
- Token history tidak mendominasi context.
- Usage context bisa dibaca per komponen.

File:
- `packages/st-core/src/context-manager.js`
- `packages/st-core/src/prompt-builder.js`
- `composables/useApi.ts`

### 1.3 Persona user end-to-end

Status saat ini:
- `personaDescription` sudah masuk `PromptOptions`, localStorage `yume_persona`, payload `generateStream`, blok prompt `persona`, dan dihitung di `baseTokens`.
- Profil (`nickname`, `id`, `intro`, `persona`) dimuat saat chat mount → `opts.userName` + `opts.personaDescription`.
- `persona` sudah masuk world engine (`world.player.persona` + skor presence) dan Auto Create Plot (`context.userPersona`).

Task:
- [x] Persona disederhanakan menjadi satu textarea “Persona / Introduction” (bukan 9 field); isi bebas: identitas, sifat, latar, tujuan, cara bicara, pengetahuan.
- [x] Jangan kirim persona >400 token tanpa kompresi; `composePersona` clamp ~1200 karakter.
- [x] Tambah `user persona` ringkas ke `directScene`/`world pulse` agar NPC/faksi punya konteks user.
- [x] Tambah persona ringkas ke `buildArchitectPrompt` (Auto Create Plot) sebagai `context.userPersona`.
- [x] Batas field: satu textarea max 1200 karakter.
- [~] Pastikan blok `persona` ada di konfigurasi blok lama — migrasi kode ada; verifikasi browser belum.
- [x] Tambah aturan: “Use the persona as the user's character sheet; do not invent details beyond it.” (director + story architect).

Acceptance:
- AI tahu siapa user, bagaimana user bersikap, dan apa yang user ketahui.
- Persona tidak memakan context berlebihan.
- NPC/world tidak menganggap user sebagai nama kosong.

File:
- `composables/useApp.ts`
- `composables/useApi.ts`
- `pages/chat/[id].vue`
- `pages/me/edit.vue`
- `packages/st-core/src/prompt-builder.js`
- `packages/st-core/src/scene-director.js`
- `packages/st-core/src/story-architect.js`

### 1.4 Multi-character runtime integration (temuan audit)

Status saat ini:
- Auto Create Plot menyimpan `storyBible` + `castNetwork` di dokumen `plot`.
- Runtime chat **sudah memakai** `castNetwork`/`storyBible`: seed NPC + faksi dari cast, scene plan present/absent/active, knowledge boundary di dossier.
- `pages/chat/[id].vue` masih memakai karakter pertama untuk `charName`; cast lengkap ditangani world engine.
- Alliances/rivalries faksi belum memengaruhi simulasi; baru tampil sebagai data.
- User sebagai salah satu cast member belum punya penanda khusus (persona user terpisah).

Task:
- [x] Seed NPC/world dari `plot.castNetwork.characters` (bukan nama acak).
- [x] Form karakter diringkas: name/role/status + satu description lebar; field lama dimigrasikan ke description.
- [x] Hormati role, motivasi, relasi, faksi, dan knowledge boundaries (dossier + prompt).
- [x] Gunakan `castNetwork.scenes` untuk present/absent/active participant.
- [~] Jangan kirim seluruh cast setiap turn; NPC dossier hanya yang present, tapi `about`/ensemble brief masih bisa memuat semua nama.
- [x] Pastikan karakter user-approved tidak diganti atau diduplikasi (merge by id/nama).
- [x] Tambah fallback jika `castNetwork` kosong (perilaku lama).

Acceptance:
- Cerita dengan 10+ karakter memakai cast yang dibuat user, bukan NPC acak.
- Karakter off-screen tetap punya agenda tanpa selalu muncul.
- Tidak ada karakter yang tahu rahasia yang belum ia peroleh.

File:
- `pages/chat/[id].vue`
- `packages/st-core/src/scene-director.js`
- `server/api/[...path].ts`

### 1.5 Provider-aware penalty & sampling

Status:
- Payload provider sudah mengirim sampling opsional (`top_p`, `frequency_penalty`, `presence_penalty`, `repeat_penalty`/`repetition_penalty`, `stop`) dengan mode per provider.
- Field tersedia di Model Settings dan chat Advanced sampling; nilai dipersist ke localStorage.
- Persona di Edit Profile disederhanakan menjadi satu textarea “Persona / Introduction” (tanpa 9 field terpisah).

Task:
- [x] Tambah field opsional di Model Settings (advanced): `top_p`, `frequency_penalty`, `presence_penalty`, `stop`, `repeat_penalty`, `penalty_mode`.
- [x] Map per provider:
  - OpenAI/OpenRouter/DeepSeek-compatible: `frequency_penalty`, `presence_penalty`, `top_p`, `stop`.
  - llama.cpp: `repeat_penalty`; vLLM: `repetition_penalty` (0.8–2, disarankan 1.05–1.12).
  - Anthropic: `top_p`, `stop_sequences`; tidak ada frequency/presence.
  - Gemini: `generationConfig.topP`, `stopSequences`.
  - Cohere: `p`, penalties, `stop_sequences`.
- [x] Default: chat temp 0.8, top_p 0.95, freq 0.2, presence 0. NSFW panjang dan JSON bisa diatur manual; Auto Create Plot memaksa freq/pres 0 di server.
- [x] Jangan naikkan freq dan presence bersamaan (hint UI; belum enforcement).
- [x] Validasi provider yang menolak field unknown; fallback otomatis: retry sekali tanpa sampling jika error 400 menyebut field sampling.
- [ ] Uji A/B per 10 giliran.

Acceptance:
- Tidak ada 400 karena field penalti tidak didukung.
- Repetisi dalam satu balasan turun tanpa merusak istilah penting.
- JSON Auto Create Plot tidak terpengaruh penalti.

File:
- `packages/st-core/src/providers.js`
- `composables/useApi.ts`
- `server/api/[...path].ts`
- `pages/me/settings.vue`
- `pages/chat/[id].vue`

---

## 2. P1 — UI & prompt quality

### 2.1 Different rendering / pemisahan blok chat

Target (contoh visual user):
- Narasi full-width, italic, muted, tanpa bubble/avatar.
- Dialog karakter: avatar kiri, nama di atas bubble, bubble abu gelap; aksi italic, dialog normal.
- Pesan user: rata kanan, bubble ungu, nama kanan, avatar kanan.
- Spacing antar blok lebar; label kecil/watermark opsional.

Task:
- [~] `segments` dibuat saat render (`utils/chatRender.ts`); `kind` belum disimpan di `ChatMessage`.
- [x] Buat parser: pecah paragraf, deteksi `*...*`/`_..._` sebagai aksi, kutip sebagai dialog, sisanya aksi/narasi.
- [x] Buat komponen `components/MessageBlock.vue` (bukan inline template besar).
- [x] Pindahkan edit/delete/hover actions ke komponen.
- [x] Tampilkan nama + avatar user dari profil; avatar karakter fallback gradient.
- [x] Grouping nama saat speaker berubah agar tidak repetitif.
- [x] Pastikan parser aman saat streaming (computed reaktif).
- [x] Inline markdown dasar: bold, italic, code (tanpa v-html); link/list lanjutan belum.

Acceptance:
- Narasi, dialog, aksi, dan pesan user terlihat berbeda.
- Nama user tampil di kanan.
- Tidak ada teks yang hilang/terduplikasi saat streaming.

File:
- `pages/chat/[id].vue`
- `components/MessageBlock.vue`
- `utils/chatRender.ts`
- `composables/useMockData.ts` (tipe ChatMessage)
- komponen baru `components/ChatMessage.vue`
- util parser baru

### 2.2 Glosarium & anti-repetisi

Task:
- [ ] Tambah blok prompt `glossary` untuk nama, panggilan, istilah anatomi/adegan yang wajib konsisten.
- [ ] Tambah larangan eksplisit mengulang kalimat pembuka balasan sebelumnya.
- [ ] Batasi gestur wajah/deskripsi berulang.
- [ ] Jangan pakai penalti tinggi untuk menutupi masalah istilah.

Acceptance:
- Istilah penting tetap muncul konsisten.
- Tidak ada pengulangan frasa pembuka yang sama tiap balasan.

### 2.3 Gaya bahasa lugas

Status:
- Prompt `story-architect.js` dan legacy `story-wizard.js` sudah meminta bahasa input + gaya dokumen desain, tanpa metafora/“fade to black”.
- Konten Story Bible lama belum otomatis berubah.

Task:
- [ ] Regenerate Story Bible lama atau sediakan tombol “Tulis ulang lugas”.
- [ ] Bersihkan `about`/`episode`/`narrator` dari prose puitis lama.
- [ ] Pastikan bahasa mengikuti input user (Indonesia jika input Indonesia).
- [ ] Uji hasil di stage Description/Core/Beginning/Backstory/Characters/Plot.

### 2.4 Auto Create Plot reliability

Status:
- Prompt per stage, custom, review, bible, draft localStorage, stale flags, loading/error/fallback UI, dan konfirmasi modal sudah ada.
- Belum ada test formal; beberapa perilaku hanya diuji via mock.

Task:
- [ ] Uji end-to-end UI: accept/modify/combine/regenerate/ignore/custom/skip.
- [ ] Pastikan regenerate tidak menimpa data approved.
- [ ] Pastikan stale flag muncul setelah edit stage sebelumnya.
- [ ] Pastikan review tidak auto-mengubah konten.
- [ ] Pastikan fallback Story Bible lokal menghasilkan plot valid.
- [ ] Pastikan `contextCompacted`/`recovered` ditampilkan sebagai notice, bukan error.
- [ ] Uji provider reasoning yang mengembalikan `finish_reason:length` kosong.

---

## 3. P2 — Arsitektur & keamanan

### 3.1 Data integrity

- [ ] `saveDoc` saat ini last-write-wins; pertimbangkan optimistic locking/versi.
- [ ] Draft Auto Create Plot hanya di localStorage; pertimbangkan draft server opsional.
- [ ] `documents` hanya JSONB; tidak ada FK untuk karakter/relasi/faksi/scene. Evaluasi apakah perlu normalisasi atau tetap JSON.
- [ ] Pastikan referensi karakter (relationship/faction/scene) konsisten setelah hapus karakter.

### 3.2 Auth & isolasi

- [ ] Endpoint `/api/doc/*` menerima `user` dari body; tidak ada auth/tenant isolation.
- [ ] Dev server bind `0.0.0.0`; batasi atau tambah token jika dipakai di LAN.
- [ ] Jangan ekspos API key; type `api_key` sudah ditolak di `/api/doc/*`.

### 3.3 Testing & observability

- [ ] Tambah unit test untuk parser chat, normalisasi cast, merge cast, parse/salvage JSON.
- [ ] Tambah test prompt builder (persona, budget, history trimming).
- [ ] Tambah smoke test endpoint `/api/story/architect` dan `/api/prompt/generate` via mock.
- [ ] Tambah log/usage breakdown: persona, history, world, NPC, Story Bible.
- [ ] Tambah test 20+ karakter untuk performa dan context compaction.

### 3.4 Race conditions

- [ ] `suggest`/`regenerate` belum punya abort/sequence; respons lama bisa menimpa yang baru.
- [ ] Pertimbangkan request ID/AbortController per stage.
- [ ] Pastikan save draft debounce tidak menimpa reset.

---

## 4. File map cepat

| Area | File |
| --- | --- |
| Prompt chat | `packages/st-core/src/prompt-builder.js`, `prompt-manager.js`, `context-manager.js` |
| Provider | `packages/st-core/src/providers.js` |
| World/NPC | `packages/st-core/src/scene-director.js` |
| Story Architect | `story-architect.js`, `story-stages.js`, `story-cast.js` |
| Chat UI | `pages/chat/[id].vue` |
| Chat types/API | `composables/useApi.ts`, `composables/useMockData.ts` |
| Persona/Profile | `pages/me/edit.vue`, `composables/useApp.ts` |
| Auto Create Plot | `pages/story/auto.vue`, `composables/useStoryArchitect.ts`, `components/CastNetworkEditor.vue` |
| Persistence | `packages/st-core/src/store.js`, `db.js` |

---

## 5. Urutan eksekusi yang disarankan

1. Repetisi & role boundary.
2. De-duplikasi context + history policy.
3. Persona terstruktur + world engine.
4. Multi-character runtime integration.
5. Provider-aware penalties/sampling.
6. Different rendering UI.
7. Glosarium + anti-repetisi.
8. Testing, observability, security.

---

## 6. Checklist progres

- [~] P0 1.1 Repetisi/role — aturan role/anti-repetisi + temp default sudah; stop sequence & verifikasi UI belum.
- [~] P0 1.2 Context/history — de-duplikasi + window 24 pesan sudah; ringkasan LLM & breakdown token belum.
- [~] P0 1.3 Persona end-to-end — terstruktur, prompt, world, Auto Create Plot sudah; verifikasi blok lama di browser belum.
- [~] P0 1.4 Multi-character runtime — seed cast/faksi/scene/knowledge sudah; alliances/rivalries & penanda user-cast belum.
- [~] P0 1.5 Provider penalties — payload + UI + mapping selesai; fallback unknown-field & A/B 10 giliran belum.
- [~] P1 2.1 Rendering UI — parser + MessageBlock + avatar/nama user + grouping + inline markdown selesai; `kind` belum disimpan.
- [ ] P1 2.2 Glosarium
- [ ] P1 2.3 Bahasa lugas
- [ ] P1 2.4 Auto Create Plot E2E
- [ ] P2 3.1 Data integrity
- [ ] P2 3.2 Auth/isolasi
- [ ] P2 3.3 Testing/observability
- [ ] P2 3.4 Race conditions

---

## 7. Progress 2026-12-03

Selesai:
- Blok prompt `director` (default + migrasi blok lama) berisi larangan menulis user, anti-repetisi, larangan re-narasi opening, one beat per reply.
- Default temperature chat 0.8 untuk instalasi baru.
- `scenario` tidak lagi memakai `openingLine` (opening sudah ada di history).
- `world.conflict` dipotong ringkas dari `description`, bukan seluruh `about`.
- History window 24 pesan (`maxContext`).
- Parser SSE diperiksa: buffer per baris, tidak menggandakan chunk.
- Persona disederhanakan menjadi satu textarea “Persona / Introduction” (bukan 9 field); `composePersona` memakai `persona.description`/intro, clamp 1200 char; chat memuatnya saat mount.
- Persona tetap masuk world engine (`world.player.persona`, skor presence) dan Auto Create Plot (`context.userPersona`).
- Cast runtime: NPC & faksi di-seed dari `plot.castNetwork`/`storyBible`; scene plan present/absent/active; dossier memuat knowledge boundary.
- Provider sampling: `top_p`, `frequency_penalty`, `presence_penalty`, `repeat_penalty`/`repetition_penalty`, `stop`, `penalty_mode`; UI di Model Settings + chat; Auto Create Plot JSON memaksa freq/pres 0.
- Form karakter diringkas jadi name/role/status + satu description lebar; field lama dimigrasikan ke description; AI schema ikut ringkas.
- Chat rendering: `utils/chatRender.ts` + `components/MessageBlock.vue`; narasi full-width, karakter bubble + aksi italic + dialog normal, user kanan + nama/avatar.
- Grouping nama speaker beruntun + inline markdown dasar (bold/italic/code) di chat.
- Sampling fallback: jika upstream 400 menyebut field sampling, request diulang sekali tanpa sampling (chat & completeText).
- Build produksi sukses; `/chat/test`, `/me/edit`, `/story/auto`, `/me/settings` 200.

Belum:
- Ringkasan LLM untuk pesan lama.
- Breakdown token persona/history/world/NPC/Story Bible.
- Fallback otomatis sampling sudah; A/B 10 giliran belum.
- Markdown lanjutan (link/list) dan `kind` eksplisit di ChatMessage.
- Verifikasi migrasi blok `persona`/`director` di browser dan perilaku alliances/rivalries faksi.
- Penanda user sebagai cast member (jika user ingin memainkan karakter dari cast).

---

## 8. Progress implementasi 2026-12-03 (lanjutan)

Selesai:
- Ringkasan LLM history lama: `/api/chat/summarize`, blok prompt `memory`, `chat_meta.summary/summaryUpto`, trigger otomatis >12 pesan di luar window 24, UI status ringkasan.
- Breakdown token per komponen: `context.breakdown` dari prompt builder + tampilan rincian di settings chat.
- Sampling fallback: retry tanpa sampling untuk 400/422 yang menyebut field sampling (chat + `completeText`), unit test.
- Faksi: `alliances`/`rivalries` di-resolve dari cast, memengaruhi reaksi/tensi/timeline, masuk `worldText` dan snapshot; unit test.
- Migrasi blok prompt dipindah ke `packages/st-core/src/prompt-blocks.js` + unit test; migrasi menambah `glossary` dan `memory`.
- Rendering chat: parser murni `chat-render.js`, narasi full-width tanpa ikon, dialog/aksi/teks terpisah, avatar karakter, nama/avatar user; unit test.
- Glosarium end-to-end: placeholder `{{glossary}}` diperbaiki, UI chat + Model Settings, aturan anti-sinonim di director.
- Rewrite Story Bible lama: action `rewrite` + tombol “Tulis ulang lugas” di editor plot; unit test + E2E.
- E2E Auto Create Plot formal: `scripts/e2e-architect.mjs` (suggest/custom/review/bible/rewrite/summarize/generate) dengan mock provider.
- Unit test: `npm test` (29 test: chat render, prompt blocks, prompt builder, context, provider, scene director, story architect).
- Optimistic locking: `expected_updated_at` + `getDocWithMeta`, editor plot memakai `updatedAt`; konflik 409.
- Auth/tenant isolation opsional: `YUME_API_TOKEN` / `YUME_TOKEN_USERS` / `YUME_DEFAULT_USER`; dev host default `127.0.0.1`.
- Race Auto Create Plot: AbortController + sequence guard (request terbaru menang); reset membatalkan request.

Belum/terbatas:
- A/B 10 giliran nyata belum dijalankan (butuh provider/LM Studio): `npm run test:ab`.
- Verifikasi browser literal (console/migrasi blok) belum; migrasi tertutup unit test.
- Object storage belum di-namespace per user.
- `nuxt typecheck` masih gagal karena `@types/node` tidak terpasang (error lama), bukan dari perubahan ini.
- Build produksi belum dijalankan ulang karena dev server aktif saat implementasi.

Tambahan 2026-12-04 (first message):
- `POST /api/story/opening` → `{narration, dialogue}` (narasi + dialog karakter).
- Chat baru otomatis membuat first message bila belum ada; tombol manual di empty state.
- Auto Create Plot punya tombol generate first message; disimpan di `plot.firstMessage` dan dipakai story detail/chat.
- Render karakter: narasi non-kutip italic, dialog kutip normal; aturan kutip di director prompt.

Tambahan 2026-12-04 (realtime fix):
- `generateReply` memakai `reactive<ChatMessage>` agar streaming `reply.text += chunk` langsung render; object mentah sebelumnya tidak memicu reaktifitas (diverifikasi test Vue).
- Error model provider tidak tersedia diberi pesan “pilih model lain di Model Settings”.

Tambahan 2026-12-04 (provider UX):
- Hapus tombol quick-provider di composer chat; provider diatur lewat settings.
- Error provider JSON bertingkat dinormalisasi jadi pesan yang bisa dibaca.
- Retry otomatis untuk 429/5xx/upstream_error/temporary error/timeout (3 percobaan, backoff).
- 503 Nitro rebuild tetap di-retry.

Tambahan 2026-12-04 (anti-repetition revisi):
- Hapus contoh konkret dari DIRECTOR_PROMPT; ganti aturan positif variasi jenis beat.
- `repetitionHint` tidak mengutip pembuka lama; tambah `openingDirective` acak per generate.
- `dedupeHistory` memangkas pembuka lama yang mirip; reroll otomatis (5 kata pertama) hingga 3 percobaan.
- Sampling saat repetisi: temp ≥0.9, frequency 0.3–0.5, presence 0.1–0.3, `min_p` 0.05.
- `worldText` menandai scene sudah berjalan; aksi selesai tidak diceritakan ulang.
- Tombol “Bersihkan balasan berulang” di settings chat (hapus assistant duplikat, user/narasi tetap).
- 54 unit test pass; E2E termasuk jalur repetisi (`REPEAT_OK`, `repetitionGuard:true`).

Tambahan 2026-12-04 (live chat & dinamis):
- `NuxtPage :key="$route.fullPath"` + `chatRevision` + polling/focus/visibility di `/chats`; drawer history ikut live.
- `dynamicSampling()` menggeser temperature/top_p/penalty halus sesuai tension/mood/konflik; toggle “Sampling dinamis” di settings chat; nilai ditampilkan.
- `worldAuto` default aktif; pulse tetap jalan saat ada plot/cast/konflik dan memakai beat ambient bila tidak ada konflik.
- Story detail menampilkan disclaimer (default/field plot) dan foto karakter dari object storage; editor plot punya field disclaimer.
- Unit test 48 pass; E2E generate/pulse sampling OK.

Tambahan 2026-12-04 (grounding world & narator):
- `scene-director.js`: world tick berakar pada plot/cast; tanpa cast tidak ada NPC/faksi/quest karangan; narasi deterministik dihapus; entrance NPC netral; timeline hanya event model.
- `parseStateBlock` hanya membaca `<state>` (kecuali `world/update` yang memakai raw JSON); `trimNarration` membatasi narasi pulse.
- `/api/world/pulse`: gate idle, token 550–700, temp 0.45–0.6, narasi di-trim.
- Narrator prompt: 1–2 kalimat, bahasa ikut chat, tanpa memajukan waktu/faksi/quest, state block opsional.
- Chat: narration dikeluarkan dari `toHistory`, `worldUpdate`, dan `maybeSummarize`.
- Prompt builder: cap world 1800 / scene 700 / NPC 2200 karakter agar history chat tidak terdesak.
- Verifikasi: 47 unit test pass; E2E idle pulse OK; halaman 200.

Tambahan 2026-12-04 (foto & stabilitas):
- Upload foto karakter nyata di Auto Create Plot (`CastNetworkEditor.vue`) dan editor plot (`pages/plots/new.vue`); field `avatar` disimpan ke MinIO, dipertahankan `story-cast.js`, dan dipakai chat.
- Retry sekali untuk balasan kosong + error SSE `{error}`/`{detail}` ditampilkan; tidak lagi `(kosong)`.
- Error Vite `migratePromptBlocks`/`PLOT_LISTS` diperbaiki dengan membersihkan `.nuxt` + cache Vite lalu restart dev server.
- Unit test 32 pass; E2E OK; smoke avatar put/get/delete OK; `/plots/new`, `/story/auto`, `/chat/test` 200.

