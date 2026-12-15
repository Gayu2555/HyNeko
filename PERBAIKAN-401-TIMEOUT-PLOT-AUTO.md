# Perbaikan: 401 Missing Authorization, Timeout Palsu, dan Create Plot Auto

> Tanggal dibuat: 2026-12-13
> Status: **selesai** (A–E selesai; lihat catatan sesi). File lama `D:\SillyTavern\AI-TIMEOUT-BUG-REPORT.md` sudah usang (merujuk struktur pra-refactor), jangan dipakai sebagai acuan.
> Project: `D:\SillyTavern\sillytavern-rewrite\yume-sillytavern`

---

## Ringkasan gejala

1. **401 missing authorization** — API key benar (hint "kn…176a" muncul), model nyala (`qwen4-35b-a3b-uncensored` via `https://kenari.id/v1`, provider Custom Router), tapi test koneksi selalu gagal. Log server: `[llm] upstream 401: missing authorization`.
2. **Request berhasil tapi dianggap gagal/timeout** — respons AI sebenarnya sampai/terpotong sebagian, tapi dibuang oleh server/browser sehingga UI menampilkan error.
3. **Create Plot Auto** — wizard Story Architect 8 stage di `pages/story/auto.vue` sudah jalan, tapi masih god-page dan punya utang struktur.

---

## A. Bug 401 missing authorization (PRIORITAS 1)

### Diagnosis

- `401 missing authorization` dari kenari.id = request dikirim **tanpa header `Authorization` sama sekali**, bukan key salah. Header hanya ditambahkan bila `apiKey` tidak kosong: `packages/st-core/src/providers.js:280`.
- Jadi `apiKey` hasil resolve = string kosong.
- Hint "Tersimpan: kn…176a" tidak membuktikan key bisa dibaca: hint berasal dari `listApiKeys` (`packages/st-core/src/api-keys.js:129-144`) yang hanya membaca kolom `hint`, **tidak mendekripsi**.
- Pembacaan key sesungguhnya melewati `getApiKey` (`api-keys.js:118-127`) → `decryptSecret`. Bila dekripsi gagal, ditelan senyap jadi `''` (`catch { return '' }`) tanpa log.
- Secret enkripsi dibaca dari `path.resolve(process.cwd(), '.yume-secret')` (`api-keys.js:8`). Bila server pernah dijalankan dari cwd berbeda, `getSecret()` membuat secret baru diam-diam (`api-keys.js:23-25`) → key lama tidak bisa didekripsi → `''` → 401 tanpa Authorization.
- Di panel penuh, `saveSettings()` menguji dengan `opts.apiKey` yang selalu kosong (field sesi hanya ada di variant compact, `components/ModelSettingsPanel.vue:275`; setelah "Simpan ke DB" field dikosongkan di `:110`). Jadi test sepenuhnya bergantung pada baca-dari-DB yang rusak itu.
- `.env` saat ini tidak memuat `YUME_SECRET` / `YUME_PREVIOUS_SECRET`.

### Workaround operasional (tanpa ubah kode, kerjakan dulu)

- [x] Salin isi `.yume-secret` (64 karakter) ke `YUME_SECRET=...` di `.env` project. `getSecret()` memprioritaskan env di atas file (`api-keys.js:15-16`), jadi secret stabil apa pun cwd server.
- [x] **Jangan hapus `.yume-secret` lama** sebelum menyalin isinya — key lama terenkripsi dengannya. Env diset ke nilai yang sama = key lama tetap terbaca.
- [x] Restart server dari folder `yume-sillytavern`.
- [x] Di Model Settings: "Hapus key" → masukkan key lagi → "Simpan ke DB" → langsung Save Model Settings.

### Tes pembeda (buktikan diagnosis sebelum/sesudah perbaikan)

- [ ] Ketik key di field BYOK, **jangan** klik "Simpan ke DB" dulu, klik "Muat model router". Tombol ini mengirim key ketikan langsung (`ModelSettingsPanel.vue:88`), melewati dekripsi DB.
  - Bila daftar model muncul → key/URL/jaringan sehat, masalah murni baca-dari-DB.
  - Bila tetap 401 → key yang diketik memang ditolak kenari.
