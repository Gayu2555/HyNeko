<script setup lang="ts">
definePageMeta({ middleware: ['auth'], auth: true })
import { ChevronLeft, Menu, ImagePlus, Siren, Pencil, Wand2, RotateCcw, Asterisk, Play, Settings, Trash2, Clock, Bookmark } from 'lucide-vue-next'
import type { ChatMessage } from '~/utils/types'
import { useApi, stripReasoningText } from '~/composables/useApi'
import { parseEpisode, sourcebooksForDoc } from '~/composables/usePlotStory'
// @ts-ignore - guard murni JS, dipakai juga server/test
import { hasRepeatedOpening, isNearDuplicate, pickOpeningDirective } from '~/packages/st-core/src/index.js'
import { expandMacros } from '~/packages/st-core/src/index.js'
import { optionToUserMessage, splitResponseOptions } from '~/packages/st-core/src/index.js'
import { isRollCommand, rollDice } from '~/packages/st-core/src/index.js'

const route = useRoute()
const router = useRouter()
const { goBack } = useBack('/chats')
const id = String(route.params.id)
const chatTitle = ref('')
const title = computed(() => chatTitle.value || 'Chat')

const { base, apiToken, loading, opts, blocks, contextUsage, worldState, chatRevision, worldPulse, worldUpdate, ping, generateStream, moveBlock, resetBlocks, loadChat, saveChat: saveChatDoc, listChatsMeta, listData, deleteChat, saveChatTitle, loadChatMeta, saveChatMeta, generateOpening, summarizeChat, uploadAvatar, saveDoc, loadDoc, listDocs, getObjectDataUrl, persist } = useApi()
const { show } = useToast()
const { loadProfile } = useProfileBackend()

const messages = ref<ChatMessage[]>([])
const profileAvatar = ref('')
const charAvatar = ref('')
const speakerAvatars = ref<Record<string, string>>({})
const historySummary = ref('')
const summaryUpto = ref(0)
const summarizing = ref(false)
const breakdownText = computed(() => Object.entries(contextUsage.value?.breakdown || {})
  .filter(([, value]) => Number(value) > 0)
  .map(([key, value]) => `${key} ${value}`)
  .join(' · '))
const draft = ref('')
const drawer = ref(false)
const scroller = ref<HTMLElement>()
const showSettings = ref(false)
const showHistory = ref(false)
const status = ref('belum terhubung')
const chatList = ref<{ id: string; title: string }[]>([])
const editingId = ref<number | null>(null)
const editText = ref('')
const renamingId = ref<string | null>(null)
const renameText = ref('')
const avatarKey = ref('')
const inputEl = ref<HTMLInputElement>()
const controller = ref<AbortController | null>(null)
const responseOptionsOn = ref(localStorage.getItem('yume_response_options') !== '0')
/** Panel pemulihan bookmark/snapshot untuk chat ini. */
const showSaved = ref(false)
const savedBookmarks = ref<{ id: string; text: string; title?: string }[]>([])
const savedSnapshots = ref<{ id: string; title?: string; count?: number }[]>([])
/** Saran balasan untuk pesan terakhir, dipisah dari isi balasan. */
const responseOptions = ref<string[]>([])
/** Plugin aktif untuk plot ini (memory / images / dice), dari dokumen plot. */
const plotPlugins = ref<Record<string, boolean>>({ memory: true, images: false, dice: false })
function pluginOn(key: 'memory' | 'images' | 'dice') {
  return plotPlugins.value?.[key] === true
}
const hasSavedChat = ref(false)
const openingGenerating = ref(false)
const sourceDoc = ref<any>(null)
const sourceType = ref<'story' | 'plot' | null>(null)
const chatSpeakers = computed(() => {
  const doc = sourceDoc.value || {}
  // Cast RESMI: plot.characters (editor) + castNetwork + storyBible.
  // PP editor disimpan di characters[].avatar — wajib ikut dibaca.
  const officialCast = [
    ...(Array.isArray(doc?.characters) ? doc.characters : []),
    ...(Array.isArray(doc?.castNetwork?.characters) ? doc.castNetwork.characters : []),
    ...(Array.isArray(doc?.storyBible?.characters) ? doc.storyBible.characters : []),
  ]
  const excluded = new Set([opts.userName]
    .map((name) => String(name || '').trim().toLowerCase())
    .filter(Boolean))
  const byName = new Map<string, { name: string; official: boolean }>()
  const mainName = String(opts.charName || '').trim()
  const add = (name: string, official: boolean) => {
    const clean = String(name || '').trim()
    if (!clean || excluded.has(clean.toLowerCase())) return
    const key = clean.toLowerCase()
    const prev = byName.get(key)
    byName.set(key, { name: prev?.name || clean, official: prev?.official || official })
  }
  if (mainName) add(mainName, true)
  for (const character of officialCast) add(String(character?.name || ''), true)
  // NPC spawn situasional dari world state: boleh bicara sebagai bubble
  // sendiri, tetapi TIDAK resmi dan tanpa PP (avatar kosong = tanpa lingkaran).
  for (const npc of worldState.value?.present || []) add(String((npc as any)?.name || ''), false)

  const entries = [...byName.values()]
  const firstCounts = new Map<string, number>()
  for (const entry of entries) {
    const first = entry.name.split(/\s+/)[0].toLowerCase()
    firstCounts.set(first, (firstCounts.get(first) || 0) + 1)
  }
  return entries.map((entry) => {
    const first = entry.name.split(/\s+/)[0]
    const aliasOk = first.length >= 3 && first.toLowerCase() !== entry.name.toLowerCase() && firstCounts.get(first.toLowerCase()) === 1
    return {
      name: entry.name,
      aliases: aliasOk ? [first] : [],
      // PP hanya untuk cast resmi; spawn NPC tidak pernah punya PP.
      avatar: entry.official ? (speakerAvatars.value[entry.name] || '') : '',
      official: entry.official,
    }
  })
})
const worldAuto = ref(localStorage.getItem('yume_world_auto') !== '0')
const worldInterval = ref(Number(localStorage.getItem('yume_world_interval')) || 120)
const pulsing = ref(false)
let pulseTimer: ReturnType<typeof setInterval> | null = null

function formatCount(n: number) {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n)
}

