# Analisis: Kenapa Balasan Chat "Gak Nyambung"

> Tanggal: 4 Desember 2026
> Status: **analisis read-only** — tidak ada perubahan kode dan tidak ada test yang dijalankan.
> Gejala (dari screenshot): chat "Pintu yang Tidak Tertutup…" — pesan user "ibu lagi apa", balasan Dewi yang masih koheren, lalu **paragraf italic abu-abu di luar bubble** berisi word-salad ("Bu, inmate crem—", "Kue manis, kue basah—", Donny, Siti, Bambang, Nania, Sita, "driver andrew"), di bawahnya baris Snapshot + composer.

---

## Ringkasan Eksekutif

Blok italic yang tidak nyambung itu **bukan balasan karakter**. Itu adalah pesan `role: 'narration'` yang disuntikkan otomatis oleh timer **world pulse** — panggilan LLM terpisah dengan persona "world narrator" yang memang diperintahkan untuk mengabaikan percakapan player. Narasi tersebut menjadi word-salad karena kombinasi: dunia fiktif yang dikarang oleh scene director, cap token ≤400 yang bertabrakan dengan kewajiban output blok JSON `<state>`, temperatur tinggi, dan model kecil. Lebih parah lagi, narasi rusak itu **dimasukkan kembali ke history sebagai ucapan karakter** dan state dunianya dipersist setiap siklus, sehingga balasan karakter asli ikut terdegradasi dari waktu ke waktu.

| # | Penyebab | Lokasi | Efek |
|---|----------|--------|------|
| 1 | Narasi world-pulse otomatis = panggilan LLM terpisah yang dilarang merespons player | `pulseWorld` + `/api/world/pulse` + system prompt narrator | Blok italic off-topic itu sendiri |
| 2 | Director mengarang NPC/faksi/quest + directive "jangan character-driven" | `scene-director.js` (`ensurePool`, `advanceSystems`, `worldText`) | Narrator & karakter sama-sama mendapat dunia yang tidak relevan |
| 3 | Cap ≤400 token + wajib blok `<state>` JSON + temp 0.9 di model kecil | `useApi.ts` L458, server L456–457, `stripStateBlock` | Word-salad terpotong, campur bahasa |
| 4 | Narration → history `assistant` + loop persist state + `autoUpdateWorld` ON | `toHistory`, save di generate/pulse/update | Balasan karakter ikut rusak dan berakumulasi |
| 5 | World text membengkak dan mengusir history chat asli dari budget token | `buildChatPrompt` + `fitHistory` | Model kehilangan benang merah percakapan |

---

## Alur Pipeline (peta lengkap)

```
send()  [pages/chat/[id].vue L181]
  └─ toHistory()  L125–131        ← SEMUA role non-user (termasuk narration) → 'assistant'
  └─ generateReply()  L133–179
       └─ useApi.generateStream → POST /api/prompt/generate
            └─ handleGenerate  [server/api/[...path].ts L168–345]
                 ├─ directScene()  ← tickWorld: waktu, faksi, quest, NPC, narasi deterministik
                 ├─ buildChatPrompt()  [prompt-builder.js]
                 │    └─ fitHistory()  [context-manager.js L62–84]  ← buang pesan tertua
                 ├─ buildUpstreamRequest / createStreamNormalizer  [providers.js]
                 └─ SAVE world_state + npcs  L311–317  ← setiap generate sukses
       └─ stripReasoningText()  [useApi.ts L187–195]
       └─ jika opts.autoUpdateWorld (default ON):
            worldUpdate → /api/world/update  L592+  ← applyStateUpdates bisa MENCIPTAKAN NPC baru

pulseWorld()  [pages/chat/[id].vue L67–84]  ← setInterval, default 120 detik
  └─ worldPulse → POST /api/world/pulse  [server L423–494]
       ├─ directScene() lagi
       ├─ completeText(buildNarratorMessages(...))  [server/utils/llm.ts L160–193]
       │    temp default 0.9, maxTokens ≤400, wajib <state>{...}</state>
       ├─ parseStateBlock → applyStateUpdates  ← NPC ber-nama bisa dikarang dari JSON model
       ├─ stripStateBlock  ← hapus <state> sampai akhir string
       ├─ SAVE world_state + npcs  L482–487
       └─ return { narration, compact }
  └─ messages.push({ role: 'narration', text: res.narration })  L77  ← blok italic di screenshot
```