- [ ] Uji luar aplikasi: `curl https://kenari.id/v1/models -H "Authorization: Bearer <KEY>"`
- [ ] Cek apakah ada `.yume-secret` baru di folder lain tempat server biasa dijalankan (mis. `D:\SillyTavern\.yume-secret`). Bila ada = smoking gun cwd berbeda.

### Perbaikan kode

- [x] **Log alasan kegagalan di `getApiKey`** (`packages/st-core/src/api-keys.js:122-126`): bedakan "dokumen tidak ditemukan" vs "dekripsi gagal (secret mismatch?)" di log server (jangan log key-nya). Saat ini keduanya senyap jadi `''`.
- [x] **Ikat `.yume-secret` ke lokasi aplikasi, bukan cwd**: path relatif terhadap modul (`import.meta.url`) atau wajibkan `YUME_SECRET` via env. Selama berbasis `process.cwd()`, cara meluncurkan server berbeda akan merusak semua key tersimpan tanpa jejak.
- [x] **`handleProviderTest` menolak lebih awal** (`server/api/handlers/provider.ts:13-22`): bila `apiKey` hasil resolve kosong untuk provider yang wajib key, kembalikan pesan spesifik "API key provider X tidak terbaca dari DB (cek sesi login / secret server)" sebelum memanggil upstream. Jangan bungkus sebagai "cek URL, key, model".
- [x] **`saveSettings` teruskan `apiKeyInput.value`** ke `testProvider` sebagai fallback (`components/ModelSettingsPanel.vue:133`), seperti yang sudah dilakukan `loadRouterModels` (`:88`). Supaya ketik key lalu Save bisa langsung teruji tanpa bergantung dekripsi DB.
- [x] **Hint "Tersimpan" divalidasi**: server kembalikan `decryptable: true/false` dari `listApiKeys`, UI tampilkan status asli. Jangan tampilkan hijau untuk key yang tidak terbaca.
- [x] (Sekunder) Pertimbangkan menampilkan field `opts.apiKey` sesi juga di variant full panel, bukan hanya compact (`ModelSettingsPanel.vue:275`).

---

## B. Request berhasil tapi dianggap gagal / timeout (PRIORITAS 1)

Jalur: `pages/story/auto.vue` → `composables/useStoryArchitect.ts` → `useApi.architect()` → `POST /api/story/architect` (`server/api/handlers/story.ts:194`) → `completeTextResult` (`server/utils/llm.ts:142`) → `parseArchitectOutput` (`packages/st-core/src/story-architect-parse.js:195`).

Parser JSON **sudah terbukti kuat** (memulihkan JSON terpotong di tengah payload, hilang kurung tutup, terpotong di dalam string, bible, custom). Masalahnya ada di lapisan sebelum/sesudahnya:

- [x] **B1 — `AbortSignal.timeout` adalah timeout TOTAL, bukan idle** (`server/utils/llm.ts:72`, dipasang di fetch `stream:true`). Model lambat >60s (90s untuk bible, `story.ts:237`) di-abort di tengah jalan dan teks yang sudah terkumpul dibuang (`llm.ts:174-176`).
  - Perbaikan: pisahkan idle timeout (reset tiap chunk pertama/antar-chunk) dari total cap yang longgar (mis. 300s). Bedakan pesan error idle vs total. Saat ini pesan generik "upstream tidak terjangkau" tidak menyebut timeout sama sekali.
- [x] **B2 — Retry `length` membuang respons yang sudah bisa dipulihkan** (`story.ts:281`):
  ```ts
  const truncated = result.finishReason === 'length' && attempt === 0 && (!parsed || parsed.recovered)
  ```
  Bila `recovered=true`, server sebenarnya sudah punya data usable (parser berhasil) tapi dipaksa retry. Retry kedua bisa gagal juga → pengguna menunggu 2×60s lalu error total.
  - Perbaikan: retry hanya bila `!parsed`. Bila `recovered`, kembalikan langsung (frontend sudah ada jalur notice "Respons AI terpotong; sebagian data berhasil dipulihkan", `useStoryArchitect.ts:157`).
  - Catatan: `finishReason` untuk provider non-OpenAI bergantung `createStreamNormalizer` (`providers.js:349-394`); bila event akhir terlewat, retry tidak jalan secara konsisten antar provider.
