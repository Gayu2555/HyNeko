# Knowledge Base — Yume SillyTavern (rewrite)

> Analisa & status terkini. Terakhir diperbarui: 2026-12-04 (ringkasan LLM, breakdown token, glosarium, render chat, optimistic locking, auth opsional, test).
> Diverifikasi ulang terhadap repo: Nuxt 3.21.11 · Vite 7.3.8 (Nuxt) · nitropack 2.14.0 · Vue 3.5.46.
> Tujuan: tidak perlu scan ulang repo saat melanjutkan pekerjaan.

## 1. Identitas & Path

| Item | Nilai |
| --- | --- |
| Project | `D:\SillyTavern\sillytavern-rewrite\yume-sillytavern` |
| Workspace | `D:\SillyTavern` |
| Upstream SillyTavern | `D:\SillyTavern\SillyTavern` (punya `.git`) |
| Repo ini | **bukan git repo** (tidak ada `.git` di project/yume-sillytavern) |
| Prototipe UI | `D:\SillyTavern\zeta-ui`, `D:\SillyTavern\zeta-ui new\zeta-ui` |
| Identitas | package `yume-sillytavern`, Tauri id `yume.gayuyunma.my.id` |

## 2. Arsitektur Terkini (PENTING)

- **Satu proses / satu port.** UI (Nuxt SPA) dan API (Nitro) berjalan bersama di `http://127.0.0.1:3000` (dev) atau `node .output/server/index.mjs` (produksi).
- **Tidak ada sidecar :8000.** `packages/st-core/src/server-sidecar.js` **dihapus total** (507 baris legacy + export `startBackend`); satu-satunya backend = Nitro (`server/api/[...path].ts` sebagai router tabel ke `server/api/handlers/*`). Desktop Tauri menjalankan server yang sama sebagai sidecar Node (lihat `src-tauri/README.md`).
- **Story = Plot.** Entitas kanonik adalah dokumen `plot`. `/story/:id` hanya tampilan publik plot; `/story/new` redirect ke `/plots/new`. Dokumen `story` lama masih dibaca sebagai fallback migrasi.
- **Context manager** sudah diport dari SillyTavern (token budget + trimming + WI budget). **Ringkasan LLM** untuk history lama aktif: `POST /api/chat/summarize`, blok prompt `memory`, meta `chat_meta.summary/summaryUpto`, trigger otomatis setelah >12 pesan di luar window 24. **Breakdown token** per komponen tersedia di `context.breakdown` dan UI chat. Vector/RAG memory belum.
- **World-driven engine** (`scene-director.js`): world state, timeline, factions, quests, NPC registry + memory, presence emergent. State disimpan di doc `world_state`/`npcs`. NPC **tidak dipilih user**. Jika `plot.castNetwork`/`storyBible` ada, NPC & faksi di-seed dari cast (bukan nama acak), scene plan present/absent/active dihormati, dan dossier memuat knowledge boundary. **Alliances/rivalries faksi** di-resolve dari cast dan memengaruhi reaksi/tensi/timeline; tampil di `worldText` dan snapshot.
- **World pulse (LLM)**: `/api/world/pulse` memanggil LLM narrator (BYOK) + fallback deterministik. Model mengembalikan narasi + blok `<state>`; server mem-parse dan menerapkan update relasi/faksi/quest/timeline.
- **Auto state update**: setelah tiap balasan chat, `/api/world/update` mengekstrak JSON perubahan state via LLM (`autoUpdateWorld`, default aktif).
- **Model Settings global**: `/me/settings` (dari My Page) untuk provider/model/URL/context/temperature/director/instruct/API key + advanced sampling. Pengaturan chat tetap ada dan memakai state singleton yang sama.
- **Sampling provider-aware**: `top_p`, `frequency_penalty`, `presence_penalty`, `stop`, plus `repeat_penalty` (llama.cpp) / `repetition_penalty` (vLLM). Mode `auto|openai|llama|vllm|off`; auto memakai OpenAI-style hanya untuk provider cloud yang dikenal. `stop` maks 4. Auto Create Plot JSON memaksa frequency/presence 0. Jika upstream 400/422 menyebut field sampling tidak dikenal, request diulang sekali tanpa sampling.
- **Persona user**: Edit Profile memakai satu textarea “Persona / Introduction” (bebas tulis siapa user, sifat, latar, tujuan, cara bicara, pengetahuan). Disimpan sebagai `persona.description` (fallback `intro`); `composePersona()` merangkainya (clamp ~1200 char) → `opts.userName` + `opts.personaDescription`. Persona masuk blok prompt `persona`, `world.player.persona` (skor presence), dan `context.userPersona` di Auto Create Plot.
- **Upload foto maksimal 15 MB** (body limit 25 MB).
- **Router models:** provider `openrouter`, `router`, `openai-compatible`, `anthropic-compatible`. Tombol “Muat model router” memanggil `GET {base}/models` lewat `/api/models/list`, lalu model dipilih via datalist (bukan cuma model provider utama).
- **NSFW Ready:** blok prompt `nsfw` (paling atas) diaktifkan lewat toggle `opts.nsfw`; `generateStream` memaksa blok itu enabled + posisi pertama.
- **Save Model Settings** menyimpan lalu menguji provider via `/api/provider/test` (tiny completion) dan menampilkan **terhubung / gagal**.
- **Optimistic locking**: `/api/doc/save` menerima `expected_updated_at`; `getDocWithMeta` mengembalikan `{data, updatedAt}`. Editor plot memakai versi dan menerima 409 bila dokumen berubah di tempat lain.
- **Auth nyata multi-user**: login email+password (sesi cookie HttpOnly, token hanya hash SHA-256 di DB) + token statis `YUME_API_TOKEN`/`YUME_TOKEN_USERS` → user. `YUME_REQUIRE_AUTH=1` mewajibkan login untuk semua endpoint data (401 tanpa sesi valid, tanpa fallback `default`); `/api/auth/me` melaporkan `authRequired` untuk route guard klien (`middleware/auth.ts`, halaman `meta.auth`). Tanpa konfigurasi apa pun = mode dev lokal user `default`. Klien tidak pernah lagi mengirim `user:'default'` — server menentukan user dari sesi/token. Object storage **sudah** di-namespace per user (`users/{handle}/…` via `scopedObjectKey`, fallback key mentah hanya untuk `default`).
- **Auto Create Plot** (`/story/auto`, dari CreateSheet → *Create Story with AI*): wizard multi-stage 8 langkah (Description → Core → Beginning → Backstory → Characters → Plot Setup → Consistency Review → Story Bible). Tiap stage AI memberi 3–4 saran (title/description/why/implications/payload) + input bebas; user bisa accept, modify, combine, regenerate, ignore, skip, atau kembali. **Characters** punya tab Characters/Relationships/Factions/Scenes; karakter kini ringkas (name/role/status + satu description lebar), relasi directional, faksi, scene participation, dan tombol “Ensemble”. Konteks stage yang disetujui dikirim ke `/api/story/architect`; draft auto-save ke localStorage (`yume_story_architect_v1`). Review hanya memberi rekomendasi (tidak menimpa), Story Bible bisa diedit lalu disimpan sebagai doc `plot` (termasuk `storyBible` + `castNetwork`). Engine: `story-architect.js`/`story-cast.js`/`story-stages.js` via `buildChatPrompt` (prompt/context budget). Endpoint lama `/api/story/auto` tetap ada untuk kompatibilitas. **Action `rewrite`** menulis ulang field plot lama ke gaya lugas (tombol di editor plot). Request memakai AbortController + sequence guard (request terbaru menang).
- **BYOK:** API key disimpan terenkripsi di DB (AES-256-GCM + **scrypt per-record**; salt acak per dokumen). Rotasi secret aman: `YUME_PREVIOUS_SECRET` (koma-terpisah) membuat key lama tetap terbaca; format legacy SHA-256 juga masih terbaca. Proxy Nitro memakai key tersimpan; frontend tidak perlu mengirim key tiap request. Preset terpusat di `ModelSettingsPanel` dengan provider yang benar (OpenRouter→`openrouter`, DeepSeek→`deepseek`, LM Studio→`router`).
- Frontend default **same-origin**; `yume_api_base` kosong. Nilai lama `:8000/:8001` otomatis diabaikan.
- **Keamanan deployment**: rate-limit login/register (env `YUME_LOGIN_RATE_LIMIT`/`YUME_REGISTER_RATE_LIMIT`, `Retry-After`), token API timing-safe, SSRF guard `safeUrl` (blokir host privat/loopback/metadata kecuali allowlist `YUME_ALLOW_PRIVATE_UPSTREAM`; resolusi DNS kini juga divalidasi — lihat `ssrf.js`), error upstream generik ke klien (detail hanya di log server).
- **Prompt engine**: breakdown dihitung ulang dari pesan final yang terkirim; `LANGUAGE_RULE` hadir di kedua jalur (manager & tanpa-manager); summary tidak lagi dobel; expand makro sekali (placeholder via fungsi replacer — nilai `# Knowledge Base — Yume SillyTavern (rewrite)

> Analisa & status terkini. Terakhir diperbarui: 2026-12-04 (ringkasan LLM, breakdown token, glosarium, render chat, optimistic locking, auth opsional, test).
> Diverifikasi ulang terhadap repo: Nuxt 3.21.11 · Vite 7.3.8 (Nuxt) · nitropack 2.14.0 · Vue 3.5.46.
> Tujuan: tidak perlu scan ulang repo saat melanjutkan pekerjaan.

## 1. Identitas & Path

| Item | Nilai |
| --- | --- |
| Project | `D:\SillyTavern\sillytavern-rewrite\yume-sillytavern` |
| Workspace | `D:\SillyTavern` |
| Upstream SillyTavern | `D:\SillyTavern\SillyTavern` (punya `.git`) |
| Repo ini | **bukan git repo** (tidak ada `.git` di project/yume-sillytavern) |
| Prototipe UI | `D:\SillyTavern\zeta-ui`, `D:\SillyTavern\zeta-ui new\zeta-ui` |
| Identitas | package `yume-sillytavern`, Tauri id `yume.gayuyunma.my.id` |

## 2. Arsitektur Terkini (PENTING)

- **Satu proses / satu port.** UI (Nuxt SPA) dan API (Nitro) berjalan bersama di `http://127.0.0.1:3000` (dev) atau `node .output/server/index.mjs` (produksi).
- **Tidak ada sidecar :8000.** `packages/st-core/src/server-sidecar.js` **dihapus total** (507 baris legacy + export `startBackend`); satu-satunya backend = Nitro (`server/api/[...path].ts` sebagai router tabel ke `server/api/handlers/*`). Desktop Tauri menjalankan server yang sama sebagai sidecar Node (lihat `src-tauri/README.md`).
- **Story = Plot.** Entitas kanonik adalah dokumen `plot`. `/story/:id` hanya tampilan publik plot; `/story/new` redirect ke `/plots/new`. Dokumen `story` lama masih dibaca sebagai fallback migrasi.
- **Context manager** sudah diport dari SillyTavern (token budget + trimming + WI budget). **Ringkasan LLM** untuk history lama aktif: `POST /api/chat/summarize`, blok prompt `memory`, meta `chat_meta.summary/summaryUpto`, trigger otomatis setelah >12 pesan di luar window 24. **Breakdown token** per komponen tersedia di `context.breakdown` dan UI chat. Vector/RAG memory belum.
- **World-driven engine** (`scene-director.js`): world state, timeline, factions, quests, NPC registry + memory, presence emergent. State disimpan di doc `world_state`/`npcs`. NPC **tidak dipilih user**. Jika `plot.castNetwork`/`storyBible` ada, NPC & faksi di-seed dari cast (bukan nama acak), scene plan present/absent/active dihormati, dan dossier memuat knowledge boundary. **Alliances/rivalries faksi** di-resolve dari cast dan memengaruhi reaksi/tensi/timeline; tampil di `worldText` dan snapshot.
- **World pulse (LLM)**: `/api/world/pulse` memanggil LLM narrator (BYOK) + fallback deterministik. Model mengembalikan narasi + blok `<state>`; server mem-parse dan menerapkan update relasi/faksi/quest/timeline.
- **Auto state update**: setelah tiap balasan chat, `/api/world/update` mengekstrak JSON perubahan state via LLM (`autoUpdateWorld`, default aktif).
- **Model Settings global**: `/me/settings` (dari My Page) untuk provider/model/URL/context/temperature/director/instruct/API key + advanced sampling. Pengaturan chat tetap ada dan memakai state singleton yang sama.
- **Sampling provider-aware**: `top_p`, `frequency_penalty`, `presence_penalty`, `stop`, plus `repeat_penalty` (llama.cpp) / `repetition_penalty` (vLLM). Mode `auto|openai|llama|vllm|off`; auto memakai OpenAI-style hanya untuk provider cloud yang dikenal. `stop` maks 4. Auto Create Plot JSON memaksa frequency/presence 0. Jika upstream 400/422 menyebut field sampling tidak dikenal, request diulang sekali tanpa sampling.
- **Persona user**: Edit Profile memakai satu textarea “Persona / Introduction” (bebas tulis siapa user, sifat, latar, tujuan, cara bicara, pengetahuan). Disimpan sebagai `persona.description` (fallback `intro`); `composePersona()` merangkainya (clamp ~1200 char) → `opts.userName` + `opts.personaDescription`. Persona masuk blok prompt `persona`, `world.player.persona` (skor presence), dan `context.userPersona` di Auto Create Plot.
- **Upload foto maksimal 15 MB** (body limit 25 MB).
- **Router models:** provider `openrouter`, `router`, `openai-compatible`, `anthropic-compatible`. Tombol “Muat model router” memanggil `GET {base}/models` lewat `/api/models/list`, lalu model dipilih via datalist (bukan cuma model provider utama).
- **NSFW Ready:** blok prompt `nsfw` (paling atas) diaktifkan lewat toggle `opts.nsfw`; `generateStream` memaksa blok itu enabled + posisi pertama.
- **Save Model Settings** menyimpan lalu menguji provider via `/api/provider/test` (tiny completion) dan menampilkan **terhubung / gagal**.
- **Optimistic locking**: `/api/doc/save` menerima `expected_updated_at`; `getDocWithMeta` mengembalikan `{data, updatedAt}`. Editor plot memakai versi dan menerima 409 bila dokumen berubah di tempat lain.
- **Auth nyata multi-user**: login email+password (sesi cookie HttpOnly, token hanya hash SHA-256 di DB) + token statis `YUME_API_TOKEN`/`YUME_TOKEN_USERS` → user. `YUME_REQUIRE_AUTH=1` mewajibkan login untuk semua endpoint data (401 tanpa sesi valid, tanpa fallback `default`); `/api/auth/me` melaporkan `authRequired` untuk route guard klien (`middleware/auth.ts`, halaman `meta.auth`). Tanpa konfigurasi apa pun = mode dev lokal user `default`. Klien tidak pernah lagi mengirim `user:'default'` — server menentukan user dari sesi/token. Object storage **sudah** di-namespace per user (`users/{handle}/…` via `scopedObjectKey`, fallback key mentah hanya untuk `default`).
- **Auto Create Plot** (`/story/auto`, dari CreateSheet → *Create Story with AI*): wizard multi-stage 8 langkah (Description → Core → Beginning → Backstory → Characters → Plot Setup → Consistency Review → Story Bible). Tiap stage AI memberi 3–4 saran (title/description/why/implications/payload) + input bebas; user bisa accept, modify, combine, regenerate, ignore, skip, atau kembali. **Characters** punya tab Characters/Relationships/Factions/Scenes; karakter kini ringkas (name/role/status + satu description lebar), relasi directional, faksi, scene participation, dan tombol “Ensemble”. Konteks stage yang disetujui dikirim ke `/api/story/architect`; draft auto-save ke localStorage (`yume_story_architect_v1`). Review hanya memberi rekomendasi (tidak menimpa), Story Bible bisa diedit lalu disimpan sebagai doc `plot` (termasuk `storyBible` + `castNetwork`). Engine: `story-architect.js`/`story-cast.js`/`story-stages.js` via `buildChatPrompt` (prompt/context budget). Endpoint lama `/api/story/auto` tetap ada untuk kompatibilitas. **Action `rewrite`** menulis ulang field plot lama ke gaya lugas (tombol di editor plot). Request memakai AbortController + sequence guard (request terbaru menang).
- **BYOK:** API key disimpan terenkripsi di DB (AES-256-GCM + **scrypt per-record**; salt acak per dokumen). Rotasi secret aman: `YUME_PREVIOUS_SECRET` (koma-terpisah) membuat key lama tetap terbaca; format legacy SHA-256 juga masih terbaca. Proxy Nitro memakai key tersimpan; frontend tidak perlu mengirim key tiap request. Preset terpusat di `ModelSettingsPanel` dengan provider yang benar (OpenRouter→`openrouter`, DeepSeek→`deepseek`, LM Studio→`router`).
 aman); reasoning stripper kanonik tunggal di st-core.