---

## Temuan 0 — Blok italic adalah pesan `narration`, bukan balasan Dewi

- `pulseWorld()` di `pages/chat/[id].vue` L67–84 berjalan tiap `worldInterval` detik (default **120**, minimum 30) selama toggle **"World continues while idle"** (`worldAuto`) aktif — lihat `schedulePulses()` L86–94.
- Hasilnya di-push langsung ke daftar pesan sebagai `role: 'narration'` (L77), lalu disimpan ke chat (L80).
- Narasi dibuat oleh request LLM **terpisah** ke `/api/world/pulse` dengan persona berbeda. System prompt-nya (`buildNarratorMessages`, `server/utils/llm.ts` L167–176) secara eksplisit berbunyi:

  > "You are the world narrator for a plot-driven roleplay. The world does not wait for the player. … **Do not address the player, ask questions, or list options.** … Keep the active conflict and consequences moving."

**Kesimpulan:** secara desain, blok itu tidak akan pernah "nyambung" dengan "ibu lagi apa" — tugasnya menarasikan kejadian dunia, bukan menjawab percakapan. Ini penjelasan langsung untuk gejala di screenshot.

---

## Penyebab 1 — Director mengarang dunia yang tidak ada hubungannya dengan chat

Setiap pulse DAN setiap generate menjalankan `directScene()` → `tickWorld()` di `packages/st-core/src/scene-director.js`:

1. **`ensurePool`** mengarang **5 + intensity NPC** dari `NAME_POOLS` berbahasa Inggris (Aelric, Bryn, Quinn, …) ketika plot tidak punya `castNetwork`/`storyBible` (L4–8, `getCast` L169–175).
2. **`ensureWorldSystems`** menyemai faksi dari `FACTION_TEMPLATES` hardcoded ("The Harbor Watch", "The Merchant Consortium", "The Drowned Choir", … L135–141) dan quest dari `QUEST_STAGES` ("Investigate the disturbance", "Choose a side", … L152).
3. **`advanceSystems`** menambahkan gerakan faksi, progres quest, dan drama NPC offscreen **setiap tick** (L395–442), tanpa peduli isi chat.
4. **`deriveWorld`** mendeteksi lokasi/konflik/mood lewat **regex bahasa Inggris** dan default mood `'tense'` — adegan slice-of-life domestik berbahasa Indonesia diklasifikasikan sebagai zona konflik tegang.
5. `worldText` yang disuntikkan ke prompt diakhiri directive:

   > "The world does not wait for the player. Keep the active conflict, factions, and consequences moving. **Do not turn this into a purely character-driven scene.**"

**Efek:** model aktif didorong menulis drama faksi/konflik orang asing di atas percakapan "ibu lagi apa". Nama-nama Indonesia di screenshot (Donny, Siti, Bambang, Nania, "driver andrew") berasal dari cast story dan/atau dari **`applyStateUpdates` yang menciptakan NPC ber-nama baru dari JSON `<state>` hasil halusinasi model** (L971–995) — nama itu lalu dipersist dan disuntikkan terus ke prompt berikutnya.

---

## Penyebab 2 — Kenapa hasilnya word-salad literal, bukan sekadar off-topic

Panggilan pulse secara struktural dirancang menghasilkan output terpotong, terutama di model kecil/lokal (`custom_url` default `http://127.0.0.1:1234/v1` = LM Studio):

