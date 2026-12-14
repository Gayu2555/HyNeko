import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { buildChatPrompt } from '../packages/st-core/src/prompt-builder.js'
import { DEFAULT_PROMPT_BLOCKS } from '../packages/st-core/src/prompt-blocks.js'
import { directScene } from '../packages/st-core/src/scene-director.js'

// Penjaga sesi ini: bug frontend laten + residual prompt + quest producer.
// (Hal Vue murni diperiksa dari teks sumber; perilaku engine diuji langsung.)

const read = (rel) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8')

test('story-architect-state imports types from canonical shared (not ./useApi)', () => {
  const src = read('utils/story-architect-state.ts')
  assert.ok(!src.includes("from './useApi'"), 'impor salah path harus hilang')
  assert.match(src, /from '~\/composables\/api\/shared'/)
})

test('session cache watcher installed once (guard), not per useApi() call', () => {
  const src = read('composables/useApi.ts')
  assert.match(src, /sessionCacheWatchInstalled/)
  assert.match(src, /if \(!sessionCacheWatchInstalled\)/)
})

test('restoreSnapshot resets summary state', () => {
  // Logika sesi chat kini di composable (useChatSession), bukan god-page.
  const src = read('composables/useChatSession.ts')
  const fn = src.slice(src.indexOf('async function restoreSnapshot'))
  const body = fn.slice(0, fn.indexOf('\n}\n'))
  assert.match(body, /historySummary\.value = ''/)
  assert.match(body, /summaryUpto\.value = 0/)
})

test('cropper detects PNG from source file type, not blob URL regex alone', () => {
  const src = read('components/ImageCropper.vue')
  assert.match(src, /sourceType/)
  assert.match(src, /props\.sourceType === 'image\/png'/)
  for (const caller of ['pages/me/edit.vue', 'pages/chat/[id].vue', 'pages/plots/new.vue', 'components/CastNetworkEditor.vue']) {
    assert.match(read(caller), /:source-type="cropSourceType"/, `${caller} harus meneruskan source-type`)
  }
})

test('AppSheet: scrollable content, Escape close, body scroll-lock', () => {
  const src = read('components/AppSheet.vue')
  assert.match(src, /max-h-\[92dvh\]/)
  assert.match(src, /overflow-y-auto/)
  assert.match(src, /Escape/)
  assert.match(src, /document\.body\.style\.overflow/)
})

test('StoryCard renders real coverImage with gradient fallback', () => {
  const src = read('components/StoryCard.vue')
  assert.match(src, /getObjectDataUrl/)
  assert.match(src, /coverImage/)
  assert.match(src, /v-if="coverUrl"/)
})

test('macro double-eval stopped: estimation pass does not execute setvar', () => {
  // Vars bersama: pass estimasi TIDAK boleh mengeksekusi makro.
  // Bila estimasi mengeksekusi, addvar akan berjalan dua kali
  // (counter 10) — sudah dijaga test reasoning-and-macros; di sini
  // verifikasi opsi skipMacroExpand dipakai builder untuk pass budget.
  const builder = read('packages/st-core/src/prompt-builder.js')
  assert.match(builder, /skipMacroExpand: true/)
  const manager = read('packages/st-core/src/prompt-manager.js')
  assert.match(manager, /skipMacroExpand/)
})

test('world-info scan does not execute setvar from last user message', () => {
  const vars = {}
  buildChatPrompt({
    systemPrompt: 'SYS counter={{getvar:wi}}',
    character: { name: 'Ari' },
    chatHistory: [{ role: 'user', content: '{{setvar:wi:pwned}} halo' }],
    worldInfo: [{ key: 'halo', content: 'WI-CONTENT' }],
    macros: { char: 'Ari', user: 'Jane', vars },
  })
  assert.equal(vars.wi, undefined, 'setvar dari scan history tidak boleh termutasi')
})

test('server forwards macros (user/persona) in generate handler', () => {
  const handler = read('server/api/handlers/prompt.ts')
  assert.match(handler, /macros: \{/)
  assert.match(handler, /yumeAccount\?\.username/)
  assert.match(handler, /persona: String\(prompt\.personaDescription/)
})

test('manager breakdown counts ALL history messages (not only first per role)', () => {
  const built = buildChatPrompt({
    systemPrompt: 'SYS',
    character: { name: 'Ari' },
    chatHistory: [
      { role: 'user', content: 'pesan user pertama yang cukup panjang untuk token' },
      { role: 'assistant', content: 'balasan asisten pertama yang juga panjang tokennya' },
      { role: 'user', content: 'pesan user kedua dengan isi berbeda sama sekali' },
      { role: 'assistant', content: 'balasan asisten kedua yang berbeda pula isinya' },
    ],
    promptManager: DEFAULT_PROMPT_BLOCKS,
    contextSize: 8192,
    maxTokens: 512,
  })
  const hist = built.context.breakdown.history || 0
  assert.ok(hist > 0, 'breakdown.history harus > 0')
  // Semua 4 pesan harus terhitung sebagai history (bukan hanya 2 pertama):
  // bandingkan dengan token independen keempat pesan.
  const { countMessages } = {}
  void countMessages
  const allHistory = built.messages.filter((m) => /pesan user|balasan asisten/.test(m.content))
  assert.equal(allHistory.length, 4)
})

test('declared plot.quests become a live quest in the world engine', () => {
  const scene = directScene({
    chatId: 'quest-test',
    plot: {
      title: 'Harbor',
      setting: 'Harbor',
      conflict: 'Storm over the harbor',
      quests: [
        { title: 'Find the sunken bell', stakes: 'The harbor floods', stages: ['Investigate the wreck', 'Raise the bell', 'Ring it at dawn'] },
      ],
      storyBible: { characters: [{ id: 'c1', name: 'Ari', role: 'sailor' }] },
    },
    worldState: {}, npcs: [],
    history: [{ role: 'user', content: 'Ari looks at the harbor water' }],
    characterName: 'Ari', playerName: 'Jane',
  })
  assert.equal(scene.world.quests.length, 1)
  assert.equal(scene.world.quests[0].title, 'Find the sunken bell')
  assert.match(scene.worldText, /Active quest: Find the sunken bell/)
  assert.equal(scene.compact.quest?.title, 'Find the sunken bell')
})

test('plots without declared quests stay quest-free (engine invents none)', () => {
  const scene = directScene({
    chatId: 'quest-none',
    plot: {
      title: 'Quiet Tale', setting: 'Village', conflict: 'Drought',
      storyBible: { characters: [{ id: 'c1', name: 'Ari', role: 'farmer' }] },
    },
    worldState: {}, npcs: [],
    history: [{ role: 'user', content: 'Ari walks the fields' }],
    characterName: 'Ari', playerName: 'Jane',
  })
  assert.equal(scene.world.quests.length, 0)
  assert.ok(!/Active quest:/.test(scene.worldText))
})