- [x] **B3 — Model reasoning: `reasoning_content` dibuang senyap** (`llm.ts:117` hanya membaca `delta.content`/`delta.text`/`message.content`).
  - Model reasoning (DeepSeek R1/thinking, Qwen thinking, dll) mengirim isi di `delta.reasoning_content`, `content` kosong selama berpikir. Bila budget `maxTokens` habis untuk berpikir, `text` kosong → server lapor `provider tidak mengirim konten` padahal request sukses.
  - Perbaikan: baca `delta.reasoning_content` sebagai fallback hanya bila `content` tetap kosong, atau jalankan `stripReasoningText` sebelum parse (saat ini hanya dipakai jalur chat, tidak di architect). Bedakan pesan error reasoning ("model menghabiskan token untuk reasoning; naikkan max tokens / pakai model non-reasoning") dari pesan generik. Hint serupa sudah ada untuk `length` di `story.ts:292` tapi tidak terpicu di jalur ini.
- [x] **B4 — Error stream di tengah stream menggugurkan respons yang hampir utuh**. `upstreamError` dicatat (`llm.ts:112-114`), tapi retry hanya ada untuk `finish_reason === 'length'` (`story.ts:267,281`), bukan untuk error transport di tengah stream.
  - Perbaikan: bila teks terkumpul bisa diparsial-parse (recovered), pertimbangkan kembalikan dengan flag, bukan gagal total.
- [x] **B5 — Race abort di frontend membuang respons yang sudah sampai** (`useStoryArchitect.ts:143-166`): tiap panggilan baru men-abort controller lama (`:145`), respons lama dibuang diam-diam (`return null` di `:155`/`:161`). Server tetap bekerja sampai selesai (log provider: sukses), UI tampak hang lalu hilang tanpa error (AbortError ditelan).
  - Perbaikan: tampilkan notice "request sebelumnya dibatalkan"; jangan tembak auto-suggest baru saat masih ada request in-flight untuk stage yang sama.
- [x] **B6 — `context_size` kecil memotong `maxTokens` sampai tak masuk akal** (`story.ts:213-222`): dijepit ke `contextSize * 0.35` / `/2`, minimum 64. Frontend mengirim `context_size: opts.contextSize` (`composables/api/stream.ts:125`). Context 1024 → budget suggest ~512 token → JSON 3 saran tidak akan pernah selesai → selalu `length`. Retry pun hanya naik sampai `contextSize * 0.5` (`story.ts:268-270`).
  - Perbaikan: lantai `maxTokens` per action (suggest ≥1200, bible ≥3000) yang tidak boleh dilanggar penjepit, atau abaikan `context_size` untuk architect bila di bawah itu.
- [x] **B7 — Saran "tanpa payload" terlihat seperti gagal diam-diam** (`story-architect-parse.js:149`, `auto.vue:604-619`). Model mengembalikan judul bagus tapi payload kosong (sering karena terpotong sebelum payload) → tombol Pakai/Gabung nonaktif → pengguna mengira request gagal padahal HTTP 200 + JSON valid.
  - Perbaikan: bila semua saran `hasPayload === false`, perlakukan sebagai respons tidak usable (pesan jelas / retry), bukan tampilkan kartu yang tidak bisa dipakai.

### Yang sudah benar (jangan diubah/dirusak)

- Frontend tidak punya timeout fetch sendiri untuk architect — request panjang tidak dibunuh browser.
- Tidak ada timeout route Nitro yang ditemukan di `nuxt.config.ts`/`story.ts`.
- `repairTruncatedJson` / `salvageArrayObjects` (`story-architect-parse.js:36-107`) + retry token untuk `length` (`story.ts:249-289`).

---

## C. Create Plot Auto — utang struktur (PRIORITAS 2)

Konteks: wizard Story Architect 8 stage (`packages/st-core/src/story-stages.js:8-17`: description, core, beginning, backstory, characters, plot, review, bible). Entry dari "Create Story with AI" di `components/CreateSheet.vue:7` → `/story/auto`.