## 3. Tech Stack (terpasang)

| Lapisan | Teknologi | Versi |
| --- | --- | --- |
| Frontend | Nuxt SPA (`ssr:false`) | package `^3.14.0`, terpasang **3.21.11** |
| Server | Nitro / `nitropack` (node-server) | **2.14.0** |
| Bundler | Vite | **7.3.8** (dipakai Nuxt; `node_modules/vite` top-level 8.4.0 dari dependency lain) |
| UI | Vue | **3.5.46** |
| Styling | Tailwind v3 via `@nuxtjs/tailwindcss` | module 6.14.0 |
| Ikon | `lucide-vue-next` | **0.460.0** |
| Desktop | Tauri v2 (Rust) | `tauri = 2` |
| DB | PostgreSQL (`pg`) | **8.23.1** (spec `^8.13.1`) |
| Cache | Redis (`redis`) | **4.7.1** (spec `^4.7.0`) |
| Object storage | S3/MinIO (`@aws-sdk/client-s3`) | **3.1182.0** |
| Tokenizer | `gpt-tokenizer` | **4.1.2** |
| Node | v22.14.0 | `chokidar` terpasang **5.0.0** (catatan lama soal `chokidar@6` sudah tidak berlaku) |

Catatan: Tailwind yang dipakai **v3** (bukan v4), via `@nuxtjs/tailwindcss`.

## 4. Struktur Direktori