- **Cap token:** `max_tokens: Math.min(opts.maxTokens, 400)` (`composables/useApi.ts` L458); server meng-clamp lagi ke ≤400 (`server/api/[...path].ts` L456).
- **Beban output wajib:** narrator harus menghasilkan 2–4 kalimat narasi **plus satu blok JSON tersembunyi lengkap** `<state>{relationships, factions, quests, timeline, consequences}</state>` (`llm.ts` L173–174). Di model lemah, 300–400 token habis di tengah output.
- **`stripStateBlock`** (`scene-director.js` L862–867) menghapus `<state>` **sampai akhir string** — blok yang terpotong meninggalkan fragmen rusak, persis seperti em-dash cut-off di screenshot ("inmate crem—", "kue basah—").
- **Temperatur:** default server **0.9** (L457; frontend mengirim `opts.temperature`, default 0.8). System prompt bahasa Inggris berat + percakapan bahasa Indonesia + temperatur tinggi → salad campur bahasa.
- **`parseStateBlock`** (L869–875) fallback mem-parse *seluruh teks* sebagai JSON bila tag `<state>` tidak ada — output malformed tetap bisa diterapkan sebagai state.

**Catatan verifikasi:** plumbing stream sudah diperiksa (`createStreamNormalizer` di `providers.js` L284–329, `collectStream` di `llm.ts` L40–84, `generateStream` di `useApi.ts`) — **tidak ada bug parsing/konkatensi**. Word-salad itu murni konten yang dihasilkan model, bukan artefak sisi klien.

---

## Penyebab 3 — Loop kontaminasi (kenapa balasan karakter ikut rusak seiring waktu)

Ini alasan bubble Dewi sendiri lama-lama ikut tidak nyambung:

1. **Narration dikembalikan sebagai ucapan karakter.** `toHistory()` (`pages/chat/[id].vue` L125–131) memetakan *semua* role non-user — termasuk `narration` — menjadi `role: 'assistant'`. Teks pulse yang rusak masuk ke prompt karakter berikutnya seolah-olah Dewi sendiri yang mengucapkannya, dan model menirunya. Pemetaan sama terjadi di slice history pulse (L71–74) dan slice `worldUpdate` (L170–173).
2. **State bermutasi dan dipersist setiap siklus:**
   - `handleGenerate` menyimpan world+npcs yang sudah di-tick setelah setiap generate sukses (`server/api/[...path].ts` L311–317).
   - Pulse menyimpan lagi (L482–487).
   - `autoUpdateWorld` **ON secara default** (`useApi.ts` L237: `localStorage.getItem('yume_auto_world') !== '0'`) → `/api/world/update` jalan setelah setiap balasan; `applyStateUpdates` bisa menambah NPC ber-nama baru.
   - Setiap loop mengakumulasi roster/timeline fiktif, yang disuntikkan lagi ke prompt berikutnya via `worldText`/`sceneText`/`npcText`.
3. **Summary mengabadikan sampah.** `maybeSummarize()` (L189+) juga mengonversi narration menjadi turn `assistant`, sehingga salad masuk ke `historySummary` yang di-unshift permanen ke system prompt.

---

## Penyebab 4 — Budget context terdesak

- Default `contextSize` = 8192, `maxTokens` = 512 (`useApi.ts` L226–227).
- `buildChatPrompt` (`prompt-builder.js`) menumpuk: system + persona + glossary + character + **world + scene + dossier NPC** + memory + summary.
- `fitHistory` (`context-manager.js` L62–84) membuang pesan **tertua** yang tidak muat.
- Seiring world text fiktif membengkak tiap tick, **history percakapan asli yang justru terpotong** — model kehilangan benang merah chat sambil mempertahankan dunia karangan.

---

## Faktor sekunder (bukan penyebab utama)