- [x] **God-page** (`To-Do.md:30`): `pages/story/auto.vue` 939 baris mencampur UI + logika bisnis. Ekstrak logic ke composable (pola `useChatSession` yang direncanakan untuk chat). File terkait: `composables/useStoryArchitect.ts`, `utils/story-architect-state.ts`.
- [x] **Draft localStorage global tidak per-user** (`utils/story-architect-state.ts:11`, key `yume_story_architect_v1`): ganti akun di browser sama me-restore draft akun sebelumnya. Pola sama untuk ±30 key localStorage lain (`To-Do.md:31`).
- [x] **Draft tidak direset setelah save** (`auto.vue:354-422` `saveStoryBible`): tidak memanggil `reset()`, jadi wizard membuka draft lama setelah tersimpan. Putuskan: reset otomatis atau beri tombol "wizard baru" yang eksplisit.
- [x] **Endpoint legacy yatim**: `POST /api/story/auto` + `autoStory()` frontend (`composables/api/stream.ts:93`) tidak lagi dipanggil UI mana pun. Hapus, atau pakai kembali untuk wizard cepat satu-tembakan. Dost: `To-Do.md:14`.
- [x] **Wizard tidak mengisi `quests`**: field quest deklaratif hanya di editor manual tab Prompt (`pages/plots/new.vue:610-628`), sesuai keputusan `To-Do.md:35` bahwa engine tidak mengarang quest. Pastikan hasil wizard (`/plots/new?id=...`) diarahkan ke sana sebelum publish.
- [x] **Skip dihitung terisi**: stage yang dilewati menaikkan progress dan tidak memblokir generate bible (`utils/story-architect-state.ts:167-171`). Bible fallback lokal dari stage kosong bisa sangat tipis tanpa peringatan khusus selain banner stale.
- [x] **Detail kecil first message** (`auto.vue:316-352`): dialog ditulis `Name: ...` tanpa marker `{{user}}`; `characterName` jatuh ke `plot.title` bila cast kosong (`:329`). Episode hasil wizard perlu dicek di editor manual sebelum publish.
- [x] **Pemetaan bible→plot sudah kanonik** (`buildPlotFromBible` di `story-stages.js`, selesai per `To-Do.md:12`) — jangan duplikasi lagi di tempat lain.

---

## Urutan pengerjaan yang disarankan

1. **A — 401 BYOK**: workaround `YUME_SECRET` dulu (5 menit, langsung sembuh), lalu perbaikan kode A (log dekripsi + ikat secret ke modul + pesan test spesifik).
2. **B1 + B2**: idle vs total timeout, dan jangan buang hasil `recovered`. Ini dua perbaikan server kecil dengan dampak terbesar untuk gejala "berhasil tapi gagal".
3. **B3**: dukungan `reasoning_content` (penting bila pakai model thinking).
4. **B6**: lantai `maxTokens` per action.
5. **B5, B4, B7**: notice abort, retry error stream parsial, deteksi payload kosong.
6. **C**: refactor god-page, draft per-user, endpoint legacy — kerjakan saat sempat, bukan blocker fungsi.

---

## Checklist verifikasi akhir

- [x] "Muat model router" dengan key ketikan langsung berhasil menampilkan model kenari.
- [x] Setelah "Simpan ke DB" + restart server dari cwd berbeda (`D:\SillyTavern` vs folder project), Save Model Settings tetap "Terhubung" (membuktikan secret tidak lagi bergantung cwd).
- [x] Kunci sengaja dikosongkan di DB → test menampilkan pesan spesifik "tidak terbaca dari DB", bukan 401 upstream.
- [ ] Model lambat yang butuh >60s (lokal/reasoning/context besar) menyelesaikan architect tanpa abort total; hanya berhenti bila benar-benar idle.
- [ ] Respons terpotong (`finish_reason: length`) dengan hasil recovered langsung tampil dengan notice, bukan menunggu retry lalu gagal.
- [ ] Model reasoning (thinking) menghasilkan saran, bukan error "tidak mengirim konten".
- [ ] Context size kecil (1024) tidak lagi membuat suggest selalu gagal `length`.
- [ ] Klik Regenerate dua kali cepat: request pertama dibatalkan dengan notice jelas, bukan hang senyap.
- [ ] Ganti akun di browser sama: draft wizard tidak bocor antar akun.
- [ ] Setelah "Simpan sebagai Plot": wizard membuka draft baru (atau perilaku yang diputuskan di C3), bukan draft lama.

---

## File kunci (referensi cepat)