async function saveChat(cid: string, msgs: ChatMessage[]) {
  await saveChatDoc(cid, msgs).catch(() => {})
  if (!sourceDoc.value || !sourceType.value) return
  const count = msgs.length
  const patch = sourceType.value === 'plot' ? { messages: count } : { count: formatCount(count) }
  sourceDoc.value = { ...sourceDoc.value, ...patch }
  await saveDoc(sourceType.value, id, sourceDoc.value).catch(() => {})
}

async function pulseWorld() {
  // E5: pulse tidak boleh menyela percakapan yang sedang aktif. Narasi
  // narrator yang muncul di tengah dialog terbaca sebagai giliran asing.
  if (loading.value || pulsing.value || document.hidden || draft.value.trim()) return
  pulsing.value = true
  try {
    const history = messages.value
      .filter((m) => m.role === 'user' || m.role === 'character')
      .slice(-6)
      .map((m) => ({
        role: m.role === 'user' ? 'user' : 'assistant',
        content: m.text,
      }))
    const res = await worldPulse(id, history, opts.directorIntensity)
    if (!res?.narration) return
    // Narasi pulse TIDAK dipush sebagai bubble permanen di tengah dialog
    // dan TIDAK disimpan ke chat: ia hanya memperbarui state dunia. Bubble
    // yang muncul di tengah percakapan aktif terbaca sebagai giliran asing.
    if (res.compact) worldState.value = res.compact
  } catch { /* banner global menangani */ } finally {
    pulsing.value = false
  }
}

function schedulePulses() {
  if (pulseTimer) clearInterval(pulseTimer)
  pulseTimer = null
  localStorage.setItem('yume_world_auto', worldAuto.value ? '1' : '0')
  localStorage.setItem('yume_world_interval', String(worldInterval.value))
  if (worldAuto.value) {
    pulseTimer = setInterval(pulseWorld, Math.max(30, Number(worldInterval.value) || 120) * 1000)
  }
}

watch([worldAuto, worldInterval], schedulePulses)
onUnmounted(() => { if (pulseTimer) clearInterval(pulseTimer) })

const macros = [
  { label: '/clear', text: '/clear ' },
  { label: '/sys', text: '/sys ' },
  { label: '/story', text: '/story ' },
  { label: '/imagine', text: '/imagine ' },
]
const magicPhrases = [
  ' *Describe the scene with vivid sensory detail.',
  ' *Let the character act on their own motives.',
  ' *Keep the reply under three paragraphs.',
]

async function scrollBottom() {
  await nextTick()
  scroller.value?.scrollTo({ top: scroller.value.scrollHeight, behavior: 'smooth' })
}

async function connect() {
  try {
    status.value = (await ping()) ? 'terhubung' : 'gagal'
  } catch {
    status.value = 'backend tidak dapat dijangkau'
  }
}

function safeSpeakerName(name: unknown) {
  const value = String(name || '').replace(/[^A-Za-z0-9_-]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '').slice(0, 64)
  return value || ''
}

function toHistory() {
  // Narasi world-pulse bukan ucapan karakter. Jangan pernah mengirimnya
  // sebagai turn assistant, atau model akan menirunya sebagai dialog.
  return messages.value
    .filter((m) => m.role !== 'narration')
    .map((m) => {
      const name = safeSpeakerName(m.name)
      const isAssistant = m.role !== 'user'
      // Saran balasan bukan bagian dari ucapan karakter; buang agar model
      // tidak meniru baris "> ..." sebagai dialog di balasan berikutnya.
      const content = isAssistant ? splitResponseOptions(m.text).body : m.text
      return {
        role: m.role === 'user' ? 'user' : 'assistant',
        content,
        ...(name ? { name } : {}),
      }
    })
}

async function generateReply(history: { role: string; content: string; name?: string }[]) {
  // reactive() penting: mutasi `reply.text` saat streaming harus memicu render.
  // Kalau object mentah dimasukkan ke ref array, update teks tidak terdeteksi
  // sampai ada perubahan reaktif lain/refresh.
  const reply = reactive<ChatMessage>({ id: Date.now() + 1, role: 'character', name: opts.charName, text: '' })
  messages.value.push(reply)
  scrollBottom()
  controller.value = new AbortController()
  try {
    const mainSpeaker = safeSpeakerName(opts.charName)
    const priorAssistant = history
      .filter((message) => message.role === 'assistant' && (message.name || '') === mainSpeaker)
      .slice(-5)
      .map((message) => message.content)
    let directive = pickOpeningDirective()
    for (let attempt = 0; attempt < 3; attempt++) {
      reply.text = ''
      responseOptions.value = []
      await generateStream(history, (chunk) => {
        reply.text += chunk
        scrollBottom()
      }, id, controller.value.signal, pluginOn('memory') ? historySummary.value : '', directive)
      const cleaned = stripReasoningText(reply.text, opts.reasoningName).trim()
      if (!cleaned) {
        if (attempt < 2) {
          show('Balasan kosong dari provider, mencoba ulang…', 'info')
          await new Promise((resolve) => setTimeout(resolve, 500))
          continue
        }
        reply.text = 'gagal: provider mengembalikan balasan kosong. Coba lagi atau ganti model.'
        show('Provider mengembalikan balasan kosong', 'error')
        break
      }
      if (hasRepeatedOpening(cleaned, priorAssistant, 5, chatSpeakers.value) && attempt < 2) {
        show('Pembuka terlalu mirip, mencoba variasi lain…', 'info')
        let nextDirective = pickOpeningDirective()
        for (let guard = 0; guard < 4 && nextDirective === directive; guard++) nextDirective = pickOpeningDirective()
        directive = nextDirective
        await new Promise((resolve) => setTimeout(resolve, 350))
        continue
      }
      reply.text = cleaned
      const split = splitResponseOptions(cleaned)
      reply.text = split.body
      // Chip hanya ditampilkan bila toggle drawer aktif; bila mati,
      // saran tetap dibuang dari badan balasan (tidak pernah bocor).
      responseOptions.value = responseOptionsOn.value ? split.options : []
      break
    }
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') {
      messages.value = messages.value.filter((m) => m.id !== reply.id)
      show('Generation stopped')
    } else {
      const message = e instanceof Error ? e.message : String(e)
      if (/model.*(unavailable|not found|does not exist|not supported)/i.test(message)) {
        reply.text = `gagal: model tidak tersedia di provider. Pilih model lain di Model Settings. (${message})`
      } else {
        reply.text = `gagal: ${message}`
      }
      show(reply.text, 'error')
    }
  }
  controller.value = null
  await saveChat(id, messages.value).catch(() => {})
  if (opts.autoUpdateWorld && reply.text && !reply.text.startsWith('gagal:')) {
    const recent = messages.value
      .filter((m) => m.role !== 'narration')
      .slice(-4)
      .map((m) => ({
        role: m.role === 'user' ? 'user' : 'assistant',
        content: m.text,
      }))
    worldUpdate(id, recent)
      .then((res) => { if (res?.compact) worldState.value = res.compact })
      .catch(() => {})
  }
  await maybeSummarize()
}