```
yume-sillytavern/
├─ app.vue                     # ApiErrorBanner + NuxtLayout/NuxtPage
├─ nuxt.config.ts              # ssr:false, appManifest:false, devServer 0.0.0.0:3000
├─ server/                     # Nitro (satu port dengan UI)
│  ├─ api/[...path].ts         # /api/doc/*, /api/object/*, /api/prompt/generate
│  ├─ routes/version.get.ts    # GET /version
│  ├─ plugins/init.ts          # init Postgres/Redis/MinIO
│  ├─ utils/security.ts        # validasi upload, URL, size limit
│  └─ utils/llm.ts             # narrator + state extraction via BYOK
├─ pages/
│  ├─ index.vue                # Home/Ranking (baca plot lewat useLibrary)
│  ├─ plots/index.vue          # daftar plot (DB-only)
│  ├─ plots/new.vue            # editor plot (cover, category, sourcebook, episode)
│  ├─ story/[id].vue           # tampilan publik plot
│  ├─ story/new.vue            # redirect ke /plots/new
│  ├─ story/auto.vue           # Auto Create Plot: wizard 8 stage + review + Story Bible
│  ├─ chat/[id].vue            # chat + settings + prompt manager + context usage
│  ├─ sourcebooks/{index,new}.vue
│  ├─ feed/{index,new}.vue
│  ├─ me/{index,edit}.vue
│  └─ me/settings.vue          # Model Settings / BYOK / context
├─ components/                 # 14 komponen: StoryCard, ChatDrawer, AppSheet, AppToast, AppConfirm, ApiErrorBanner, CreateSheet, Fab, FormField, IconMenu, PlotPreview, PlotsTabs, CastNetworkEditor, MessageBlock
├─ composables/
│  ├─ useApi.ts                # API client, settings singleton, generateStream, architect
│  ├─ useStoryArchitect.ts     # state wizard, context builder, draft localStorage (BARU)
│  ├─ useLibrary.ts            # plot+sourcebook dari DB → kartu Story
│  ├─ usePlotStory.ts          # plot ↔ story mapping, parse episode/tags, sourcebook resolve
│  ├─ useStoryDetail.ts        # tipe StoryDetail/Sourcebook, mock detail
│  ├─ useDraft.ts              # PlotDraft + feedPosts statis
│  ├─ useStoryArchitect.ts     # wizard AI (state di utils/story-architect-state.ts)
│  ├─ useApp.ts                # create-sheet, recent-searches, profile backend
│  ├─ useConfirm.ts            # dialog konfirmasi global (Promise<boolean>)
│  └─ useToast.ts
├─ packages/st-core/src/       # engine prompt (dipakai Nitro)
│  ├─ prompt-builder.js        # buildChatPrompt + context budget + breakdown
│  ├─ prompt-blocks.js         # default prompt blocks + migrasi blok lama (baru)
│  ├─ chat-render.js           # parser narasi/dialog/aksi (baru, dipakai UI + test)
│  ├─ context-manager.js       # token counting + fitHistory
│  ├─ scene-director.js        # world state, factions (alliances/rivalries), quests, NPC, pulse
│  ├─ prompt-manager.js        # render blok prompt + section/breakdown
│  ├─ story-stages.js          # metadata stage + bentuk data + normalisasi/merge
│  ├─ story-cast.js            # cast/relasi/faksi/scene: normalize + merge directional
│  ├─ story-architect.js       # prompt per stage, parse/salvage JSON, review, bible, rewrite
│  ├─ story-wizard.js          # legacy prompt /api/story/auto
│  ├─ world-info.js            # WI + budget
│  ├─ macros.js, instruct.js, reasoning.js
│  ├─ providers.js             # adapter OpenAI/Claude/Gemini/Cohere + finish reason
│  ├─ prompt-converters.js
│  ├─ db.js, store.js          # store: optimistic locking + getDocWithMeta
│  ├─ object-store.js
│  ├─ schema.sql               # referensi; SQL juga di-inline di db.js
│  └─ server-sidecar.js        # LEGACY, tidak dipakai dev
├─ scripts/sync-core.mjs       # salin upstream → packages/st-core/vendor (bukan src)
├─ scripts/e2e-architect.mjs   # E2E Auto Create Plot + summarize + generate (baru)
├─ scripts/ab-test.mjs         # A/B 10 giliran sampling (baru; butuh provider nyata)
├─ tests/*.test.mjs            # unit test node:test (baru)
├─ src-tauri/                  # shell Tauri (devUrl 127.0.0.1:3000)
└─ .env / .env.example         # .env di-ignore
```

## 5. Frontend — Route & State

- Route: `/`, `/plots`, `/plots/new`, `/story/:id`, `/story/new` (redirect), `/story/auto`, `/chat/:id`, `/sourcebooks`, `/sourcebooks/new`, `/feed`, `/feed/new`, `/me`, `/me/edit`, `/me/settings`, `/search`, `/chats`, `/login`, `/register`. Halaman sensitif (`meta.auth`) dijaga `middleware/auth.ts` (hanya memblokir bila `authRequired`).
- Layout: `default.vue` (mobile, bottom nav), `wide.vue` (editor plot).
- **Tidak ada Pinia.** State global memakai `useState` + singleton module-level. API dipecah: `composables/useApi.ts` adalah facade tipis (82 baris) di atas `composables/api/{shared,client,settings,docs,objects,stream}.ts`; modul internal (`types`, `story-architect-state`) tinggal di `utils/` agar tidak terdaftar sebagai auto-import.
- `useApi()` singleton: `base`, `apiToken`, `opts`, `blocks`, `loading`, `contextUsage` dibagikan lintas komponen. Settings di-persist ke localStorage saat generate. Fungsi baru: `summarizeChat`, `saveChatMeta/loadChatMeta`, `loadDocWithMeta`, `saveDoc(...expectedUpdatedAt)`.
- PromptOptions: `charName`, `charDescription`, `scenario`, `userName`, `personaDescription`, `glossary`, `worldInfoJson`, `instructPreset`, `reasoningName`, `model`, `contextSize` (8192), `maxTokens` (512), `temperature` (0.8 default), `topP` (0.95), `frequencyPenalty` (0.2), `presencePenalty` (0), `repeatPenalty` (1.08), `stop`, `penaltyMode` (auto), `customUrl`, `provider`, `apiKey` (hanya memori), `systemPrompt`. Blok prompt default berasal dari `packages/st-core/src/prompt-blocks.js` (termasuk `glossary` dan `memory`); blok lama dimigrasi otomatis.
- Chat: `toHistory()` memasukkan **narration & character** (bukan hanya user/assistant). `applyDocContext()` mengisi karakter/scenario/sourcebook/episode dari dokumen plot dan memuat avatar karakter.
- Render chat: parser murni `packages/st-core/src/chat-render.js` (+ re-export `utils/chatRender.ts`); narasi full-width italic tanpa ikon, dialog karakter normal, aksi italic, bubble user kanan + nama/avatar profil. Nama speaker beruntun di-group; inline markdown dasar (bold/italic/code) tanpa v-html. Edit/delete via `MessageBlock.vue`.
- **Foto karakter**: upload nyata di `CastNetworkEditor.vue` (Auto Create Plot) dan `pages/plots/new.vue` lewat `uploadAvatar` → MinIO key `avatars/cast-*` / `avatars/plot-char-*`. `characters[].avatar` dipertahankan oleh `story-cast.js` (normalize + merge) dan dipetakan ke `plot.characters`; chat memuat avatar karakter dari dokumen plot. Preview memakai object URL saat upload, lalu `getObjectDataUrl` setelah reload.
- **Balasan kosong**: `generateReply` mencoba ulang sekali bila provider mengembalikan stream kosong; jika tetap kosong, pesan menjadi error eksplisit (bukan `(kosong)`). Error event SSE (`{error}`/`{detail}`) dilempar ke UI.
- Ringkasan chat: `pages/chat/[id].vue` memuat `chat_meta.summary/summaryUpto`, memanggil `summarizeChat` setelah balasan bila >12 pesan lama belum diringkas, lalu mengirim `historySummary` ke `generateStream` (blok prompt `memory`). Menonaktifkan blok `memory` akan menonaktifkan injeksi ringkasan.
- Auto Create Plot: state di `useStoryArchitect.ts` (module-level reactive) + persist debounce ke localStorage `yume_story_architect_v1`; stage data dinormalisasi lewat `story-stages.js`; context builder hanya mengirim stage yang terisi + decisions. Request memakai AbortController + sequence guard; reset membatalkan request aktif.
- Persona chat: `pages/chat/[id].vue` memanggil `loadProfile()` saat mount lalu `composePersona()` mengisi `opts.userName`/`opts.personaDescription` dari satu textarea “Persona / Introduction”. Chat settings punya textarea persona + glosarium untuk override sesi. Model Settings juga punya textarea glosarium global.
- **Roleplay rules**: blok prompt `director` (default + migrasi blok lama) melarang AI menulis dialog/aksi user, mengulang paragraf, me-re-narasi opening, dan mengganti istilah glosarium; satu beat per balasan. Chat memakai history window 24 pesan (`maxContext`) sebelum trimming token.
- **De-duplikasi chat**: `scenario` hanya dari `narrator` (bukan `openingLine`), dan `world.conflict` dipotong ringkas dari `description` (bukan seluruh `about`).
- X pada editor plot → `/` (Home), sourcebook → `/sourcebooks`, post → `/feed` (bukan `router.back()` yang bisa menutup tab).

## 6. Backend Nitro — Endpoint