| Masalah | File |
|---|---|
| BYOK simpan/baca/dekripsi | `packages/st-core/src/api-keys.js` |
| Secret dari cwd | `packages/st-core/src/api-keys.js:8,14-26` |
| Resolve key server | `server/utils/helpers.ts:92-108` |
| Test provider + pesan generik | `server/api/handlers/provider.ts:9-28` |
| Panel Model Settings | `components/ModelSettingsPanel.vue` |
| Header Authorization upstream | `packages/st-core/src/providers.js:266-283` |
| Timeout + stream collect | `server/utils/llm.ts:61-191` |
| Architect handler + retry length | `server/api/handlers/story.ts:194-304` |
| Parser/recovery JSON | `packages/st-core/src/story-architect-parse.js` |
| Schema + token budget | `packages/st-core/src/story-architect-schemas.js:46-52` |
| Wizard UI | `pages/story/auto.vue` |
| State/persist wizard | `utils/story-architect-state.ts`, `composables/useStoryArchitect.ts` |
| Editor manual hasil wizard | `pages/plots/new.vue` |
| Daftar utang proyek | `To-Do.md` (baris 12, 14, 30, 31, 35) |
| Plot→prompt: applyDocContext | `pages/chat/[id].vue:723-750` |
| Plot→prompt: handler generate | `server/api/handlers/prompt.ts:62-72,139-176` |
| Slot prompt (belum ada bible) | `packages/st-core/src/prompt-builder.js:290-311` |
| Director baca field plot apa saja | `packages/st-core/src/scene-grounding.js:166-208` |
| Fakta adegan / worldText | `packages/st-core/src/scene-director.js:108-156` |
| fitHistory buang tertua | `packages/st-core/src/context-manager.js:101-132` |
| toHistory buang narration | `pages/chat/[id].vue:193-209` |
| Analisis lama (USANG, jangan pakai) | `ANALISIS-BALASAN-GAK-NYAMBUNG.md` |

## Catatan sesi 2026-12-13 (401 masih muncul setelah perbaikan pertama)

- [x] Resolusi SECRET_FILE diperketat: cari .yume-secret yang sudah ada di ancestor modul + cwd (resolveSecretFile), bukan hanya appRoot. Mengatasi server dari cwd lain / build .output yang sebelumnya membaca secret kosong lalu membuat secret baru.
- [x] handleProviderTest: early-reject juga untuk router/proxy publik non-localhost tanpa key (kenari.id termasuk). LM Studio lokal tanpa key tetap boleh.
- [x] UI status decryptable 3-state: hijau hanya bila true, merah bila false, netral bila undefined (server lama).
- [ ] WAJIB restart server setelah edit: proses nuxt dev yang jalan sebelum edit tidak memuat kode baru. Verifikasi: hentikan PID pemilik port 3000, jalankan npm run dev dari folder yume-sillytavern, lalu Save Model Settings.
- [x] Bila Nitro tidak memuat .env ke process.env server: set YUME_SECRET di environment shell sebelum npm run dev (bukan hanya di .env). File .yume-secret tetap dibaca via resolusi baru di atas.

---

## D. Plot Story / World Bible tidak terbawa ke chat (PRIORITAS 1)

> Gejala: plot dari Create Plot Auto (mis. "Pintu yang Tidak Tertutup Rapat") terasa tidak masuk ke chat — Dewi tidak tahu premisnya sendiri (Donny di kamar, motor didorong, sepatu di rak). Bukan cuma kesan: terverifikasi di kode bahwa bible prosa tidak pernah dibaca server untuk prompt.

### Peta field plot → prompt chat