- **`reasoningName` default 'Think XML'** (`useApi.ts` L224): `stripReasoningText` (L187–195) hanya menghapus bila prefix DAN suffix ditemukan. Bila model meng-emit tag think yang tidak tertutup, reasoning mentah bocor ke balasan. Tidak menjelaskan salad di screenshot, tapi bisa menambah noise.
- **`instructPreset` default 'none'**: untuk model instruct lokal, format instruct tidak diterapkan di sisi klien (biasanya ditangani chat template LM Studio). Faktor kualitas sekunder.
- **Fallback narasi deterministik** (`composeNarration`, `scene-director.js` L445–458): bila LLM gagal, narasi template berbahasa Inggris ("The tension in … sits at …/5") tetap muncul — off-topic juga, tapi bukan sumber word-salad di screenshot (screenshot menunjukkan `source: 'llm'`).

---

## Cara verifikasi tanpa mengubah kode

Dari panel settings chat (toggle yang sudah ada di UI):

1. Matikan **"World continues while idle"** (`worldAuto`) → blok italic berhenti muncul.
2. Matikan **auto-update world** (`autoUpdateWorld`) → loop mutasi state berhenti.
3. Set **director intensity = 0** → injeksi dunia fiktif diminimalkan.
4. Bila balasan masih salad setelah ketiganya, faktor tersisa adalah **model itu sendiri** — desain cap ≤400 token + blok `<state>` wajib sangat tidak ramah untuk model lokal kecil. Coba model yang lebih kuat.

Catatan: state dunia yang sudah terlanjur rusak tersimpan di dokumen `world_state` dan `npcs` per `chat_id` (DB Nitro). Mematikan toggle menghentikan akumulasi baru, tetapi roster fiktif lama masih tersuntik sampai state dibersihkan/di-reset.

---

## Arah perbaikan (belum diimplementasikan — sesuai instruksi analisis-saja)

Berurut berdasarkan leverage:

1. **Keluarkan `narration` dari `toHistory()`, slice pulse/update, dan `maybeSummarize()`** — jangan pernah mengirim teks narrator sebagai turn `assistant` karakter. (Satu perubahan kecil, memutus loop kontaminasi.)
2. **Lewati director sepenuhnya bila plot tidak punya cast** (`castNetwork`/`storyBible` kosong) — jangan karang NPC/faksi/quest untuk chat karakter biasa.
3. **Pisahkan budget token pulse dari blok `<state>`** — naikkan cap, atau buat state update opsional/terpisah, agar narasi tidak terpotong di tengah.
4. **Turunkan temperatur narrator** (0.9 → ~0.5) dan tambahkan instruksi bahasa mengikuti bahasa percakapan.
5. **Jangan persist state hasil output yang gagal parse** (`parseStateBlock` fallback seluruh-teks sebaiknya dihapus).
6. **Prioritaskan history chat asli di `fitHistory`** — world/scene text seharusnya di-cap terpisah, bukan mengusir pesan user.

---

## Daftar file yang diperiksa (read-only)

| File | Bagian relevan |
|------|----------------|
| `pages/chat/[id].vue` | L67–97 (pulse + timer), L125–187 (toHistory/generateReply/send), L189+ (summarize), L560–640 (settings) |
| `composables/useApi.ts` | L187–195 (stripReasoningText), L220–241 (defaults), L445–472 (worldPulse/worldUpdate), generateStream |
| `server/api/[...path].ts` | L168–345 (handleGenerate + save state), L423–494 (world/pulse), L592+ (world/update) |
| `server/utils/llm.ts` | L40–84 (collectStream), L86–158 (completeTextResult), L160–220 (buildNarratorMessages/buildStateUpdateMessages) |
| `packages/st-core/src/scene-director.js` | NAME_POOLS/FACTION_TEMPLATES/QUEST_STAGES, ensurePool, tickWorld, advanceSystems, composeNarration, directScene, stripStateBlock/parseStateBlock, applyStateUpdates |
| `packages/st-core/src/prompt-builder.js` | buildChatPrompt (susunan section + fitHistory) |
| `packages/st-core/src/context-manager.js` | resolveBudget, fitHistory |
| `packages/st-core/src/providers.js` | buildUpstreamRequest, createStreamNormalizer (diperiksa, tidak ada bug) |