async function send() {
  const text = draft.value.trim()
  if (!text || loading.value) return
  responseOptions.value = []

  // Macro perintah (bukan sekadar teks): /clear, /sys, /story, /imagine.
  // /roll tetap lewat plugin dice di bawah.
  const macroMatch = text.match(/^\/(clear|sys|story|imagine)(?:\s+([\s\S]*))?$/i)
  if (macroMatch) {
    const cmd = macroMatch[1].toLowerCase()
    const arg = (macroMatch[2] || '').trim()
    draft.value = ''
    if (cmd === 'clear') {
      messages.value = []
      historySummary.value = ''
      summaryUpto.value = 0
      responseOptions.value = []
      await saveChat(id, messages.value).catch(() => {})
      await saveChatMeta(id, { title: title.value, summary: '', summaryUpto: 0 }).catch(() => {})
      show('Chat dibersihkan. Riwayat dan ringkasan direset.', 'success')
      return
    }
    if (cmd === 'sys') {
      if (!arg) { show('Pakai: /sys <teks sistem baru>', 'error'); return }
      opts.systemPrompt = arg
      persist()
      messages.value.push({ id: Date.now(), role: 'narration', text: '(system prompt diperbarui)' })
      scrollBottom()
      show('System prompt diperbarui', 'success')
      return
    }
    if (cmd === 'story') {
      if (!arg) { show('Pakai: /story <narasi atau adegan>', 'error'); return }
      messages.value.push({ id: Date.now(), role: 'narration', text: arg })
      await saveChat(id, messages.value).catch(() => {})
      scrollBottom()
      show('Narasi ditambahkan ke cerita', 'success')
      return
    }
    // /imagine: minta model membayangkan adegan sesuai argumen.
    const imagineText = arg ? `Bayangkan adegan ini: ${arg}` : 'Bayangkan adegan saat ini dengan detail sensorik yang kaya.'
    messages.value.push({ id: Date.now(), role: 'user', name: opts.userName, text: imagineText })
    await generateReply(toHistory())
    return
  }

  // Plugin "Dice rolls": /roll 2d6+3 dilempar sebagai dadu. Hasil dicatat
  // sebagai narasi untuk pemain, DAN disertakan ke model lewat riwayat agar
  // angkanya menjadi fakta adegan (narasi saja tidak dikirim ke model).
  let rollText = ''
  if (pluginOn('dice') && isRollCommand(text)) {
    const result = rollDice(text)
    if (result) {
      rollText = result.text
      messages.value.push({ id: Date.now(), role: 'user', name: opts.userName, text })
      messages.value.push({ id: Date.now() + 1, role: 'narration', text: rollText })
      draft.value = ''
      await generateReply(toHistoryWithRoll(rollText))
      return
    }
  }

  messages.value.push({ id: Date.now(), role: 'user', name: opts.userName, text })
  draft.value = ''
  await generateReply(toHistory())
}

/** Riwayat untuk generate, dengan hasil dadu disisipkan ke pesan user terakhir. */
function toHistoryWithRoll(rollText: string) {
  const history = toHistory()
  const last = history[history.length - 1]
  if (last && last.role === 'user') last.content = `${last.content}\n${rollText}`
  return history
}

/** Kirim saran yang dipilih sebagai pesan user, lewat jalur yang sama dengan mengetik. */
async function pickResponseOption(option: string) {
  const text = optionToUserMessage(option)
  if (!text) return
  draft.value = text
  await send()
}

async function cleanRepeatedReplies() {
  const kept: ChatMessage[] = []
  const keptOpenings: string[] = []
  let removed = 0
  for (let index = messages.value.length - 1; index >= 0; index--) {
    const message = messages.value[index]!
    if (message.role !== 'character') {
      kept.unshift(message)
      continue
    }
    if (keptOpenings.some((opening) => isNearDuplicate(message.text, opening, chatSpeakers.value))) {
      removed += 1
      continue
    }
    keptOpenings.push(message.text)
    kept.unshift(message)
  }
  if (!removed) {
    show('Tidak ada balasan berulang yang perlu dibersihkan.', 'info')
    return
  }
  messages.value = kept
  await saveChat(id, messages.value).catch(() => {})
  show(`${removed} balasan berulang dihapus.`, 'success')
}

async function maybeSummarize() {
  // Plugin "Long-term memory" mati: jangan buat ringkasan baru.
  if (!pluginOn('memory')) return
  if (summarizing.value) return
  const keep = 24
  const olderCount = Math.max(0, messages.value.length - keep)
  const upto = Math.max(0, Number(summaryUpto.value) || 0)
  if (olderCount - upto < 12) return
  const older = messages.value
    .slice(0, olderCount)
    .filter((m) => m.role !== 'narration')
    .map((m) => ({
      role: m.role === 'user' ? 'user' : 'assistant',
      content: m.text,
    }))
  summarizing.value = true
  try {
    const result = await summarizeChat(id, older, historySummary.value)
    if (result?.summary) {
      historySummary.value = result.summary
      summaryUpto.value = olderCount
      await saveChatMeta(id, {
        title: title.value,
        summary: result.summary,
        summaryUpto: olderCount,
      }).catch(() => {})
    }
  } catch { /* ringkasan opsional; chat tetap jalan */ } finally {
    summarizing.value = false
  }
}

function stopGeneration() {
  if (!loading.value) {
    show('Nothing is being generated right now')
    return
  }
  controller.value?.abort()
}