| Method | Path | Perilaku |
| --- | --- | --- |
| GET | `/version` | `{pkgVersion, source:'nitro', db, objectStore}` |
| POST | `/api/doc/save` | `{type, id, data, expected_updated_at?}` → `{ok, updatedAt}`; 409 jika versi stale |
| POST | `/api/doc/load` | `{type, id, with_meta?}` → data / `{}` atau `{data, updatedAt}` |
| POST | `/api/doc/delete` | `{type, id}` |
| POST | `/api/doc/list` | `{type}` → `string[]` |
| POST | `/api/doc/list-chats` | `{}` → `[{id,title}]`, urut `updated_at` terbaru (user dari sesi/token server) |
| POST | `/api/doc/list-data` | `{type}` → `[{id,data,updatedAt,liked}]` satu query (anti N+1) |
| POST | `/api/doc/cleanup-chats` | `{}` → `{deleted}` (chat tanpa plot) |
| POST | `/api/doc/like` | `{type,id}` → `{liked,likes}` (like di dokumen terpisah) |
| POST | `/api/auth/register` | `{email,username,password,birthDate}` → `{user,inheritedDefault}` + cookie sesi |
| POST | `/api/auth/login` | `{email,password}` → `{user}` + cookie sesi (rate-limited) |
| POST | `/api/auth/logout` | `{}` → `{ok}` |
| POST | `/api/auth/me` | `{}` → `{user,loggedIn,authRequired}` |
| POST | `/api/object/put` | `{key, data(base64), contentType}` — validasi gambar |
| POST | `/api/object/get` | `{key}` → `{data(base64)}` |
| POST | `/api/object/delete` | `{key}` |
| POST | `/api/prompt/generate` | `{prompt, glossary, history_summary, model, custom_url, provider, api_key, use_saved_key, session_id, context_size, max_tokens, temperature, top_p, frequency_penalty, presence_penalty, repeat_penalty, stop, penalty_mode, director_intensity, instruct_name, reasoning_name}` → SSE + header `X-Yume-World`/`X-Yume-Context` |
| POST | `/api/chat/summarize` | `{chat_id, messages, previous_summary, provider, model, custom_url, api_key, use_saved_key}` → `{summary, upto}` (ringkasan history lama) |
| POST | `/api/world/pulse` | `{chat_id, history, intensity, character_name, player_name, player_persona, provider, model, custom_url, api_key, use_saved_key}` → `{narration, compact, source}` (LLM narrator + fallback) |
| POST | `/api/world/update` | `{chat_id, messages, provider, model, custom_url, api_key, use_saved_key}` → `{ok, compact}` (ekstraksi JSON state via LLM) |
| POST | `/api/story/auto` | **legacy** `{stage:'ideas'|'draft', ...}` → `{ideas}` / `{draft}` (masih dipakai untuk kompatibilitas) |
| POST | `/api/story/architect` | `{action:'suggest'|'custom'|'review'|'bible'|'rewrite', stage, context, input, count, provider, model, custom_url, api_key, use_saved_key, context_size, max_tokens, temperature}` → `{suggestions}` / `{data,notes}` / `{summary,issues}` / `{bible,plot}` / `{data:{description,about,episode,narrator},notes}` + `recovered`; header `X-Yume-Context` |
| POST | `/api/models/list` | `{provider, custom_url, api_key, use_saved_key}` → `{models:[{id,name,provider}]}` (router `/models`) |
| POST | `/api/provider/test` | `{provider, custom_url, model, api_key, use_saved_key}` → `{ok, text/error}` (tiny completion) |
| POST | `/api/keys/save` | `{provider, api_key, label}` → `{provider, hint, label, updatedAt}` (enkripsi di DB) |
| POST | `/api/keys/list` | → `[{provider, hint, label, updatedAt}]` (tanpa plaintext) |
| POST | `/api/keys/delete` | `{provider}` |

- Handler dipecah per domain di `server/api/handlers/{auth,prompt,story,world,provider,docs}.ts`; `[...path].ts` kini router tabel ±130 baris. `server/plugins/init.ts` menjalankan `initDb()` + `initObjectStore()` sebelum server melayani.
- DB siap → `db:true`; jika tidak, endpoint doc balas **503** (bukan sukses palsu).
- Auth/CORS sidecar lama tidak berlaku di Nitro (same-origin). Dev server default bind `127.0.0.1`; isi `YUME_HOST=0.0.0.0` untuk LAN. Bila `YUME_API_TOKEN`/`YUME_TOKEN_USERS` diisi, semua `/api/*` wajib token (`X-Yume-Token`/Bearer) dan user ditentukan dari mapping token.
- Header `X-Yume-Context` berisi usage context manager termasuk `breakdown` token per komponen (system, director, glossary, memory, history, dll).

## 7. Context Manager (hasil port ST)

Catatan: chat mengirim history maksimal 24 pesan (`maxContext` di `generateStream`) sebelum `fitHistory` melakukan trimming token. **Ringkasan LLM** untuk pesan lama aktif lewat `/api/chat/summarize` dan blok prompt `memory`; timeline world tetap dipakai sebagai ringkasan event.

File: `packages/st-core/src/context-manager.js` (dependency `gpt-tokenizer`).

- `countText`, `countMessage`, `countMessages` — hitung token (OpenAI o200k; provider lain aproksimasi).
- `resolveBudget({contextSize, maxTokens})` → `budget = contextSize - maxTokens`.
- `fitHistory(history, {budget, baseTokens})` → ambil pesan **terbaru → terlama** sampai muat, urutan hasil tetap kronologis. Mengembalikan `{messages, used, dropped}`.
- `buildChatPrompt` sekarang:
  1. hitung blok mandatory (`baseTokens`): system, WI, persona, glossary, character, world, scene, NPC, memory, example, author, reasoning hint, WI after.
  2. `fitHistory` untuk history.
  3. render prompt manager final.
  4. mengembalikan `context` usage: `{contextSize,maxTokens,budget,baseTokens,historyTokens,usedTokens,keptMessages,droppedMessages,totalMessages,breakdown}`.
- `breakdown` berisi token per komponen (`system`, `director`, `glossary`, `memory`, `history`, dll) untuk observability; UI chat menampilkannya.
- WI budget default ~25% context (dalam karakter) bila `worldInfoDynamic.budget` tidak diisi.
- Frontend mengirim `context_size`, `max_tokens`, `temperature`, `glossary`, `historySummary`, dan sampling (`top_p`/penalty/stop); Settings chat menampilkan usage + breakdown.

Tanpa `context_size` (0), history tidak di-trim (kompatibel lama).

## 7b. World Engine & Emergent NPCs

File: `packages/st-core/src/scene-director.js`.

- **World state** (doc `world_state`, id = chat id): `turn`, `time`, `location`, `weather`, `arc`, `conflict`, `mood`, `tension`, `flags`, `consequences`, `timeline[]`, `factions[]`, `quests[]`, `presentIds[]`, `player{name,persona}`.
- **NPC registry** (doc `npcs`, id = chat id): `{name, role, personality, motivation, secret, knowledge, goal, factionId, relationships, location, status, lastSeenTurn, memory[], entranceReason, cast?}`.
- **Cast seeding**: jika `plot.castNetwork`/`plot.storyBible` ada, NPC di-seed dari karakter cast (id/role/motivasi/relasi/faksi/knowledge/status/arc) dan faksi dari cast; karakter yang tidak ada di cast tidak dibuat acak. Fallback ke template/name pool hanya jika cast kosong.
- **Factions**: dari cast (`objectives`→goal, `internalConflicts`/`hierarchy`→method) bila ada; jika tidak, template (Harbor Watch, Merchant Consortium, Drowned Choir, Old Families, Storm-Tossed).
- **Alliances/rivalries**: `factions[].alliances`/`rivalries` di-resolve ke `{id,name}`, disimpan di `faction.relationships`, memengaruhi attitude/tensi/timeline saat faksi bergerak, dan tampil di `worldText` + snapshot. `/api/world/update` dapat mengubahnya.
- **Scenes**: `castNetwork.scenes` dipakai untuk `presentIds`/`absentIds`/`activeIds` (max 5 hadir), sehingga karakter tidak muncul di semua scene.
- **Knowledge boundary**: dossier NPC memuat `Knowledge: knownFacts/beliefs/suspicions/secretsKnown`; prompt melarang NPC mengetahui rahasia yang belum diperoleh.
- **Quest engine**: quest utama (dari `plot.title`/konflik) + side quest; `stage/progress/stakes`; maju tiap tick dan menambah timeline/consequence.
- **Timeline**: event `faction`/`quest`/`npc`/`event`, disimpan 12 terakhir.
- **Character memory**: tiap NPC punya `memory` (turn + ringkasan) dan `relationships`; diperbarui saat hadir, saat faksinya bergerak, dan saat aksi offscreen.
- **Emergent presence**: `presence score` = lokasi + goal relevan + relasi + persona overlap + cooldown + chance; bonus scene plan. Max hadir = `1 + directorIntensity` (Low=1, Normal=2, High=3), bisa naik sampai 5 jika scene plan meminta.
- **Narrator context**: `worldText` (waktu/lokasi/cuaca/arc/konflik/tension/quest/faksi/timeline/consequence), `sceneText` (mood/beat/present), `npcText` (dossier + memori + relasi + alasan hadir). Disuntik lewat block prompt `world`/`scene`/`npcs`.
- **World tick**: `directScene()` memanggil `tickWorld()` tiap generate; `/api/world/pulse` memanggil tick yang sama tanpa menunggu user.
- **Auto pulse**: chat punya `World continues while idle` + interval (default 120s, min 30s); pulse menambah pesan `narration` dan menyimpan chat.
- **Plot setting**: field `setting` di editor plot dipakai sebagai lokasi awal. `plot.title` jadi judul quest/arc.
- **LLM narrator**: pulse membangun prompt dari world/scene/NPC/timeline + history, memanggil provider BYOK, dan meminta narasi + `<state>` tersembunyi. Server men-strip blok state dari narasi, menerapkan perubahan, lalu menyimpan.
- **State extraction**: `/api/world/update` meminta JSON murni (`relationships`, `factions`, `quests`, `npcs`, `timeline`, `consequences`, `flags`) setelah balasan chat, lalu menerapkannya.
- **Fallback**: jika LLM/key gagal, pulse memakai narasi deterministik; update state tidak mengubah apa pun.