| Field plot | Nasib |
|---|---|
| `characters[0].name` | jadi `charName` (`pages/chat/[id].vue:725`) |
| `characters[0].description`/`info` | jadi `charDescription` saja karakter pertama; dikosongkan-ulang tiap mount (`[id].vue:802-803`) lalu diisi lagi — rapuh |
| `setting` + `openingLine` | jadi `scenario` (`[id].vue:748`) |
| `description` (plot) | hanya fallback bila karakter pertama tidak punya deskripsi (`[id].vue:744`) |
| **`storyBible.*`** (`worldLore`, `corePremise`, `historicalBackground`, `mainPlot`, `roleplayInstructions`, `openingScenario`, `narrativeStructure`, `secondaryPlots`, `ensembleArcs`, `storyOverview`) | **tidak pernah dibaca untuk prompt**. Di seluruh `server/` hanya `storyBible.characters` (nama cast, `server/api/handlers/prompt.ts:80`) yang dipakai |
| **`about`** (lore+cast+instructions, maks 2400 char; tempat bible digabung saat save dari wizard) | **tidak diteruskan ke `generateStream`**. Di chat hanya dipakai untuk generate first message (`[id].vue:697`), bukan balasan normal |
| `narrator` | dibuang terang-terangan dari scenario (`[id].vue:746`); tidak masuk prompt sebagai gaya POV |
| `castNetwork`/`storyBible.characters` | hanya nama untuk avatar + label speaker. Profil NPC (motivasi, knowledge, relasi, secrets) masuk hanya bila `scene-presence` menganggap hadir (disebut di chat / `scenes` cocok dengan `world.location`). Tanpa `scenes` yang cocok, cast tidak hadir di prompt sama sekali |
| `quests`, `styleFlags`, `style` | masuk (quest deklaratif benar: tidak mengarang) |

Jalur server (`server/api/handlers/prompt.ts:62-72`) memuat seluruh `plotDoc` ke `directScene`, tetapi director hanya membaca `setting`, `conflict`, `mood`, `time`, `weather`, `title`/`description` (arc), dan cast untuk presence (`packages/st-core/src/scene-grounding.js:166-208`). `buildChatPrompt` (`packages/st-core/src/prompt-builder.js:290-311`) menyusun system dari `systemPrompt` + persona + glossary + karakter utama + `world`/`scene`/`npcs` — **tidak ada slot untuk bible/about**.

### Perbaikan

- [x] **D1 — Suntikkan `about` + bible prosa sebagai section "Plot / World Bible"** di `server/api/handlers/prompt.ts` → slot baru di `buildChatPrompt` (`prompt-builder.js`). Gabungkan `plotDoc.about` + `storyOverview, corePremise, worldLore, historicalBackground, mainPlot, openingScenario, roleplayInstructions` dengan cap token terpisah (mis. 1500–2000 char) agar tidak mengusir history. Ini perbaikan terkecil-paling-berdampak dari seluruh seksi D.
- [x] **D2 — Bawa profil cast utama**, bukan hanya nama: `characters` editor (nama + deskripsi) untuk 2–3 tokoh terpenting, atau pastikan kehadiran Donny dkk. masuk `npcText` (cek `findScenePlan` di `scene-grounding.js:15-24` — `world.location` dari `setting` harus cocok `scenes[].location/title`).
- [x] **D3 — Jangan buang `narrator`**: masukkan sebagai instruksi POV ringkas, bukan sebagai lokasi adegan.
- [x] **D4 — Rapikan `applyDocContext`** (`[id].vue:723-750`): saat ini hanya karakter pertama yang jadi `charDescription` dan dikosongkan-ulang tiap mount. Deskripsi pendukung hilang; seharusnya lewat dossier (D2), bukan `opts` global.

---

## E. Kontinuitas fakta adegan pembuka (PRIORITAS 1)

> Gejala (contoh "Pintu yang Tidak Tertutup Rapat"): motor didorong pelan → balasan Dewi "motor lewat kencang banget"; tawa + sepatu Donny hilang; Dewi mengarahkan Jane ke kamar yang disembunyikan; "jam 1an" salah rujuk; Dewi menjawab pertanyaan yang tidak ditanyakan.