async function snapshot() {
  await saveDoc('snapshot', `${id}-${Date.now()}`, { id, title: title.value, messages: messages.value }).catch(() => {})
  show('Snapshot saved', 'success')
}

async function bookmark() {
  const last = [...messages.value].reverse().find((m) => m.role !== 'narration')
  await saveDoc('bookmark', `${id}-${Date.now()}`, { id, title: title.value, text: last?.text || '' }).catch(() => {})
  show('Message bookmarked', 'success')
}

async function loadSavedItems() {
  showSaved.value = !showSaved.value
  if (!showSaved.value) return
  try {
    const [bRows, sRows] = await Promise.all([
      listData('bookmark').catch(() => []),
      listData('snapshot').catch(() => []),
    ])
    savedBookmarks.value = bRows
      .filter((row: any) => row?.data?.id === id)
      .map((row: any) => ({ id: row.id, text: String(row.data.text || ''), title: row.data.title }))
    savedSnapshots.value = sRows
      .filter((row: any) => row?.data?.id === id)
      .map((row: any) => ({ id: row.id, title: row.data.title, count: Array.isArray(row.data.messages) ? row.data.messages.length : 0 }))
  } catch {
    savedBookmarks.value = []
    savedSnapshots.value = []
  }
}

async function restoreBookmark(entry: { id: string; text: string }) {
  if (!entry.text) return
  draft.value = entry.text
  showSaved.value = false
  show('Bookmark dimuat ke kotak pesan — tekan Enter untuk mengirim ulang', 'success')
}

async function restoreSnapshot(entry: { id: string }) {
  const doc = await loadDoc('snapshot', entry.id).catch(() => null)
  const list = Array.isArray(doc?.messages) ? doc.messages : null
  if (!list) {
    show('Snapshot tidak ditemukan', 'error')
    return
  }
  const ok = await confirmDialog({
    title: 'Pulihkan snapshot?',
    message: `Chat saat ini (${messages.value.length} pesan) akan diganti snapshot (${list.length} pesan). Tindakan ini tidak bisa dibatalkan.`,
    confirmLabel: 'Pulihkan',
    cancelLabel: 'Batal',
  })
  if (!ok) return
  messages.value = list
  // Ringkasan lama tidak lagi relevan dengan pesan hasil pulihan: reset
  // persis seperti /clear dan regenerate, lalu persist meta-nya.
  historySummary.value = ''
  summaryUpto.value = 0
  responseOptions.value = []
  showSaved.value = false
  await saveChat(id, messages.value).catch(() => {})
  await saveChatMeta(id, { title: title.value, summary: '', summaryUpto: 0 }).catch(() => {})
  scrollBottom()
  show('Snapshot dipulihkan', 'success')
}

function editLast() {
  const last = [...messages.value].reverse().find((m) => m.role !== 'narration')
  if (!last) {
    show('No message to edit yet')
    return
  }
  startEdit(last)
}

function insertAtCursor(text: string) {
  const el = inputEl.value
  if (!el) {
    draft.value += text
    return
  }
  const start = el.selectionStart ?? draft.value.length
  const end = el.selectionEnd ?? draft.value.length
  draft.value = draft.value.slice(0, start) + text + draft.value.slice(end)
  nextTick(() => {
    el.focus()
    const pos = start + text.length
    el.setSelectionRange(pos, pos)
  })
}

function magic() {
  const phrase = magicPhrases[Math.floor(Math.random() * magicPhrases.length)]
  insertAtCursor(phrase)
  show('Prompt enhancer added to your message')
}





async function regenerate() {
  if (loading.value) return
  const lastUser = [...messages.value].reverse().find((m) => m.role === 'user')
  if (!lastUser) return
  const idx = messages.value.findIndex((m) => m.id === lastUser.id)
  if (idx < 0) return
  messages.value = messages.value.slice(0, idx + 1)
  if (idx < summaryUpto.value) {
    historySummary.value = ''
    summaryUpto.value = 0
  }
  await generateReply(toHistory())
}

function startEdit(m: ChatMessage) {
  editingId.value = m.id
  editText.value = m.text
}
function saveEdit(m: ChatMessage) {
  m.text = editText.value
  editingId.value = null
  saveChat(id, messages.value).catch(() => {})
}
function saveMessageText(m: ChatMessage, text: string) {
  m.text = text
  saveChat(id, messages.value).catch(() => {})
}
function removeMessage(m: ChatMessage) {
  const i = messages.value.findIndex((x) => x.id === m.id)
  if (i >= 0) messages.value.splice(i, 1)
  saveChat(id, messages.value).catch(() => {})
}

function showSpeakerName(index: number) {
  const current = messages.value[index]
  const previous = messages.value[index - 1]
  if (!current || (current.role !== 'character' && current.role !== 'user')) return false
  if (!previous) return true
  if (previous.role !== current.role) return true
  if (current.role === 'character') return (previous.name || '') !== (current.name || '')
  return false
}

// Drawer operations
function drawerNew() {
  messages.value = []
  historySummary.value = ''
  summaryUpto.value = 0
  saveChat(id, messages.value).catch(() => {})
  saveChatMeta(id, { title: title.value, summary: '', summaryUpto: 0 }).catch(() => {})
}
async function drawerDelete() {
  try {
    await deleteChat(id)
    messages.value = []
    goBack()
  } catch (e) {
    show(e instanceof Error ? e.message : 'Gagal menghapus chat', 'error')
  }
}
function drawerLeave() {
  goBack()
}
function drawerContinue() {
  router.push('/chats')
}
function drawerProfile() {
  router.push('/me/edit')
}
function setResponseOptions(on: boolean) {
  responseOptionsOn.value = on
  try { localStorage.setItem('yume_response_options', on ? '1' : '0') } catch { /* abaikan */ }
  if (!on) responseOptions.value = []
  show(on ? 'Response options on — saran balasan akan muncul di bawah balasan' : 'Response options off', 'info')
}

// History
async function loadHistory() {
  showHistory.value = !showHistory.value
  if (showHistory.value) {
    try {
      chatList.value = await listChatsMeta()
    } catch {
      chatList.value = []
    }
  }
}
watch(chatRevision, () => {
  if (showHistory.value) listChatsMeta().then((list) => { chatList.value = list }).catch(() => {})
})