## 7c. Auto Create Plot (Story Architect)

File: `packages/st-core/src/story-stages.js`, `story-cast.js`, `story-architect.js`, `components/CastNetworkEditor.vue`, `pages/story/auto.vue`, `composables/useStoryArchitect.ts`.

- **8 stage**: `description`, `core`, `beginning`, `backstory`, `characters`, `plot`, `review`, `bible`. Enam stage pertama punya saran AI; review & bible adalah finalisasi.
- **Output saran**: `{suggestions:[{title,description,why,implications,payload,hasPayload,kind}]}`; `payload` dinormalisasi per stage (`story-stages.js`). Saran tanpa payload ditandai `hasPayload:false` dan tombol Pakai dinonaktifkan. Cast punya `substage` (`character`/`relationship`/`faction`/`scene`/`ensemble`) dan `kind` untuk filter tab; “Tambah …” menggabungkan ke network.
- **Action lain**: `custom` → `{data,notes}`; `review` → `{summary,issues[]}`; `bible` → `{bible,plot}`; `rewrite` → `{data:{description,about,episode,narrator},notes}` untuk menulis ulang field plot lama ke gaya lugas.
- **Cast network**: `characters` ringkas `{id,name,role,status,description}` (field lama otomatis digabung ke description saat normalisasi), `relationships` directional (sourceId→targetId, mutual/hidden feelings, secrets, conflicts), `factions` (leadership/members/alliances/rivalries), `scenes` (present/absent/active, entry/exit). ID stabil; nama otomatis di-resolve ke ID.
- **Merge**: `mergeCast` menduplikasi-cek karakter per id/nama, relasi per `source→target:type`, faksi per id/nama, scene per id/judul+lokasi; data yang sudah disetujui menang.
- **Bible**: `normalizeBible` + `mergeCast(approved, model)` mempertahankan cast/relasi/faksi/scene yang sudah user setujui; model hanya menambah yang belum ada.
- **Context cast**: `buildContext` mengirim `context.cast`; `compactContext` meringkas cast (field inti, batasi 20 karakter) sebelum memotong budget.
- **Prompt & budget**: `buildArchitectPrompt` memakai `buildChatPrompt` + `resolveBudget`/`countText`. Max output: suggest/custom 2600, review 3000, bible 4200, rewrite 3000 (di-clamp `context_size`); context kecil (<1024) memakai ~35% untuk output. `count` otomatis 2 bila output budget <1200.
- **Gaya bahasa**: prompt memaksa bahasa yang sama dengan input user (Indonesia jika input Indonesia, selain itu English lugas), melarang puisi/metafora/fragmen misterius/transisi sinematik seperti “fade to black”; field harus menyatakan fakta konkret (siapa, apa, di mana, kenapa, apa yang berubah).
- **Context compaction**: `compactContext` meringkas context secara terstruktur (hapus array/faksi opsional, ringkas string, batasi cast) sebelum budget; **tidak memotong JSON di tengah**. Response menyertakan `contextCompacted` dan UI menampilkan notice.
- **Parsing tahan terpotong**: `parseJsonLoose` → `repairTruncatedJson` (menutup string/braket yang terpotong) → `salvageArrayObjects`; hasil `recovered:true` bila dipulihkan. Jika `finish_reason:length` dan hasil pulih, server **retry sekali** dengan token lebih besar (hingga 6000 / ~50% context).
- **User control**: stage terisi + decisions + unresolved dikirim sebagai context; saran disimpan terpisah (`acceptedId`, `decision`, `notes`) dan user bisa accept/modify/combine/ignore/custom/skip. Stage downstream ditandai **stale** lewat timestamp bila stage sebelumnya berubah — tidak pernah otomatis ditimpa.
- **Draft & race**: localStorage `yume_story_architect_v1` (debounce 300ms); reset menghapus draft dan membatalkan save yang tertunda. Request AI memakai AbortController + sequence guard (request terbaru menang; respons lama diabaikan).
- **Story Bible**: field 1–11; `plot` mapping (title/description/setting/narrator/openingLine/episode/about/tags/category/characters) + menyertakan `storyBible` utuh di dokumen plot, lalu `saveDoc('plot')` dan buka `/plots/new?id=`. Cast diambil dari Bible (fallback ke draft). Tombol “Tulis ulang lugas” di editor plot memakai action `rewrite`.
- **Progress**: `isFilled('review')` mengikuti `state.review`, `isFilled('bible')` mengikuti `state.bible`; `recovered` memakai `notice` (bukan error).
- **Timeout**: legacy `/api/story/auto` 60s; architect 60s (suggest/custom/review/rewrite) / 90s (bible).
- **Error**: provider cloud tanpa key & tanpa custom URL → 400; error upstream/JSON → 502 dengan detail/snippet.
- **E2E**: `scripts/e2e-architect.mjs` menjalankan suggest/custom/review/bible/rewrite/summarize/generate lewat HTTP dengan mock provider; `npm run test:e2e`.
- **Status UI**: banner loading dengan label + detik berjalan + hint setelah 45s; progress bar tipis di atas, spinner di header, dan pill “Memproses…” fixed. Kartu error dengan “Coba lagi” (`retryLast`), “Tutup”, “Lewati review”, dan fallback Story Bible lokal (`generateBibleFallback`, tanpa AI).

## 8. Alur Generate Chat

1. `pages/chat/[id].vue` → `generateReply(toHistory())` (atau regenerate ke pesan user terakhir) → `generateStream(history, onChunk, id, signal, historySummary)`.
2. `useApi.generateStream` POST `/api/prompt/generate` (same-origin) dengan prompt terstruktur + `context_size`/`max_tokens`/`temperature` + `glossary` + `historySummary` + sampling.
3. Nitro `handleGenerate` → load `plot`/`world_state`/`npcs` → `directScene()` (world tick + pilih NPC hadir) → `buildChatPrompt({...prompt, glossary, historySummary, contextSize, maxTokens, worldStateText, sceneText, npcDossiers, worldInfoState})`.
4. `providers.js` memilih adapter:
   - OpenAI-compatible (default, termasuk xai/mistral/deepseek): `/chat/completions`.
   - Native: Claude `/v1/messages`, Gemini `:streamGenerateContent`, Cohere `/v2/chat`.
5. Stream native dinormalisasi ke format OpenAI SSE (`choices[0].delta.content`) + finish reason (untuk retry `length`).
6. Frontend mem-parse `data:` + `choices[0].delta.content`; tag reasoning di-strip di akhir.
7. Simpan chat ke `documents` type `chat`; update `messages`/`count` di dokumen plot. Setelah balasan, `maybeSummarize()` memanggil `/api/chat/summarize` bila perlu dan menyimpan `chat_meta`.
8. Jika idle & auto-pulse aktif: `POST /api/world/pulse` → tick world + narasi deterministik → tambah pesan `narration` + simpan chat.
9. State dunia (`world_state`, `npcs`) disimpan **setelah upstream menerima request** (bukan sebelum), jadi provider gagal tidak memajukan world tick.

## 9. Data Model (documents)

Tabel `documents(user_handle, type, id, data JSONB, created_at, updated_at)`.

| type | isi |
| --- | --- |
| `plot` | kanonik: title, description, setting, narrator, openingLine, characters[], sourcebooks[] (judul), sourcebookIds[], episode (string), about (string), style, plugins, visibility, tags, cover, category, published, updated, released, creator, messages (count), **storyBible** + **castNetwork** (characters/relationships/factions/scenes, hasil Auto Create Plot) |
| `world_state` | id = chat id: turn, time, location, weather, arc, conflict, mood, tension, flags, consequences, timeline[], factions[], quests[], presentIds[] |
| `npcs` | id = chat id: array NPC { id,name,role,personality,motivation,secret,knowledge,goal,factionId,relationships,location,status,lastSeenTurn,memory[],entranceReason } |
| `api_key` | id = provider; data terenkripsi `{ciphertext, iv, tag, hint, label, updatedAt}`; **tidak bisa diakses via `/api/doc/*`** |
| `story` | **legacy** (dibaca fallback) |
| `chat` | array `ChatMessage[]` |
| `chat_meta` | `{title, summary, summaryUpto}` — ringkasan LLM history lama + posisi pesan |
| `sourcebook` | `{title, description, entries:[{keyword, content}]}` |
| `profile` | id `me` (nickname/id/intro/avatar/banner) |
| `post` | feed post (text, when, author, handle) |
| `snapshot`, `bookmark` | fitur chat |

- `useLibrary` memuat `plot` + `story` legacy + `sourcebook`, memetakan plot → kartu `Story`.
- `plotToDetail` memetakan plot ke `StoryDetail` (about/tags/characters/sourcebooks/episode/creator).
- Avatar/banner disimpan di MinIO dengan key `avatars/...`; dibaca sebagai data URL.

## 10. Environment & Menjalankan