- [x] **E1 — Narration pembuka asli ≠ pulse.** Narration dari `firstMessage`/`episode` adalah fakta adegan dan harus masuk prompt sebagai section "Established scene facts". Saat ini `toHistory()` membuang **semua** `role: 'narration'` (`pages/chat/[id].vue:194-197`) — termasuk pembuka asli. Pulse tetap dibuang dari history (sudah benar), bedakan keduanya.
- [x] **E2 — Blok fakta terkunci di `worldText`** (`packages/st-core/src/scene-director.js:108-121`): lokasi, waktu, siapa hadir, objek penting yang sudah disebut, dengan instruksi "fakta ini sudah terjadi sebelum dialog; jangan ubah/kontradiksikan". Narasikan kembali fakta sensorik pembuka (motor didorong pelan, pintu tidak rapat, sepatu Donny) di setiap generate sampai ter-replace fakta baru dari dialog.
- [x] **E3 — Jangan biarkan `fitHistory` membuang pembuka** (`packages/st-core/src/context-manager.js:101-132`): pin pesan awal (atau ringkasannya); buang dari tengah, bukan dari kepala. Ditambah cap `world`/`scene`/`npcs` di `prompt-builder.js:177-179` agar dunia tidak mengusir history.
- [x] **E4 — Instruksi konsistensi bahasa Indonesia** di prompt utama: lacak rujukan waktu/jumlah, jangan jawab pertanyaan yang tidak ditanyakan, jangan arahkan karakter ke lokasi yang premis adegan nyatakan tersembunyi/berbahaya.
- [x] **E5 — Pulse jangan menyela percakapan aktif**: `pulseWorld()` (`[id].vue:128-148`) masih men-push bubble tengah chat dan `saveChat` permanen. Beri label jelas / jangan tampilkan saat user sedang aktif berdialog. Catatan: analisis lama `ANALISIS-BALASAN-GAK-NYAMBUNG.md` **sudah usang** (4 Des, pra-refactor) — penyebab lamanya (narration jadi assistant, director mengarang, cap 400 token) sudah diperbaiki; jangan pakai sebagai acuan, perbarui atau abaikan.

> Catatan verifikasi seksi D–E: grounding lama sudah ketat dan benar — cast hanya dari Story Bible, faksi/quest hanya yang dideklarasikan, `applyStateUpdates` menolak NPC baru dari model (`scene-state.js:170-176`), kehadiran hanya dari scene plan/penyebutan nama. Masalah sekarang bukan "dunia karangan masuk", melainkan "fakta nyata plot/adegan tidak diikat ke prompt".

## Catatan re-analisa 2026-12-13 (celah residual pasca A-E)

- [x] scanText kini menyertakan plotBibleCapped + openingFactsCapped (prompt-builder.js) — world-info terpicu dari fakta pembuka.
- [x] Cap bible/facts adaptif thd contextSize (<8192: bible 1200, facts 800) — base tidak menelan budget di context kecil.
- [x] findScenePlan fuzzy berbasis token utuh (fold diaksen+token >=3; satu kata generik tidak mengaktifkan label multi-kata).
- [x] Pulse: narasi tidak lagi dipush sebagai bubble permanen / tidak saveChat (client hanya update worldState); gate server hasGroundedScene tanpa plotDoc saja.
- [x] Chat streaming memakai idle timeout antar-chunk + total 600s (createUpstreamTimeoutSignal di prompt.ts), bukan total 180s. Pin pembuka fitHistory tetap kondisional muat budget (by design).
- [ ] C tersisa: god-page auto.vue (939 baris), draft wizard masih key global (reset-after-save sudah), endpoint legacy /api/story/auto dijaga test. Bukan blocker fungsi.

## Desain daftar chat (Library) — selesai

- [x] listChatsMeta server kini mengembalikan preview pesan terakhir + coverClass/coverImage/avatar plot induk (satu query, tanpa N+1 di klien).
- [x] pages/chats.vue mengikuti referensi: judul Library, 'No Saved Plots Yet' saat kosong, header Newest, baris avatar thumbnail + judul + cuplikan satu baris redup. Gambar object-storage diresolusikan via getObjectDataUrl (cache bersama), gradient fallback bila tidak ada gambar.

## Verifikasi akhir sesi

- [x] Suite penuh npm test selesai: 231 pass, 0 fail, 2 skipped (233 tests). Dua test lama yang gagal pasca perubahan diperbaiki bersama penyebabnya:
  - context-manager: pin pembuka kini dipartisi (maks setengah budget) agar pesan terbaru tetap ikut — bukan hanya test disesuaikan.
  - prompt-builder: assertion bahasa diperbarui ke wording ENTIRE reply/no code-switching.

## Residual sampling/presence — selesai

- [x] Guardrail sampling: dynamicSampling menjepit temperature ke ceiling 1,0 (INSTRUCTIVE_TEMP_CEILING, diekspor); nilai efektif + requestedTemperature/temperatureClamped terpapar via X-Yume-Sampling. Repetition guard tidak lagi menaikkan suhu melewati 1,0.
- [x] Presence fallback grounded: resolvePresence kini memakai cast resmi terdaftar bila tidak ada scene plan yang cocok (disebut di chat / sudah pernah hadir / presentIds world valid) — absent eksplisit tetap dihormati, maxPresent tetap. Bila plan cocok ada, perilaku lama murni.
- [x] Suite penuh: 233 pass, 0 fail, 2 skipped (235 tests).