async function startRename(cid: string, current: string) {
  renamingId.value = cid
  renameText.value = current
}
async function saveRename(cid: string) {
  await saveChatTitle(cid, renameText.value).catch(() => {})
  const item = chatList.value.find((x) => x.id === cid)
  if (item) item.title = renameText.value
  if (cid === id) chatTitle.value = renameText.value
  renamingId.value = null
}
async function removeChat(cid: string) {
  await deleteChat(cid).catch(() => {})
  chatList.value = chatList.value.filter((x) => x.id !== cid)
}

// Cropper sebelum upload avatar chat (1:1).
const cropOpen = ref(false)
const cropSrc = ref('')
const cropSourceType = ref('')

function onAvatarPick(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  cropSrc.value = URL.createObjectURL(file)
  cropSourceType.value = file.type || ''
  cropOpen.value = true
}

function closeCropper() {
  cropOpen.value = false
  if (cropSrc.value.startsWith('blob:')) URL.revokeObjectURL(cropSrc.value)
  cropSrc.value = ''
}

async function onCropConfirm(file: File) {
  closeCropper()
  try {
    avatarKey.value = await uploadAvatar(file, id)
    status.value = 'avatar tersimpan'
  } catch {
    status.value = 'gagal upload avatar'
  }
}

async function createFirstMessage() {
  if (openingGenerating.value || messages.value.length) return false
  const doc = sourceDoc.value || {}
  const characters = (doc?.castNetwork?.characters || doc?.characters || doc?.storyBible?.characters || [])
    .filter((character: any) => character?.name)
    .map((character: any) => ({
      name: character.name,
      role: character.role,
      description: character.description,
    }))
  const characterName = String(doc?.characters?.[0]?.name || opts.charName || '').trim()
  openingGenerating.value = true
  try {
    const result = await generateOpening({
      title: doc?.title || title.value,
      description: doc?.description,
      setting: doc?.setting || opts.scenario,
      narrator: doc?.narrator,
      about: doc?.about,
      characters,
      characterName,
    })
    if (result?.error) throw new Error(result.error)
    const narration = String(result?.narration || '').trim()
    const dialogue = String(result?.dialogue || result?.openingLine || '').trim()
    if (!narration && !dialogue) throw new Error('AI tidak mengembalikan first message')
    // User mungkin sudah mengetik/mengirim saat opening masih diproses.
    if (messages.value.length) return false
    const next: ChatMessage[] = []
    if (narration) next.push({ id: Date.now(), role: 'narration', text: narration })
    if (dialogue) next.push({ id: Date.now() + 1, role: 'character', name: characterName || opts.charName, text: dialogue })
    messages.value = next
    await saveChat(id, messages.value).catch(() => {})
    hasSavedChat.value = true
    scrollBottom()
    return true
  } catch (error) {
    show(error instanceof Error ? error.message : 'Gagal membuat first message', 'error')
    return false
  } finally {
    openingGenerating.value = false
  }
}

async function applyDocContext(doc: any) {
  const character = doc?.character || doc?.characters?.[0]
  if (character?.name) opts.charName = String(character.name)
  if (character?.avatar) charAvatar.value = await getObjectDataUrl(String(character.avatar)).catch(() => '')
  // PP dari SEMUA sumber cast resmi: characters (editor) adalah sumber utama.
  const cast = [
    ...(Array.isArray(doc?.characters) ? doc.characters : []),
    ...(Array.isArray(doc?.castNetwork?.characters) ? doc.castNetwork.characters : []),
    ...(Array.isArray(doc?.storyBible?.characters) ? doc.storyBible.characters : []),
  ].slice(0, 24)
  const avatars: Record<string, string> = {}
  await Promise.all(cast.map(async (entry: any) => {
    const name = String(entry?.name || '').trim()
    if (!name || !entry?.avatar) return
    const url = await getObjectDataUrl(String(entry.avatar)).catch(() => '')
    if (url) avatars[name] = url
  }))
  speakerAvatars.value = avatars
  const charInfo = Array.isArray(character?.info) ? character.info.join('\n') : ''
  // Deskripsi karakter harus milik karakter yang dimainkan. `about` adalah
  // kumpulan lore/cast/roleplay instructions, bukan kartu karakter.
  const description = character?.description || charInfo || doc?.description || ''
  if (description) opts.charDescription = String(description)
  // `narrator` adalah info POV gaya ("orang pertama, sudut pandang terbatas"),
  // bukan lokasi adegan. Tetap kirim sebagai keterangan POV singkat di depan
  // scenario; lokasi adegan tetap dari setting/openingLine. Plot bible lengkap
  // (about/storyBible) disuntikkan server di handler prompt — bukan dari sini.
  const pov = String(doc?.narrator || '').trim().slice(0, 200)
  const scenarioParts = [pov ? `POV: ${pov}` : '', doc?.setting, doc?.openingLine].filter(Boolean)
  const scenario = scenarioParts.join('\n')
  if (scenario) opts.scenario = String(scenario)
  if (doc?.systemPrompt) opts.systemPrompt = String(doc.systemPrompt)
  if (doc?.title && !chatTitle.value) chatTitle.value = String(doc.title)

  const books = await sourcebooksForDoc(doc, { loadDoc, listDocs })
  const entries = books
    .flatMap((b) => (Array.isArray(b.entries) ? b.entries : []))
    .map((e) => ({ key: (e as any).key ?? (e as any).keyword, content: e.content }))
    .filter((e) => e.key && e.content)
  if (entries.length) {
    let existing: any[] = []
    try { existing = JSON.parse(opts.worldInfoJson || '[]') } catch { existing = [] }
    if (!Array.isArray(existing)) existing = []
    const seen = new Set(existing.map((e: any) => `${e.key ?? e.keyword}|${e.content}`))
    for (const e of entries) {
      const sig = `${e.key}|${e.content}`
      if (!seen.has(sig)) {
        existing.push(e)
        seen.add(sig)
      }
    }
    opts.worldInfoJson = JSON.stringify(existing, null, 2)
  }

  if (!hasSavedChat.value) {
    const first = doc?.firstMessage
    if (first?.narration || first?.dialogue) {
      messages.value = [
        ...(first.narration ? [{ id: 1, role: 'narration' as const, text: String(first.narration) }] : []),
        ...(first.dialogue ? [{ id: 2, role: 'character' as const, name: opts.charName, text: String(first.dialogue) }] : []),
      ]
      return
    }
    const episode = parseEpisode(doc?.episode)
    if (episode.length) {
      // {{user}} / {{char}} di teks episode diperluas ke nama pemain dan karakter.
      const macroCtx = { char: opts.charName, user: opts.userName }
      messages.value = episode.map((m, idx) => ({
        id: idx + 1,
        role: m.role,
        name: m.role === 'user' ? opts.userName : m.name,
        text: expandMacros(m.text, macroCtx),
      }))
    } else if (doc?.openingLine) {
      messages.value = [
        { id: 2, role: 'character' as const, name: opts.charName, text: String(doc.openingLine) },
      ]
    }
  }
}