`npm run dev` → UI + API di `http://127.0.0.1:3000` (default; isi `YUME_HOST=0.0.0.0` untuk LAN).
`npm run build` → `.output/server/index.mjs` (satu port).
`npm run tauri dev` → Tauri memakai dev server yang sama.
`npm run sync:core` → menyalin upstream ke `packages/st-core/vendor` (tidak menimpa `src`).
`npm test` → unit test `node:test` (30 test). `npm run test:e2e` → E2E Auto Create Plot (butuh dev server). `npm run test:ab` → A/B 10 giliran (butuh provider nyata).

Produksi:
```powershell
npm run build
node --env-file=.env .output/server/index.mjs   # PORT default 3000
```

Env yang dibaca (lihat `.env.example`):
- `PGHOST/PGPORT/PGDATABASE/PGUSER/PGPASSWORD/PGMAXCONN/PGSSL` atau `DATABASE_URL`, fallback `SILLYTAVERN_DATABASE_POSTGRES_*`.
- `REDIS_HOST/REDIS_PORT/REDIS_PASSWORD/REDIS_DB` atau `REDIS_URL`, fallback `SILLYTAVERN_DATABASE_REDIS_*`.
- `AWS_ENDPOINT/AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY/AWS_DEFAULT_REGION/AWS_BUCKET/AWS_USE_PATH_STYLE_ENDPOINT`.
- `YUME_MAX_BODY_BYTES` (25 MB), `YUME_MAX_IMAGE_BYTES` (15 MB), `YUME_ALLOW_ENV_MACROS`, `YUME_ENV_MACRO_ALLOW`, `PORT`/`HOST` (produksi), `YUME_HOST` (host dev, default `127.0.0.1`).
- Auth opsional: `YUME_API_TOKEN` (token tunggal) atau `YUME_TOKEN_USERS` (JSON `{token:user}`), `YUME_DEFAULT_USER` (fallback user). Jika auth aktif, semua `/api/*` wajib token.
- `YUME_SECRET` untuk enkripsi API key; jika kosong, app membuat `.yume-secret` (di-ignore). Jangan commit/hapus file ini jika ingin key lama tetap bisa didekripsi.
- `.env` di-ignore (`.gitignore`), `.env.example` tersedia.

Catatan operasional:
- **Stop dev server sebelum `npm run build`**, lalu restart — build menulis `.nuxt` yang sama.
- Nuxt `experimental.appManifest:false` untuk menghindari error dev `#app-manifest` (Nuxt 3.21.11).
- Di Windows, HTML dev bisa memuat aset `/_nuxt/D:/...`; URL tetap 200. Build produksi memakai URL normal.
- Dev server default bind `127.0.0.1` (aman). Untuk LAN isi `YUME_HOST=0.0.0.0`, dan sebaiknya aktifkan `YUME_API_TOKEN`/`YUME_TOKEN_USERS`.

## 11. Keamanan

- `.env` tidak di-commit; kredensial pernah tertulis → rotasi tetap disarankan.
- API key LLM: opsional disimpan **terenkripsi** di DB (`api_key`), atau hanya di memori per request. `yume_apikey` lama dihapus dari localStorage. API hanya mengembalikan `hint`, bukan plaintext; `/api/doc/*` menolak type `api_key` (403).
- Proxy BYOK: Nitro memakai `api_key` eksplisit jika ada, atau key tersimpan (`use_saved_key`) untuk provider tersebut. Default base URL: OpenAI, Anthropic, Gemini, Cohere, Mistral, xAI, DeepSeek, OpenRouter.
- Upload divalidasi (`server/utils/security.ts`): key aman, tipe gambar whitelist, magic bytes, max 15 MB, body max 25 MB.
- Macro `{{env:...}}` nonaktif default; hanya aktif dengan `YUME_ALLOW_ENV_MACROS=1` + allowlist.
- Sidecar legacy sudah dihapus total; satu-satunya backend adalah Nitro (+ desktop sidecar Node dari Tauri).
- Nitro response: `Cache-Control: no-store` (JSON), `X-Content-Type-Options: nosniff` (security headers dasar).
- **Auth multi-user**: sesi login (cookie HttpOnly) dan/atau token statis `YUME_API_TOKEN`/`YUME_TOKEN_USERS`; `YUME_REQUIRE_AUTH=1` mewajibkan login (401 tanpa sesi valid). Tanpa konfigurasi apa pun = dev lokal user `default`. Rate-limit login/register aktif.
- **Optimistic locking**: dokumen bisa disimpan dengan `expected_updated_at`; konflik → 409, mencegah last-write-wins.
- Object storage sudah di-namespace per user (`users/{handle}/…` via `scopedObjectKey`); key global lama hanya untuk user `default` (kompatibilitas data lama).

## 12. Status & Sisa Pekerjaan

Sudah selesai:
- 7 isu kritis, keamanan, inkonsistensi UI↔DB, story=plot.
- Satu port Nitro (dev & produksi teruji).
- Provider adapter + normalisasi stream.
- Context manager inti (token budget/trimming/WI budget) + UI settings & usage.
- World-driven engine: world state, timeline, factions, quest, NPC registry + memory, presence emergent, auto pulse.
- NPC tidak dipilih user; hadir berdasarkan lokasi/goal/relasi/cooldown/chance.
- BYOK: API key terenkripsi di DB + proxy OpenAI-compatible/Anthropic, preset provider, status key tersimpan.
- Pulse narration via LLM + fallback deterministik.
- Auto state update: parse narasi/response menjadi relasi, faksi, quest, NPC, timeline, consequence.
- Model Settings global di `/me/settings` (bukan hanya chat) + upload foto 15 MB.
- Router model loader (`/api/models/list`) + provider connection test saat Save.
- Preset NSFW Ready (blok prompt paling atas).
- Auto Create Plot: wizard 8 stage, suggestion cards (accept/modify/combine/regenerate/ignore/custom/skip), draft persistence, stale-stage flags, consistency review, Story Bible → plot; cast network multi-karakter (relationship directional, faksi, scene, autonomi, knowledge).
- Story Architect memakai prompt/context engine yang sama + parsing tahan output terpotong; endpoint `/api/story/architect` (legacy `/api/story/auto` tetap ada).
- Ringkasan LLM history lama (`/api/chat/summarize` + blok `memory` + `chat_meta`).
- Breakdown token per komponen (`context.breakdown`) + UI.
- Glosarium end-to-end (blok `glossary`, UI chat + Model Settings, aturan director).
- Render chat terpisah narasi/dialog/aksi/user (`chat-render.js` + `MessageBlock.vue`) + avatar karakter.
- Rewrite Story Bible lama ke gaya lugas (`action: rewrite`).
- Alliances/rivalries faksi memengaruhi simulasi.
- Optimistic locking dokumen + `getDocWithMeta`.
- Auth/tenant isolation opsional (`YUME_API_TOKEN`/`YUME_TOKEN_USERS`).
- Race guard Auto Create Plot (AbortController + sequence).
- Unit test: `npm test` selalu selesai (179 pass + 2 skipped; `--test-timeout=120000`) + `npm run test:db` untuk suite integrasi Postgres (`tests/db.integration.test.mjs`, skip aman tanpa DB) + E2E Auto Create Plot/summarize/generate + skrip A/B 10 giliran.

Belum:
- Vector/RAG memory dan itemized-prompt UI.
- A/B 10 giliran nyata belum dijalankan (butuh provider/LM Studio); skrip tersedia.
- Tauri produksi menjalankan Nitro sebagai sidecar — **sudah diimplementasikan** (`src-tauri/src/lib.rs` spawn Node + `.output/server/index.mjs` di port dinamis). Build installer penuh masih butuh linker OS (`link.exe`/`dlltool`) yang belum terpasang — langkah di `src-tauri/README.md`.
- Lint/typecheck formal: `nuxt typecheck` masih gagal karena `@types/node` tidak terpasang (bukan dari kode fitur).
- Object storage **sudah** di-namespace per user (`users/{handle}/…`).
- (sudah selesai) Mock demo dihapus total: `useMockData.ts` dibuang, tipe domain pindah ke `utils/types.ts`; feed hanya menampilkan postingan DB; statistik peserta karangan dan wallet Pieces fiktif dihapus.

## 13. Referensi Engine SillyTavern (untuk port lanjutan)

- Token budget: `public/scripts/openai.js:3917` (`ChatCompletion`), `:3982` (`setTokenBudget`), `:4083` (`canAfford`), `:4210` (`reserveBudget`), `:3492` (`TokenBudgetExceededError`).
- Pengisian prompt: `openai.js:1185` (`populateChatCompletion`), `:885` (`populateChatHistory`), `:1542` (`prepareOpenAIMessages`).
- Tokenizer: `public/scripts/tokenizers.js:443` (`getTokenCountAsync`), `:846` (`countTokensOpenAIAsync`); server `src/endpoints/tokenizers.js`, model `src/tokenizers/*`.
- Context per model: `openai.js:5088` (`getMaxContextOpenAI`), `max_context_unlocked`.
- Prompt/token accounting: `PromptManager.js:365,434,1583`; `itemized-prompts.js:181`.
- WI budget: `world-info.js:4736` (`world_info_budget * maxContext / 100`), cap `:4738`.
- Memory/summary: `extensions/memory/index.js:541` (`summarizeChat`), `:565` (`getSummaryPromptForNow`).
- Vector/RAG: `extensions/vectors/index.js` (`rearrangeChat`, `summarizeExtra/Main`); prompt `vectorsMemory`, `vectorsDataBank`, `smartContext` (`openai.js:1286`).
- Token counter UI: `extensions/token-counter/index.js`.