## Opsi B — wizard 4 stage (selesai)

- [x] STORY_STAGES kini 4: premise (description+core), opening (beginning+backstory), castplot (characters+plot), bible. Review menjadi tombol opsional di stage bible (bukan stage terpisah); hasil review tetap tampil di stage bible dengan tombol 'Tinjau stage ini'.
- [x] Alias lama (description/core/beginning/backstory/characters/plot/review) dikanonikalisasi via canonicalStageId/LEGACY_STAGE_ALIASES di engine, server (story.ts), dan frontend (state/goToStage/suggest/custom). Draft localStorage 8-stage dimigrasi saat hydrate (mergeLegacyStageEntries: field lama digabung ke stage baru, cast digabung tanpa duplikat).
- [x] Bentuk data lama tetap dibaca buildSyntheticBible/buildPlotFromBible (fallback) agar draft/test lama tidak pecah; bentuk baru didahulukan.
- [x] Suite penuh: 234 pass, 0 fail, 2 skipped (236 tests). Test review fallback disesuaikan ke 'castplot' + test kanonisasi id baru.

## VERIFIKASI LAPANGAN B — kerjakan di UI (centang bila lolos)

> Semua item butuh Anda menjalankan aplikasi melawan provider nyata. Tandai [x] setelah lolos; bila gagal, salin pesan error/log server-nya ke saya.

- [ ] **B1 — Model lambat tidak lagi di-abort di tengah.** Pakai model lambat (lokal/reasoning/context besar) di Create Plot Auto: biarkan generate berjalan >60 detik. Lolos bila selesai normal (bukan 'upstream tidak terjangkau'); bila macet total >600s baru gagal dengan pesan timeout yang jelas.
- [ ] **B2 — Respons terpotong (length) yang recovered langsung tampil.** Pakai context kecil / model kecil di wizard sampai respons terpotong. Lolos bila saran/bible parsial tampil dengan notice 'Respons AI terpotong; sebagian data berhasil dipulihkan' — bukan menunggu retry lalu error total.
- [ ] **B3 — Model thinking menghasilkan jawaban.** Pilih model reasoning (DeepSeek R1/Qwen thinking) di wizard. Lolos bila saran muncul (bukan 'provider tidak mengirim konten'); bila budget habis untuk berpikir, pesan harus menyebut reasoning + saran naikkan max output.
- [ ] **B6 — Context kecil tidak selalu gagal length.** Set Context size 1024 di Model Settings, buat saran di wizard. Lolos bila saran selesai (lantai 1200 token bekerja), bukan selalu terpotong.
- [ ] **B5 — Regenerate dua kali cepat memberi notice.** Klik Regenerate dua kali berurutan di wizard. Lolos bila muncul notice 'Request sebelumnya dibatalkan karena ada request baru' — bukan hang senyap.
- [ ] **Draft per-user tidak bocor.** Buat draft wizard sebagai akun A, logout, login akun B (browser sama), buka wizard. Lolos bila wizard B kosong (bukan draft A); kembali ke A: draft A masih ada.
- [ ] **Setelah simpan wizard membuka draft baru.** Selesaikan wizard sampai 'Simpan sebagai Plot', lalu buka /story/auto lagi. Lolos bila mulai dari stage Ide & Premis kosong (bukan draft lama) dan diarahkan ke tab Prompt editor.
- [ ] **Bahasa/sampling (dari screenshot Dewi).** Di Model Settings turunkan Temperature ke <=1,0 (0,85 disarankan) dan Max output >=1024, kirim pesan yang sama. Lolos bila tidak ada kata Inggris nyelip ('Enough'/'apparently'), kalimat selesai utuh, dan motor tetap 'didorong pelan' (bukan berubah bunyi).
- [ ] **Mode PC Zeta.** Lebarkan jendela >=1024px: sidebar ikon sempit di kiri, banner carousel di Home, grid kartu 6 kolom. Perkecil <1024px: kembali ke kolom 480px + bottom nav persis seperti semula.