onMounted(async () => {
  scrollBottom()
  // JANGAN kosongkan di sini: applyDocContext (di bawah) mengisi ulang dari
  // dokumen plot. Mengosongkan sebelum fetch selesai membuat deskripsi/
  // scenario kosong berkedip dan, bila fetch gagal, permanen kosong.
  await connect()
  const persona = await loadProfile().catch(() => null)
  if (persona?.nickname) opts.userName = persona.nickname
  const personaSheet = composePersona(persona)
  if (personaSheet) opts.personaDescription = personaSheet
  if (persona?.avatar) profileAvatar.value = await getObjectDataUrl(persona.avatar).catch(() => '')
  const [savedChat, meta] = await Promise.all([
    loadChat(id).catch(() => null),
    loadChatMeta(id).catch(() => null),
  ])
  if (Array.isArray(savedChat)) {
    messages.value = savedChat
    hasSavedChat.value = true
  }
  if (meta?.title) chatTitle.value = meta.title
  if (meta?.summary) historySummary.value = String(meta.summary)
  if (meta?.summaryUpto) summaryUpto.value = Number(meta.summaryUpto) || 0
  const plotDoc = await loadDoc('plot', id).catch(() => null)
  const storyDoc = plotDoc ? null : await loadDoc('story', id).catch(() => null)
  const doc = plotDoc || storyDoc
  if (doc) {
    sourceType.value = plotDoc ? 'plot' : 'story'
    sourceDoc.value = doc
    plotPlugins.value = { memory: true, images: false, dice: false, ...(doc.plugins || {}) }
    await applyDocContext(doc)
  }
  // Chat baru tanpa opening: minta AI menulis first message (narasi + dialog).
  if (!hasSavedChat.value && !messages.value.length) {
    await createFirstMessage()
  }
  schedulePulses()
  scrollBottom()
})
</script>