## 14. Bukti Verifikasi Terakhir

- Cek statis 2026-12-03: versi build Nuxt 3.21.11, Vite 7.3.8, nitropack 2.14.0, Vue 3.5.46, `@nuxtjs/tailwindcss` 6.14.0; 18 endpoint API, 10 composable, 14 komponen, 16 route halaman; artefak `.tmp-tw*` sudah bersih.
- `npm run build` sukses 2026-12-02 (client + Nitro node-server) setelah Auto Create Plot + story architect.
- `/version` → `db:true, objectStore:true`; hanya port `3000` listen.
- CRUD plot (`save/list/load/delete`) → 200.
- Context: 30 pesan, context 512/max 64 → `keptMessages:5`, `droppedMessages:25`, `usedTokens:417`.
- Nitro generate vs mock upstream: 30 pesan → upstream menerima 6 history + 2 base; header `X-Yume-Context` terisi; stream 200.
- Provider Claude via mock: URL `/v1/messages`, system terkirim, stream ternormalisasi.
- World info `{keyword}` & `{key}` keduanya terpilih.
- Chat: narration/episode sekarang ikut ke prompt; character description/scenario dari plot dikirim.
- World pulse: 2x tick menghasilkan narration + timeline + factions + quest; NPC pool 6, present berganti; state tersimpan di `world_state`/`npcs`.
- Generate dengan world state: upstream menerima block `Active conflict`, `Factions:`, `Active quest:`, dan dossier `physically present`; header `X-Yume-World` terisi.
- Lokasi tetap `the Rusty Anchor inn` setelah parsing user (bug lokasi "silence..." sudah diperbaiki); quest title memakai `plot.title`.
- BYOK: save key `openai` → `hint sk-…1234`; list hanya hint; generate tanpa `api_key` mengirim `Authorization: Bearer sk-test-1234` ke upstream; delete key → list kosong. Default URL OpenAI `https://api.openai.com/v1/chat/completions`, Anthropic `https://api.anthropic.com/v1/messages`.
- LLM pulse vs mock: narasi + `<state>` → `narration` bersih (tanpa `<state>`), relasi NPC jadi `wary`, quest stage maju, timeline bertambah, `source:"llm"`.
- Auto update vs mock: JSON `{relationships,quests,timeline}` → `ok:true`, quest stage maju ke `Confront the source`, timeline `A bell answers from below.` ditambahkan.
- Model Settings page + 15 MB upload ter-build sukses.
- Router models: mock `/models` → 3 model router (`anthropic/claude-3.5-sonnet`, `google/gemini-2.0-flash`, `deepseek/deepseek-chat`) tampil lewat `/api/models/list`.
- Provider test: mock upstream → `/api/provider/test` `{ok:true,text:"OK"}`.
- Build sukses; `/me/settings` 200; DB true.
- AI Story Wizard vs mock: stage `ideas` → 2 ide; stage `draft` → draft lengkap (setting/backstory/karakter/episode/tags); `/story/auto` 200.
- `buildStoryWizardPrompt` + `/api/story/auto` vs mock OpenAI: ideas → 2 ide (contextSize 512 → maxTokens 256, `keptMessages:1`, header `X-Yume-Context`); draft → `Lonceng Tenggelam` / Story Chat / 1 karakter (contextSize 8192 → budget 6792); prompt system/user & `max_tokens`/`temperature` sesuai stage.
- Story Wizard error/parsing vs mock: variasi `ideas`, `stories`, object-map, content array, dan prose+fence semuanya 200; upstream 401 → 502 `"AI tidak mengembalikan jawaban: upstream error 401: ..."`; provider cloud tanpa key & tanpa custom URL → 400 dengan pesan API key (detail tidak lagi ditelan).
- Story Architect (2026-12-02) vs mock: `suggest` description/characters/backstory/plot → 3 saran + payload; `custom` core → data + notes; `review` → issues; `bible` → bible + plot; respons saran terpotong → 200 dengan saran utuh + `recovered:true`; upstream 401 → 502 detail.
- Auto Create Plot: `npm run build` final sukses; halaman `/story/auto` 200; draft localStorage, stale flags, review, dan simpan Story Bible → `saveDoc('plot')` ter-wire.
- Bug "AI tidak mengembalikan ide yang valid": respons JSON terpotong `max_tokens` kini dipulihkan (`repairTruncatedJson`). Uji mock: ide terpotong persis seperti laporan user → 200 dengan ide utuh.
- Audit/perbaikan 2026-12-02: progress review/bible ikut `state.review`/`state.bible`; `recovered` jadi notice kuning (bukan error); reset membatalkan save timer; plot menyimpan `storyBible` + cast dari bible; editor karakter bible lengkap; timeout per action ditambahkan.
- Anti-truncation 2026-12-02: suggest/custom 2600 token, bible 4200, stage characters memakai substage (`character`/`relationship`/`faction`/`scene`/`ensemble`); retry otomatis saat `finish_reason:length`; context dirapikan lewat `compactContext` (bukan potong JSON). Uji context 2048 + data besar → `maxTokens:1024`, `compacted:true`, 3 saran `hasPayload:true`; context 8192 + data kecil → `maxTokens:2600`, `compacted:false`.
- Multi-character 2026-12-02 vs mock: substage character/relationship/faction/scene/ensemble → 200 dengan `kind` + payload sesuai; merge Bible mempertahankan role approved (`Arun:protagonist`) dan `hiddenFeelings`, serta dedupe relasi/faksi/scene (2 karakter, 1 relasi, 1 faksi, 1 scene).
- Status UI Auto Create Plot: banner loading (label, elapsed, hint 45s), progress bar atas + spinner header + pill fixed, kartu error + retry, tombol lewati review, dan Story Bible fallback lokal; server slow 4s → 200, provider 500 → 502 cepat dengan detail.
- Konfirmasi 2026-12-03: semua `confirm()` native diganti `confirmDialog()` + `AppConfirm` (modal bertema, tombol Hapus/Batal, Escape, backdrop). Dipakai di ChatDrawer, plots, sourcebooks, dan Auto Create Plot.
- Persona 2026-12-03: `buildChatPrompt({personaDescription})` menghasilkan system `Persona: …`; chat memuat profil saat mount dan mengisi `opts.userName`/`opts.personaDescription`; `loadBlocks` menambahkan blok `persona` untuk draft blok lama; field Introduction/Persona max 600.
- Anti-repetisi/context 2026-12-03: blok `director` (role boundary + anti-repeat + no re-narrate) ditambahkan dan migrasi blok lama; history window 24 pesan; `scenario` hanya narrator; `world.conflict` ringkas dari `description`. Uji prompt-manager: macro `{{user}}`/`{{char}}` ter-expand; uji world: `about` tidak diulang di `worldText`; chat page 200.
- Persona terstruktur 2026-12-03: `composePersona` (role/appearance/personality/background/goals/speech/knowledge/relationships/state, clamp 1200) → chat prompt; world `player.persona` + skor presence; Auto Create Plot `context.userPersona`.
- Cast runtime 2026-12-03: uji `directScene` dengan cast 3 karakter + 1 faksi + scene plan → pool NPC = Arun/Bima/Mira (bukan acak), faction = Harbor Watch, present = Arun+Bima, Mira absent, dossier memuat relasi hidden + knowledge; `world.player` menyimpan nama/persona. Build sukses; `/chat/test`, `/me/edit`, `/story/auto` 200.
- Sampling 2026-12-03: uji payload provider — openai auto → `top_p`/`stop`/`frequency_penalty`/`presence_penalty`; openai-compatible auto → tanpa freq/pres; mode llama → `repeat_penalty`; vLLM → `repetition_penalty`; Claude → `top_p`/`stop_sequences`; Gemini → `generationConfig.topP`/`stopSequences`. Persona Edit Profile disederhanakan menjadi satu textarea; `/me/settings` 200.
- Karakter ringkas 2026-12-03: `normalizeCharacter` memigrasikan personality/background/goals dll ke satu `description`; uji legacy → `description: "Personality: ceria..."`; runtime `directScene` memakai `description` sebagai personality dan tetap menghormati scene present/absent. UI CastNetworkEditor + Bible tinggal name/role/status/description.
- Chat rendering 2026-12-03: `parseMessageSegments` + `MessageBlock` (narasi full-width, karakter bubble dengan aksi italic/dialog normal, user kanan + nama/avatar). Build sukses; `/chat/test`, `/story/auto`, `/me/edit` 200.
- Small fixes 2026-12-03: grouping nama speaker beruntun; inline markdown bold/italic/code; `isSamplingFieldError` + retry tanpa sampling untuk 400 unknown field.
- Gaya bahasa 2026-12-03: prompt `story-architect.js` + legacy `story-wizard.js` memakai aturan bahasa input dan bahasa lugas (tanpa metafora/“fade to black”); konten lama perlu regenerate agar berubah.
- Retry `finish_reason:length` vs mock: respons pertama terpotong → panggilan kedua `maxTokens` 4096 → hasil lengkap `recovered:false`; jika selalu terpotong → tetap `recovered:true` (2 panggilan). Review dengan output kosong + `finish_reason:length` juga di-retry (1600→3000/boost); jika tetap kosong → 502 dengan hint “model kehabisan token…”.
- Saran tanpa payload → `hasPayload:false` (tombol Pakai nonaktif); review issue stage di luar 6 stage cerita → fallback `plot`.
- First message 2026-12-04:
  - Endpoint `POST /api/story/opening` (`buildOpeningMessages`) menghasilkan JSON `{narration, dialogue}`: narasi 2–4 kalimat grounded + dialog karakter 1–3 baris dalam tanda kutip.
  - Chat baru tanpa `firstMessage`/episode/openingLine otomatis memanggil endpoint ini; hasilnya masuk sebagai pesan `narration` + `character` dan langsung disimpan. Ada tombol “Buat first message” di empty state.
  - Auto Create Plot punya tombol “Generate first message (narasi + karakter)” di Story Bible; hasil disimpan sebagai `plot.firstMessage = {narration, dialogue}` (+ `openingLine`/`episode` untuk kompatibilitas).
  - Story detail memakai `firstMessage` untuk bagian Episode; chat memprioritaskan `doc.firstMessage` sebelum `episode`/`openingLine`.
  - Render karakter: teks non-kutip kembali menjadi `action`/narasi italic; dialog wajib dikutip. `DIRECTOR_PROMPT` menambahkan aturan format kutip agar narasi dan dialog terpisah.