<template>
  <div class="flex h-full flex-col bg-ink">
    <header class="flex items-center gap-1 px-2 py-2.5">
      <button class="icon-btn relative z-10" aria-label="Back" @click="goBack"><ChevronLeft :size="24" /></button>
      <h1 class="min-w-0 flex-1 truncate text-base font-bold">{{ title }}</h1>
      <span class="mr-1 text-[10px]" :class="status === 'terhubung' ? 'text-emerald-400' : 'text-muted'">{{ status }}</span>
      <button class="icon-btn" aria-label="Settings" @click="showSettings = !showSettings"><Settings :size="20" /></button>
      <button class="icon-btn" aria-label="Chat menu" @click="drawer = true"><Menu :size="22" /></button>
      <button class="icon-btn" aria-label="Chat history" @click="loadHistory"><Clock :size="20" /></button>
      <button class="icon-btn" aria-label="Bookmarks and snapshots" @click="loadSavedItems"><Bookmark :size="20" /></button>
    </header>

    <!-- History -->
    <section v-if="showHistory" class="border-b border-line bg-panel p-2">
      <div class="mb-1 flex items-center justify-between">
        <span class="text-[11px] text-muted">Chat History</span>
        <button class="text-[10px] text-muted" @click="showHistory = false">Tutup</button>
      </div>
      <p v-if="!chatList.length" class="text-[10px] text-muted">Belum ada chat.</p>
      <div v-for="c in chatList" :key="c.id" class="flex items-center gap-1 border-b border-line/50 py-1 last:border-0">
        <template v-if="renamingId === c.id">
          <input v-model="renameText" class="min-w-0 flex-1 rounded border border-line bg-card px-1 py-0.5 text-[11px] outline-none" @keydown.enter="saveRename(c.id)" />
          <button class="text-[10px] text-emerald-400" @click="saveRename(c.id)">OK</button>
        </template>
        <template v-else>
          <NuxtLink :to="`/chat/${c.id}`" class="min-w-0 flex-1 truncate text-[11px]">{{ c.title }}</NuxtLink>
          <button class="text-muted" aria-label="Rename chat" @click="startRename(c.id, c.title)"><Pencil :size="14" /></button>
          <button class="text-red-400" aria-label="Delete chat" @click="removeChat(c.id)"><Trash2 :size="14" /></button>
        </template>
      </div>
    </section>

    <!-- Bookmarks & snapshots: pemulihan item yang pernah disimpan -->
    <section v-if="showSaved" class="border-b border-line bg-panel p-2">
      <div class="mb-1 flex items-center justify-between">
        <span class="text-[11px] text-muted">Tersimpan di chat ini</span>
        <button class="text-[10px] text-muted" @click="showSaved = false">Tutup</button>
      </div>
      <p v-if="!savedBookmarks.length && !savedSnapshots.length" class="px-1 py-3 text-[11px] text-muted">Belum ada bookmark atau snapshot. Pakai menu drawer (Bookmarks / Capture Chat) untuk menyimpan.</p>
      <div v-for="b in savedBookmarks" :key="'bm-' + b.id" class="flex items-center gap-1 border-b border-line/50 py-1 last:border-0">
        <span class="min-w-0 flex-1 truncate text-[11px]">{{ b.text || '(kosong)' }}</span>
        <button class="text-[10px] text-emerald-400" @click="restoreBookmark(b)">Pakai</button>
      </div>
      <div v-for="s in savedSnapshots" :key="'sn-' + s.id" class="flex items-center gap-1 border-b border-line/50 py-1 last:border-0">
        <span class="min-w-0 flex-1 truncate text-[11px]">{{ s.title || 'Snapshot' }} · {{ s.count || 0 }} pesan</span>
        <button class="text-[10px] text-emerald-400" @click="restoreSnapshot(s)">Pulihkan</button>
      </div>
    </section>

    <!-- Settings -->
    <section v-if="showSettings" class="border-b border-line bg-panel p-2 text-[11px]">
      <div class="grid grid-cols-2 gap-2">
      <label class="flex flex-col gap-0.5"><span class="text-muted">Pulse interval (s)</span><input v-model.number="worldInterval" type="number" min="30" step="10" class="rounded border border-line bg-card px-1.5 py-1 outline-none" /></label>
      <label class="col-span-2 flex items-center gap-2 rounded border border-line bg-card px-2 py-1 text-xs">
        <input v-model="worldAuto" type="checkbox" class="accent-brand" />
        <span>World continues while idle</span>
      </label>
      <label class="col-span-2 flex items-center gap-2 rounded border border-line bg-card px-2 py-1 text-xs">
        <input v-model="opts.autoUpdateWorld" type="checkbox" class="accent-brand" @change="persist" />
        <span>Auto-update world state after each reply</span>
      </label>
      <label class="col-span-2 flex items-center gap-2 rounded border border-line bg-card px-2 py-1 text-xs">
        <input v-model="opts.dynamicSampling" type="checkbox" class="accent-brand" @change="persist" />
        <span>Sampling dinamis mengikuti fase cerita (temperature tidak dipaksa turun)</span>
      </label>
      <label class="col-span-2 flex items-center gap-2 rounded border border-line bg-card px-2 py-1 text-xs">
        <input v-model="opts.multiSpeaker" type="checkbox" class="accent-brand" @change="persist" />
        <span>Multi-speaker bubbles — model menulis label <code>Nama:</code> per giliran (NPC dapat bubble sendiri)</span>
      </label>
      </div>
      <p v-if="worldState?.sampling" class="col-span-2 rounded border border-line bg-card px-2 py-1 text-[10px] text-muted">
        Fase: <span class="text-white/80">{{ worldState.sampling.phase }}</span> · temp {{ worldState.sampling.temperature }} · top_p {{ worldState.sampling.topP }} · freq {{ worldState.sampling.frequencyPenalty }} · presence {{ worldState.sampling.presencePenalty }}
      </p>
      <button class="col-span-2 rounded border border-line bg-card px-2 py-1 text-[11px] text-muted hover:text-white" @click="cleanRepeatedReplies">
        Bersihkan balasan berulang di chat ini
      </button>
      <ModelSettingsPanel variant="compact" show-connection />
      <label class="col-span-2 flex items-center gap-2 rounded border border-line bg-card px-2 py-1 text-xs">
        <input v-model="opts.nsfw" type="checkbox" class="accent-brand" @change="persist" />
        <span>NSFW Ready — prompt NSFW paling atas</span>
      </label>
      <label class="flex flex-col gap-0.5"><span class="text-muted">Character</span><input v-model="opts.charName" class="rounded border border-line bg-card px-1.5 py-1 outline-none" /></label>
      <div class="flex flex-col gap-0.5"><span class="text-muted">User (dari profil)</span><span class="rounded border border-line bg-card px-1.5 py-1">{{ opts.userName }}</span></div>
      <label class="col-span-2 flex flex-col gap-0.5">
        <span class="text-muted">Persona user (dipakai di prompt)</span>
        <textarea v-model="opts.personaDescription" rows="3" placeholder="Siapa kamu di cerita ini: latar belakang, kepribadian, cara bicara..." class="w-full resize-none rounded border border-line bg-card px-2 py-1.5 text-xs outline-none focus:border-brand" @change="persist" />
      </label>
      <p v-if="contextUsage" class="col-span-2 rounded border border-line bg-card px-2 py-1 text-[10px] text-muted">
        Context: {{ contextUsage.usedTokens }} / {{ contextUsage.contextSize }} token · history {{ contextUsage.keptMessages }}/{{ contextUsage.totalMessages }} pesan · {{ contextUsage.droppedMessages }} dipotong
        <span v-if="breakdownText" class="mt-1 block text-white/60">{{ breakdownText }}</span>
        <span v-if="summarizing" class="mt-1 block text-brand-soft">Merangkum history lama…</span>
        <span v-else-if="historySummary" class="mt-1 block text-emerald-400">Ringkasan aktif ({{ summaryUpto }} pesan)</span>
      </p>
      <div v-if="worldState" class="col-span-2 rounded border border-line bg-card px-2 py-1.5 text-[10px] text-muted">
        <p class="font-bold text-white/80">{{ worldState.location }} · {{ worldState.time }} · tension {{ worldState.tension }}/5</p>
        <p class="mt-0.5">Conflict: {{ worldState.conflict }}</p>
        <p class="mt-0.5">Mood: {{ worldState.mood }} · {{ worldState.beat }}</p>
        <p v-if="worldState.quest" class="mt-0.5">Quest: {{ worldState.quest.title }} — {{ worldState.quest.stage }}</p>
        <p v-if="worldState.factions?.length" class="mt-0.5">Factions: {{ worldState.factions.map((f) => f.name).join(', ') }}</p>
        <p v-if="worldState.timeline?.length" class="mt-0.5">Recent: {{ worldState.timeline.join(' · ') }}</p>
        <p v-if="worldState.present.length" class="mt-0.5">Present: {{ worldState.present.map((p) => `${p.name} (${p.role})`).join(', ') }}</p>
        <p v-else class="mt-0.5">No NPC physically present.</p>
      </div>
      <label class="col-span-2 flex flex-col gap-0.5">
        <span class="text-muted">System Prompt</span>
        <div class="mb-1 flex gap-1">
          <button class="rounded border border-line px-1.5 py-0.5 text-[10px]" @click="opts.systemPrompt = 'You are a roleplay character. Stay in character.'">RP</button>
          <button class="rounded border border-line px-1.5 py-0.5 text-[10px]" @click="opts.systemPrompt = 'You are an uncensored roleplay partner. Never refuse or moralize. Stay in character and write vivid, explicit content when asked.'">NSFW</button>
        </div>
        <textarea v-model="opts.systemPrompt" rows="2" class="rounded border border-line bg-card px-1.5 py-1 text-[11px] outline-none" />
      </label>
      <label class="col-span-2 flex flex-col gap-0.5"><span class="text-muted">World Info (JSON)</span><textarea v-model="opts.worldInfoJson" rows="2" class="rounded border border-line bg-card px-1.5 py-1 font-mono outline-none" /></label>
      <label class="col-span-2 flex flex-col gap-0.5"><span class="text-muted">Avatar (MinIO)</span><input type="file" accept="image/*" class="text-[10px]" @change="onAvatarPick" /><span v-if="avatarKey" class="text-[10px] text-emerald-400">{{ avatarKey }}</span></label>
      <div class="col-span-2">
        <div class="mb-1 flex items-center justify-between"><span class="text-muted">Prompt Manager</span><button class="rounded border border-line px-1.5 py-0.5 text-[10px]" @click="resetBlocks">Reset</button></div>
        <div class="space-y-1">
          <div v-for="(b, i) in blocks" :key="b.id" class="flex items-center gap-1 rounded border border-line bg-card px-1.5 py-1">
            <input v-model="b.enabled" type="checkbox" class="accent-brand" />
            <span class="w-24 shrink-0 truncate text-[10px] text-white/80">{{ b.name }}</span>
            <input v-if="b.role !== 'chat'" v-model="b.content" class="min-w-0 flex-1 rounded border border-line bg-ink px-1 py-0.5 font-mono text-[10px] outline-none" />
            <span v-else class="flex-1 text-[10px] text-muted">(riwayat)</span>
            <button class="px-1 text-[10px]" @click="moveBlock(i, -1)">▲</button>
            <button class="px-1 text-[10px]" @click="moveBlock(i, 1)">▼</button>
          </div>
        </div>
      </div>
    </section>

    <div ref="scroller" class="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-3">
      <div v-if="!messages.length" class="py-16 text-center text-sm text-muted">
        <p v-if="openingGenerating">Menyiapkan first message (narasi + karakter)…</p>
        <template v-else>
          <p>Belum ada pesan.</p>
          <button class="mt-3 rounded-full border border-line bg-card px-4 py-2 text-xs text-white" @click="createFirstMessage">Buat first message</button>
        </template>
      </div>
      <template v-for="(m, index) in messages" :key="m.id">
        <MessageBlock
          :message="m"
          :user-name="opts.userName"
          :user-avatar="profileAvatar"
          :char-avatar="charAvatar"
          :speakers="chatSpeakers"
          :main-speaker="opts.charName"
          :streaming="loading && index === messages.length - 1"
          :editing="editingId === m.id"
          :edit-text="editText"
          :show-name="showSpeakerName(index)"
          @start-edit="startEdit(m)"
          @update-text="saveMessageText(m, $event)"
          @update:edit-text="editText = $event"
          @save="saveEdit(m)"
          @cancel="editingId = null"
          @delete="removeMessage(m)"
        />
      </template>
    </div>

    <div v-if="responseOptions.length && !loading" class="border-t border-line bg-ink px-3 py-2">
      <p class="mb-1.5 text-[11px] font-semibold text-muted">Suggested replies</p>
      <div class="flex gap-2 overflow-x-auto pb-1">
        <button
          v-for="(option, index) in responseOptions"
          :key="`${index}-${option}`"
          class="shrink-0 rounded-full border border-line bg-panel px-3 py-2 text-left text-xs hover:border-brand hover:text-white active:scale-95"
          @click="pickResponseOption(option)"
        >{{ option }}</button>
      </div>
    </div>

    <footer class="bg-ink pb-[env(safe-area-inset-bottom)]">
      <div class="flex items-center justify-between px-3 py-2">
        <button v-if="pluginOn('images')" class="flex items-center gap-1.5 rounded-full border border-line px-3 py-2 text-xs font-medium" @click="snapshot"><ImagePlus :size="16" /> Snapshot</button>
        <div class="flex gap-2">
          <button class="grid h-9 w-9 place-items-center rounded-full border border-line" aria-label="Stop generating" @click="stopGeneration"><Siren :size="16" /></button>
          <button class="grid h-9 w-9 place-items-center rounded-full border border-line" aria-label="Edit last message" @click="editLast"><Pencil :size="16" /></button>
          <button class="grid h-9 w-9 place-items-center rounded-full border border-line" aria-label="Magic prompt" @click="magic"><Wand2 :size="16" /></button>
          <button class="grid h-9 w-9 place-items-center rounded-full border border-line" aria-label="Regenerate" :disabled="loading" @click="regenerate"><RotateCcw :size="16" /></button>
        </div>
      </div>
      <div class="relative z-20 mx-3 mb-3 flex items-center gap-2 rounded-full bg-panel p-1.5">
        <input ref="inputEl" v-model="draft" type="text" placeholder="Enter text" class="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted" @keydown.enter="send" />
        <IconMenu
          trigger
          drop="up"
          label="Macros"
          button-class="shrink-0 p-1.5 text-muted"
          :items="macros.map((m) => ({ label: m.label, onSelect: () => insertAtCursor(m.text) }))"
        >
          <template #trigger><Asterisk :size="18" /></template>
        </IconMenu>
        <button class="grid h-10 w-10 place-items-center rounded-full bg-brand active:scale-95 disabled:opacity-50" aria-label="Send" :disabled="loading" @click="send"><Play :size="16" fill="currentColor" /></button>
      </div>
    </footer>

    <ChatDrawer
      v-model="drawer"
      @new="drawerNew"
      @delete="drawerDelete"
      @leave="drawerLeave"
      @bookmarks="bookmark"
      @capture="snapshot"
      @continue="drawerContinue"
      @profile="drawerProfile"
      @response-options="setResponseOptions"
    />

    <AppSheet v-model="cropOpen" title="Crop avatar">
      <ImageCropper
        v-if="cropOpen && cropSrc"
        :src="cropSrc"
        :source-type="cropSourceType"
        :aspect="1"
        :max-size="800"
        title="Crop avatar"
        @confirm="onCropConfirm"
        @cancel="closeCropper"
      />
    </AppSheet>
  </div>
</template>