- Realtime chat fix 2026-12-04:
  - Bug “harus refresh agar pesan muncul”: `generateReply` membuat `reply` sebagai object mentah lalu memutasi `reply.text` saat streaming. Object mentah yang di-push ke `ref([])` tidak memicu render. Sekarang `reply = reactive<ChatMessage>(...)`; dibuktikan dengan test Vue (`raw` tidak trigger, `reactive` trigger).
  - Error model tidak tersedia (`model ... unavailable/not found`) diberi pesan actionable: pilih model lain di Model Settings.
- Provider UX 2026-12-04:
  - Tombol quick-provider “openai-compatible” di composer chat dihapus; provider hanya diatur di settings chat/Model Settings.
  - `generateStream` menormalkan error provider (termasuk `detail` berisi JSON bertingkat) menjadi pesan `message`, bukan dump JSON mentah.
  - Error transien (`429`, `5xx`, `upstream_error`, “temporary error”, “try again”, timeout/overloaded) di-retry hingga 3 kali dengan backoff 1.2s/2.4s; 503 Nitro rebuild juga tertangani.
- Anti-repetition 2026-12-04 (revisi):
  - Contoh konkret dihapus dari `DIRECTOR_PROMPT` (menyebut “tas/sepatu/celemek” justru mempriming token itu). Diganti aturan positif: variasikan jenis beat pembuka (dialog, sensory detail, aksi karakter lain, sensasi fisik, detail objek).
  - `repetitionHint` tidak lagi mengutip pembuka lama ke prompt; hanya instruksi positif `OPENING VARIATION`.
  - Setiap generate mendapat `openingDirective` acak (dialog/sensory/aksi karakter lain/sensasi/objek/jawaban langsung) yang disuntik sebagai system `OPENING BEAT (required)`.
  - `dedupeHistory()` memangkas kalimat pembuka assistant lama yang nyaris sama (bukan membuang seluruh pesan) agar pola tidak mengunci konteks.
  - Deteksi pasca-generasi: `hasRepeatedOpening()` membandingkan 5 kata pertama dengan 5 balasan terakhir; chat melakukan reroll hingga 3 percobaan dengan direktif pembuka berbeda.
  - Sampling saat repetisi: temperature minimal 0.9 (maks 1.1), frequency 0.3–0.5, presence 0.1–0.3, `min_p: 0.05`; fallback sampling otomatis bila provider menolak field.
  - `worldText` menegaskan scene sudah berjalan dan aksi selesai adalah fakta, bukan untuk diceritakan ulang.
  - Tombol “Bersihkan balasan berulang di chat ini” di settings chat menghapus balasan assistant lama yang pembukanya nyaris sama (user/narasi tidak disentuh), lalu menyimpan chat.
- Live chat & dinamika cerita 2026-12-04:
  - `app.vue`: `<NuxtPage :key="$route.fullPath" />` — pindah `/chat/a` → `/chat/b` (atau plot id via query) langsung remount, tidak perlu refresh.
  - `useApi` punya `chatRevision` (naik saat saveChat/saveChatMeta/deleteChat). `pages/chats.vue` reload saat revisi berubah, saat window focus/visibility, dan polling 5 detik; drawer history chat juga watch revisi.
  - `dynamicSampling()` di `scene-director.js`: temperature/top_p/frequency/presence digeser halus (±~0.1) mengikuti tension, konflik, mood. Nilai user tetap jangkar; tidak ada penurunan paksa. Server memakai sampling ini untuk generate dan pulse; nilainya dikirim di `X-Yume-Sampling` + `compact.sampling` dan ditampilkan di settings chat.
  - `worldAuto` default aktif (kecuali disimpan `0`); pulse berjalan selama ada plot/cast/konflik (bukan hanya saat NPC disebut), dengan prompt ambient calm bila tidak ada konflik.
  - Story detail: disclaimer default/field `plot.disclaimer` tampil; avatar karakter di-hydrate dari object storage (bukan hanya gradient), dan editor plot punya field “Disclaimer / Content Warning”.
- Grounding world & narator 2026-12-04:
  - `scene-director.js`: `groundWorld` + `ensurePool` tidak lagi mengarang NPC/faksi/quest tanpa cast/plot; `composeNarration` kosong; entrance NPC tidak dramatis; quest hanya dari `plot.quests`; timeline hanya `type:'model'`; beat tanpa konflik = “stay with the current conversation”.
  - `parseStateBlock(text)` tidak lagi mem-parse seluruh teks sebagai JSON; hanya blok `<state>`. `world/update` memakai `parseStateBlock(text, true)` karena memang JSON murni. `trimNarration` memotong narasi ke ≤4 kalimat/600 karakter.
  - `/api/world/pulse`: gate `hasGroundedScene` (konflik/quest/NPC disebut) → `{narration:'',source:'idle'}`; max token 300–700 (default 550); temperature 0.1–0.65 (default 0.45); narasi di-`trimNarration(stripStateBlock(...))`.
  - `llm.ts` narrator: 1–2 kalimat (<60 kata), bahasa mengikuti turn terakhir, tidak memajukan waktu/faksi/quest, tidak mengarang nama, state block opsional.
  - `pages/chat/[id].vue`: `toHistory()` dan slice `worldUpdate`/`maybeSummarize` membuang `narration`, jadi teks world-pulse tidak pernah menjadi ucapan karakter.
  - `prompt-builder.js`: section world (1800 char), scene (700), NPC (2200) di-cap dengan penanda truncation agar history chat tetap masuk budget.
  - Verifikasi: `npm test` 47 pass; E2E idle pulse `{narration:'',source:'idle'}`; halaman 200.
- Foto karakter + balasan kosong 2026-12-04:
  - `CastNetworkEditor.vue` dan `pages/plots/new.vue` sekarang punya upload foto nyata (klik → file picker → MinIO → `characters[].avatar`), preview, ganti/hapus; `story-cast.js` mempertahankan `avatar` saat normalize/merge.
  - `generateReply` retry sekali bila stream kosong; error SSE (`{error}`/`{detail}`) dilempar ke UI, jadi tidak lagi muncul `(kosong)` tanpa penjelasan.
  - Error Vite `migratePromptBlocks has already been declared` dan `PLOT_LISTS is not defined` berasal dari cache HMR/Vite lama, bukan deklarasi ganda di source (`grep` hanya menemukan satu deklarasi; `story-stages.js` memakai `LEGACY_PLOT_LISTS`). Solusi: stop dev, hapus `.nuxt`/`node_modules/.vite`/`.cache`, restart. Setelah restart tidak ada error.
  - Dev server di-restart dengan `.nuxt`/Vite cache bersih; `/version`, `/plots/new`, `/story/auto`, `/chat/test` → 200.
  - `npm test` → 32 pass; `npm run test:e2e` → OK; smoke object storage put/get/delete avatar → OK.
- Implementasi 2026-12-04:
  - `npm test` → 30 test pass (chat render, prompt blocks, prompt builder, context, provider, scene director, story architect).
  - `npm run test:e2e` → OK: suggest/custom/review/bible/rewrite/summarize/generate dengan mock provider; verifikasi glossary + `historySummary` benar-benar sampai ke upstream dan `X-Yume-Context.breakdown` berisi `glossary`/`memory`/`history`.
  - Optimistic locking via API: save versi 1 → save versi 2 dengan `expected_updated_at` lama → **409**; `getDocWithMeta` mengembalikan `{data,updatedAt}`.
  - Ringkasan: `/api/chat/summarize` mengembalikan `{summary,upto}`; prompt builder menyuntik ringkasan sekali, dan tidak menyuntik jika blok `memory` dinonaktifkan.
  - Render chat: dialog berkutip terdeteksi sebagai `speech`, aksi `*...*` sebagai `action`, teks karakter tidak lagi dipaksa italic.
  - Prompt-blocks: migrasi blok lama menambahkan `glossary`/`memory` dan idempoten.
  - Provider: normalizer native melaporkan finish reason (`max_tokens` → `length`), fallback sampling juga untuk 422.
  - Smoke test dev server: `/version`, `/chat/test`, `/plots/new`, `/me/settings`, `/story/auto` → 200.
  - Catatan: build produksi belum dijalankan ulang karena dev server aktif; `nuxt typecheck` masih gagal karena `@types/node` tidak terpasang (error lama).

## 15. Catatan Lisensi

Kode turunan SillyTavern tetap **AGPL-3.0**. Bagian yang diport (ChatCompletion/token budgeting) mengikuti lisensi tersebut; jangan dipakai untuk produk closed-source.
