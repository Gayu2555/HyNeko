<script setup lang="ts">
import {
  X, Plus, ChevronUp, ChevronDown, Save, Trash2, WandSparkles, ImagePlus, GripVertical,
  Ellipsis, Calendar, Clock, MapPin, CloudSun, Clapperboard, Smile, Heart, Shirt, MoveUpRight, Target, Users,
  Eye, Image, Send, Undo2, MessageCircleQuestion, SlidersHorizontal,
} from 'lucide-vue-next'
import { usePlotDraft, draftLength } from '~/composables/useDraft'
import { useLibrary } from '~/composables/useLibrary'
import { parseEpisode } from '~/composables/usePlotStory'
import { WRITING_STYLES } from '~/packages/st-core/src/index.js'
import { parseInlineMarkdown } from '~/utils/chatRender'

definePageMeta({ layout: 'wide', middleware: ['auth'], auth: true })

type EpisodeMessage = { role: 'narration' | 'character' | 'user'; name?: string; text: string }

const d = usePlotDraft()
const router = useRouter()
const route = useRoute()
const { show } = useToast()
const { saveDoc, loadDocWithMeta, deleteDoc, architect, uploadAvatar, getObjectDataUrl } = useApi()
const { sourcebooks: libraryBooks, load: loadLibrary } = useLibrary()
const profile = useProfile()

const tabs = ['Prompt', 'Sourcebook', 'Style', 'Plugins', 'Episode', 'About', 'Setup'] as const
type Tab = typeof tabs[number]
const required = new Set<Tab>(['Prompt', 'Episode'])
const tab = ref<Tab>('Prompt')

const advanced = ref(true)
const rewriting = ref(false)
const baseUpdatedAt = ref(0)
const savedAt = ref('')
const avatarCache = reactive<Record<string, string>>({})
const avatarInput = ref<HTMLInputElement | null>(null)
const uploadingAvatar = ref(-1)
let pendingAvatarIndex = -1

// ---------- Episode sebagai daftar pesan ----------
const episodeMessages = ref<EpisodeMessage[]>([])
const EPISODE_MAX = 3300

function loadEpisode(value: string) {
  episodeMessages.value = parseEpisode(value)
}

function serializeEpisode() {
  return episodeMessages.value
    .map((m) => {
      const body = m.text.replace(/\s*\n+\s*/g, ' ')
      if (m.role === 'narration') return `*${body.replace(/\*/g, '')}*`
      if (m.role === 'user') return `{{user}}: ${body}`
      return `${(m.name || 'Character').replace(/:/g, '')}: ${body}`
    })
    .join('\n')
    .slice(0, EPISODE_MAX)
}

function syncEpisode() {
  d.value.episode = serializeEpisode()
}

const episodeChars = computed(() => d.value.episode.length)

const composerTab = ref<'Narrator' | 'User' | 'Character'>('Narrator')
const composerText = ref('')

function addEpisodeMessage() {
  const body = composerText.value.trim()
  if (!body) return
  if (composerTab.value === 'Narrator') {
    episodeMessages.value.push({ role: 'narration', text: body })
  } else if (composerTab.value === 'User') {
    episodeMessages.value.push({ role: 'user', text: body })
  } else {
    const name = d.value.characters[0]?.name?.trim() || 'Character'
    episodeMessages.value.push({ role: 'character', name, text: body })
  }
  composerText.value = ''
  syncEpisode()
}

function removeEpisodeMessage(index: number) {
  episodeMessages.value.splice(index, 1)
  syncEpisode()
}

function insertUserToken() {
  composerText.value = `${composerText.value}{{user}}`
}

function episodeSpeaker(m: EpisodeMessage) {
  if (m.role === 'narration') return 'Narrator'
  if (m.role === 'user') return (profile.value.nickname || 'User')
  return m.name || 'Character'
}

// ---------- Sourcebook terhubung ----------
const sourcebookSheet = ref(false)
function disconnectBook(title: string) {
  const index = d.value.sourcebooks.indexOf(title)
  if (index >= 0) d.value.sourcebooks.splice(index, 1)
}

// ---------- Style toggles ----------
const styleGroups = [
  { title: 'Environment', icon: null, items: [
    { key: 'date', label: 'Date', icon: Calendar },
    { key: 'time', label: 'Time', icon: Clock },
    { key: 'place', label: 'Place', icon: MapPin },
    { key: 'weather', label: 'Weather', icon: CloudSun },
    { key: 'scene', label: 'Scene', icon: Clapperboard },
  ] },
  { title: 'Characters', icon: null, items: [
    { key: 'mood', label: 'Mood', icon: Smile },
    { key: 'condition', label: 'Condition', icon: Heart },
    { key: 'outfit', label: 'Outfit', icon: Shirt },
    { key: 'position', label: 'Position', icon: MoveUpRight },
    { key: 'goal', label: 'Goal', icon: Target },
    { key: 'relationship', label: 'Relationship', icon: Users },
  ] },
]
const styleDefaults: Record<string, boolean> = { userResponses: false }
for (const group of styleGroups) for (const item of group.items) styleDefaults[item.key] = false

function styleFlag(key: string): boolean {
  const flags = (d.value as any).styleFlags
  return Boolean(flags && flags[key])
}
function toggleStyleFlag(key: string) {
  const next = { ...styleDefaults, ...((d.value as any).styleFlags || {}) }
  next[key] = !next[key]
  ;(d.value as any).styleFlags = next
}

// ---------- Karakter ----------
function characterAvatar(character: any) {
  const key = String(character?.avatar || '')
  return key ? avatarCache[key] || '' : ''
}
async function ensureCharacterAvatar(key: string) {
  if (!key || avatarCache[key]) return
  const url = await getObjectDataUrl(key).catch(() => '')
  if (url) avatarCache[key] = url
}
function ensureAllCharacterAvatars() {
  for (const character of d.value.characters) ensureCharacterAvatar(String(character?.avatar || ''))
}
function pickCharacterAvatar(index: number) {
  pendingAvatarIndex = index
  avatarInput.value?.click()
}
// Cropper sebelum upload foto karakter (1:1).
const cropOpen = ref(false)
const cropSrc = ref('')
const cropSourceType = ref('')
const cropTarget = ref<{ kind: 'character'; index: number } | { kind: 'cover' } | null>(null)
const cropAspect = computed(() => (cropTarget.value?.kind === 'cover' ? 0.75 : 1))
const cropTitle = computed(() => (cropTarget.value?.kind === 'cover' ? 'Crop cover' : 'Crop foto karakter'))
const cropMaxSize = computed(() => (cropTarget.value?.kind === 'cover' ? 1200 : 800))

function openCropper(file: File, target: { kind: 'character'; index: number } | { kind: 'cover' }) {
  cropTarget.value = target
  cropSrc.value = URL.createObjectURL(file)
  cropSourceType.value = file.type || ''
  cropOpen.value = true
}

function closeCropper() {
  cropOpen.value = false
  if (cropSrc.value.startsWith('blob:')) URL.revokeObjectURL(cropSrc.value)
  cropSrc.value = ''
  cropTarget.value = null
}

async function onCropConfirm(file: File) {
  const target = cropTarget.value
  closeCropper()
  if (!target) return
  if (target.kind === 'cover') {
    uploadingCover.value = true
    try {
      const key = await uploadAvatar(file, `plot-cover-${docId.value}-${Date.now()}`)
      d.value.coverImage = key
      avatarCache[key] = URL.createObjectURL(file)
      show('Cover image tersimpan', 'success')
    } catch (error) {
      show(error instanceof Error ? error.message : 'Gagal mengunggah cover', 'error')
    } finally {
      uploadingCover.value = false
    }
    return
  }
  const index = target.index
  const character = d.value.characters[index]
  if (!character) return
  uploadingAvatar.value = index
  try {
    const key = await uploadAvatar(file, `plot-char-${docId.value}-${index}`)
    character.avatar = key
    avatarCache[key] = URL.createObjectURL(file)
    show('Foto karakter tersimpan', 'success')
  } catch (error) {
    show(error instanceof Error ? error.message : 'Gagal mengunggah foto', 'error')
  } finally {
    uploadingAvatar.value = -1
  }
}

function onCharacterAvatar(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const index = pendingAvatarIndex
  if (!d.value.characters[index]) return
  openCropper(file, { kind: 'character', index })
}
function clearCharacterAvatar(index: number) {
  const character = d.value.characters[index]
  if (character) character.avatar = ''
}

// ---------- Media episode ----------
const mediaInput = ref<HTMLInputElement | null>(null)
const uploadingMedia = ref(false)
const EPISODE_MEDIA_MAX = 5

function ensureMediaArray() {
  if (!Array.isArray(d.value.episodeMedia)) d.value.episodeMedia = []
  return d.value.episodeMedia
}
async function ensureMediaUrls() {
  for (const key of ensureMediaArray()) ensureCharacterAvatar(String(key || ''))
}
function pickMedia() {
  if (ensureMediaArray().length >= EPISODE_MEDIA_MAX) {
    show(`Maksimal ${EPISODE_MEDIA_MAX} gambar`, 'error')
    return
  }
  mediaInput.value?.click()
}
async function onMediaPicked(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  uploadingMedia.value = true
  try {
    const key = await uploadAvatar(file, `plot-media-${docId.value}-${Date.now()}`)
    ensureMediaArray().push(key)
    avatarCache[key] = URL.createObjectURL(file)
    show('Gambar ditambahkan ke episode', 'success')
  } catch (error) {
    show(error instanceof Error ? error.message : 'Gagal mengunggah gambar', 'error')
  } finally {
    uploadingMedia.value = false
  }
}
function removeMedia(index: number) {
  ensureMediaArray().splice(index, 1)
}

// ---------- Cover image ----------
const coverInput = ref<HTMLInputElement | null>(null)
const uploadingCover = ref(false)
// avatarCache dipakai bersama: key object storage → data URL.
const coverImageUrl = computed(() => avatarCache[String(d.value.coverImage || '')] || '')

function ensureCoverUrl() {
  ensureCharacterAvatar(String(d.value.coverImage || ''))
}

function pickCoverImage() {
  coverInput.value?.click()
}
function onCoverPicked(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  openCropper(file, { kind: 'cover' })
}
function clearCoverImage() {
  d.value.coverImage = ''
}

// ---------- Hashtags (disimpan di d.tags, satu sumber dengan search & preview) ----------
const HASHTAG_MAX = 10
const hashtagOpen = ref(false)
const hashtagDraft = ref('')
const hashtagList = computed(() => String(d.value.tags || '').split(',').map((t) => t.trim()).filter(Boolean))
const hashtagError = ref('')

function removeHashtag(index: number) {
  const next = hashtagList.value.filter((_, i) => i !== index)
  d.value.tags = next.join(', ')
}
function openHashtagSheet() {
  hashtagDraft.value = hashtagList.value.join(', ')
  hashtagError.value = ''
  hashtagOpen.value = true
}
function confirmHashtags() {
  const next = hashtagDraft.value.split(',').map((t) => t.trim().replace(/^#+/, '')).filter(Boolean)
  if (next.length > HASHTAG_MAX) {
    hashtagError.value = `Maksimal ${HASHTAG_MAX} hashtag`
    return
  }
  d.value.tags = [...new Set(next)].join(', ')
  hashtagOpen.value = false
}

// ---------- About flags ----------
const ABOUT_FLAG_DEFAULTS = { customIntro: false, showExamples: false, creatorComments: false }
function aboutFlag(key: keyof typeof ABOUT_FLAG_DEFAULTS): boolean {
  const flags = (d.value as any).aboutFlags
  return Boolean(flags && flags[key])
}
function toggleAboutFlag(key: keyof typeof ABOUT_FLAG_DEFAULTS) {
  const next = { ...ABOUT_FLAG_DEFAULTS, ...((d.value as any).aboutFlags || {}) }
  next[key] = !next[key]
  ;(d.value as any).aboutFlags = next
}

const introLines = computed(() => {
  const source = String(d.value.customIntro || '').trim()
  if (!source) return []
  return source.split('\n').map((line) => parseInlineMarkdown(line))
})

const showPreview = ref(false)
const used = computed(() => draftLength(d.value))
const canSave = computed(() => d.value.title.trim().length > 0)
const canPublish = computed(() => canSave.value && d.value.episode.trim().length > 0)

const editId = computed(() => (route.query.id ? String(route.query.id) : ''))
const docId = computed(() => editId.value || d.value.title.trim().toLowerCase().replace(/\s+/g, '-'))

onMounted(async () => {
  // Hasil wizard diarahkan ke tab Prompt (?tab=Prompt): quests deklaratif
  // hanya bisa diisi di sana sebelum publish.
  const requestedTab = String(route.query.tab || '')
  if ((tabs as readonly string[]).includes(requestedTab)) tab.value = requestedTab as Tab
  loadLibrary()
  if (!editId.value) {
    loadEpisode(d.value.episode)
    ensureAllCharacterAvatars()
    ensureMediaUrls()
    ensureCoverUrl()
    return
  }
  const loaded = await loadDocWithMeta('plot', editId.value).catch(() => null)
  const doc = loaded?.data
  if (!doc) {
    show('Plot not found', 'error')
    return
  }
  baseUpdatedAt.value = Number(loaded?.updatedAt) || 0
  if (loaded?.updatedAt) savedAt.value = new Date(loaded.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  d.value = {
    ...d.value,
    ...doc,
    characters: Array.isArray(doc.characters) && doc.characters.length ? doc.characters : d.value.characters,
    sourcebooks: Array.isArray(doc.sourcebooks) ? doc.sourcebooks : d.value.sourcebooks,
    plugins: { ...d.value.plugins, ...(doc.plugins || {}) },
    styleFlags: { ...(doc.styleFlags || {}) },
    episodeMedia: Array.isArray(doc.episodeMedia) ? doc.episodeMedia.filter(Boolean) : [],
    coverImage: String(doc.coverImage || ''),
    headline: String(doc.headline || ''),
    aboutFlags: { ...ABOUT_FLAG_DEFAULTS, ...(doc.aboutFlags || {}) },
    customIntro: String(doc.customIntro || ''),
    examples: String(doc.examples || ''),
    creatorComments: String(doc.creatorComments || ''),
    quests: Array.isArray(doc.quests) ? doc.quests : d.value.quests,
  }
  questDrafts.value = draftsFromQuests(d.value.quests || [])
  loadEpisode(d.value.episode)
  ensureAllCharacterAvatars()
  ensureMediaUrls()
  ensureCoverUrl()
})

// Satu sumber bersama dengan prompt-builder, supaya nama gaya di UI selalu
// sama dengan yang dikenali server.
const styles = WRITING_STYLES
const plugins = [
  { key: 'memory', name: 'Long-term memory', desc: 'Keeps key facts across long chats. When off, no summary is made or sent to the model.' },
  { key: 'images', name: 'Snapshots', desc: 'Shows the Snapshot button in chat for saving a scene.' },
  { key: 'dice', name: 'Dice rolls', desc: 'Lets players type /roll 2d6+3 in chat. The result becomes a fact in the scene.' },
]

const recommended = [
  { title: 'Immersion Book', author: '@MoonVeilDolly' },
  { title: 'Master Memory', author: '@CamiluvSillies' },
  { title: 'Peaky Blinders', author: '@MoonVeilDolly' },
  { title: 'AI memory', author: '@MoonVeilDolly' },
  { title: 'RP Rule Book', author: '@MoonVeilDolly' },
  { title: 'Red Dead Redemption', author: '@Time.traveler2500' },
]
const toggleBook = (t: string) => {
  if (!d.value.sourcebooks.includes(t) && d.value.sourcebooks.length >= 5) {
    show('Maksimal 5 sourcebook', 'error')
    return
  }
  const i = d.value.sourcebooks.indexOf(t)
  i >= 0 ? d.value.sourcebooks.splice(i, 1) : d.value.sourcebooks.push(t)
}
const addCharacter = () => d.value.characters.push({ name: '', images: 0 })
const removeCharacter = (i: number) => d.value.characters.length > 1 && d.value.characters.splice(i, 1)

// Quest deklaratif editor: state lokal (termasuk quest berjudul kosong
// yang sedang diketik), dikonversi ke format engine hanya saat simpan.
// Hanya quest BERJUDUL yang disimpan; engine tidak mengarang sisanya.
const questDrafts = ref<{ title: string; stakes: string; stagesText: string }[]>([])

function questsFromDrafts() {
  return questDrafts.value
    .map((q) => ({
      title: q.title.trim().slice(0, 80),
      stakes: q.stakes.trim().slice(0, 240),
      stages: q.stagesText.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 12),
    }))
    .filter((q) => q.title)
}

function draftsFromQuests(list: any[]) {
  return (Array.isArray(list) ? list : []).map((q: any) => ({
    title: String(q?.title || ''),
    stakes: String(q?.stakes || ''),
    stagesText: Array.isArray(q?.stages) ? q.stages.join('\n') : String(q?.stages || ''),
  }))
}

const addQuest = () => questDrafts.value.push({ title: '', stakes: '', stagesText: '' })
const removeQuest = (i: number) => questDrafts.value.splice(i, 1)

function docMeta(published = false) {
  return {
    id: docId.value,
    updated: Date.now(),
    published,
    ...(published ? { released: new Date().toISOString().slice(0, 10).replace(/-/g, '.') } : {}),
    creator: { name: profile.value.nickname, handle: `@${profile.value.id}` },
  }
}
function markSaved(updatedAt?: number) {
  if (updatedAt) savedAt.value = new Date(updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

async function saveDraft() {
  if (!canSave.value) return
  try {
    const result = await saveDoc('plot', docId.value, { ...d.value, quests: questsFromDrafts(), ...docMeta(false) }, baseUpdatedAt.value || undefined)
    if (result?.updatedAt) {
      baseUpdatedAt.value = result.updatedAt
      markSaved(result.updatedAt)
    }
    show('Draft saved', 'success')
  } catch (e) {
    show(e instanceof Error ? e.message : 'Gagal menyimpan draft', 'error')
  }
}
async function publish() {
  if (!canPublish.value) return
  try {
    const result = await saveDoc('plot', docId.value, { ...d.value, quests: questsFromDrafts(), ...docMeta(true) }, baseUpdatedAt.value || undefined)
    if (result?.updatedAt) {
      baseUpdatedAt.value = result.updatedAt
      markSaved(result.updatedAt)
    }
    show('Plot published', 'success')
    router.push(`/story/${docId.value}`)
  } catch (e) {
    show(e instanceof Error ? e.message : 'Gagal publish', 'error')
  }
}
async function rewritePlain() {
  if (rewriting.value) return
  rewriting.value = true
  try {
    const input = JSON.stringify({ description: d.value.description, about: d.value.about, episode: d.value.episode, narrator: d.value.narrator })
    const result = await architect({ action: 'rewrite', stage: 'description', input })
    const data = result?.data || {}
    let changed = false
    for (const key of ['description', 'about', 'episode', 'narrator'] as const) {
      if (typeof data[key] === 'string' && data[key].trim()) {
        d.value[key] = data[key]
        changed = true
      }
    }
    if (changed) loadEpisode(d.value.episode)
    show(changed ? 'Story Bible ditulis ulang dengan gaya lugas' : 'AI tidak mengembalikan field yang bisa diperbarui', changed ? 'success' : 'error')
  } catch (e) {
    show(e instanceof Error ? e.message : 'Gagal menulis ulang Story Bible', 'error')
  } finally {
    rewriting.value = false
  }
}
async function discard() {
  const ok = await confirmDialog({ title: 'Buang perubahan?', message: 'Semua perubahan yang belum disimpan akan hilang.', confirmLabel: 'Buang', tone: 'danger' })
  if (!ok) return
  d.value = {
    title: '', description: '', setting: '', narrator: '', openingLine: '',
    characters: [{ name: '', images: 0 }],
    sourcebooks: [], style: 'Balanced',
    plugins: { memory: true, images: false, dice: false },
    episode: '', about: '', disclaimer: '', visibility: 'Public', tags: '',
    cover: 'from-indigo-500 via-violet-600 to-slate-900', category: 'Featured',
    styleFlags: {}, episodeMedia: [],
    coverImage: '', headline: '',
    aboutFlags: { ...ABOUT_FLAG_DEFAULTS }, customIntro: '', examples: '', creatorComments: '',
  }
  loadEpisode('')
  show('Changes discarded')
}
async function removePlot() {
  if (!editId.value) return
  const ok = await confirmDialog({ title: 'Hapus plot?', message: 'Plot ini akan dihapus permanen.', confirmLabel: 'Hapus', tone: 'danger' })
  if (!ok) return
  try {
    await deleteDoc('plot', editId.value)
    show('Plot deleted', 'success')
    router.replace('/plots')
  } catch (e) {
    show(e instanceof Error ? e.message : 'Gagal menghapus plot', 'error')
  }
}

function openTab(name: Tab) {
  tab.value = name
  showPreview.value = false
}
</script>

<template>
  <div class="grid min-h-0 flex-1 lg:grid-cols-2">
    <!-- ================= FORM ================= -->
    <section class="min-h-0 flex-col border-r border-line" :class="showPreview ? 'hidden lg:flex' : 'flex'">
      <header class="flex items-center gap-2 px-3 py-2.5">
        <button class="icon-btn text-white" aria-label="Close" @click="router.push('/plots')"><X :size="22" /></button>
        <span class="text-xs text-muted">{{ savedAt ? `Saved ${savedAt}` : (editId ? 'Not saved yet' : 'New plot') }}</span>
        <div class="flex-1" />
        <IconMenu
          label="Plot actions"
          :items="[
            { label: rewriting ? 'Menulis ulang…' : 'Tulis ulang lugas', icon: WandSparkles, disabled: rewriting, onSelect: rewritePlain },
            { label: 'Save draft', icon: Save, disabled: !canSave, onSelect: saveDraft },
            { label: 'Publish', icon: Eye, disabled: !canPublish, onSelect: publish },
            { label: 'Discard changes', icon: Undo2, onSelect: discard },
            { label: 'Delete plot', icon: Trash2, danger: true, disabled: !editId, onSelect: removePlot },
          ]"
        >
          <template #trigger><button class="icon-btn" aria-label="Plot actions"><Ellipsis :size="20" /></button></template>
        </IconMenu>
        <button class="rounded-lg px-3 py-2 text-sm font-semibold" :class="canSave ? 'bg-[#2a2a2a] text-white' : 'bg-card text-muted'" :disabled="!canSave" @click="saveDraft">Save Draft</button>
        <button class="rounded-lg px-3 py-2 text-sm font-semibold" :class="canPublish ? 'bg-brand text-white' : 'bg-card text-muted'" :disabled="!canPublish" @click="publish">Edit</button>
        <button class="icon-btn lg:hidden" aria-label="Preview" @click="showPreview = true"><Eye :size="20" /></button>
      </header>

      <nav class="flex gap-1 overflow-x-auto border-b border-line px-3 text-sm">
        <button
          v-for="t in tabs" :key="t"
          class="shrink-0 rounded-lg px-3 py-2"
          :class="tab === t ? 'bg-card font-semibold text-white' : 'text-muted hover:text-white'"
          @click="openTab(t)"
        >{{ t }}<span v-if="required.has(t)" class="ml-0.5 text-brand-soft">*</span></button>
      </nav>

      <div class="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <!-- PROMPT -->
        <template v-if="tab === 'Prompt'">
          <button class="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-brand/60 bg-brand/10 py-2.5 text-xs font-semibold text-brand-soft disabled:opacity-50" :disabled="rewriting" @click="rewritePlain">
            {{ rewriting ? 'Menulis ulang…' : 'Tulis ulang Story Bible lama ke gaya lugas (AI)' }}
          </button>
          <h2 class="text-base font-bold">Default Settings</h2>
          <div class="space-y-5 rounded-2xl bg-card p-4">
            <FormField v-model="d.title" label="Title" placeholder="Enter a title." :max="45" />
            <FormField v-model="d.description" label="Description" placeholder="Describe a situation, relationships, or world." :rows="5" />
            <FormField v-model="d.narrator" label="Narrator" note="Private" placeholder="Set up a narrator to lead the story." :rows="5" />
            <FormField v-if="advanced" v-model="d.openingLine" label="Opening line" placeholder="The first thing a character says." :rows="2" />
            <div class="flex justify-center">
              <button class="flex items-center gap-2 rounded-full border border-line bg-[#2a2a2a] px-5 py-2.5 text-sm font-semibold" @click="advanced = !advanced">
                Advanced Settings <component :is="advanced ? ChevronUp : ChevronDown" :size="16" />
              </button>
            </div>
          </div>

          <h2 class="pt-2 text-base font-bold">Characters</h2>
          <div v-for="(c, i) in d.characters" :key="i" class="space-y-4 rounded-2xl bg-card p-4">
            <div class="flex items-center justify-between text-sm font-bold">
              Character <span v-if="d.characters.length > 1" class="cursor-pointer text-xs font-normal text-muted" @click="removeCharacter(i)">Remove</span>
            </div>
            <div class="flex flex-col items-center gap-2">
              <button type="button" class="relative h-[120px] w-[120px] overflow-hidden rounded border border-dashed border-brand text-xs font-bold" :aria-label="`Unggah foto ${c.name || 'karakter'}`" @click="pickCharacterAvatar(i)">
                <img v-if="characterAvatar(c)" :src="characterAvatar(c)" alt="" class="h-full w-full object-cover" />
                <span v-else class="flex h-full flex-col items-center justify-center gap-1"><ImagePlus :size="18" /><span>Character Image</span></span>
                <span v-if="uploadingAvatar === i" class="absolute inset-0 grid place-items-center bg-black/60 text-white">…</span>
              </button>
              <div class="flex items-center gap-2 text-[11px]">
                <button type="button" class="text-brand-soft" @click="pickCharacterAvatar(i)">{{ c.avatar ? 'Ganti foto' : 'Unggah foto' }}</button>
                <button v-if="c.avatar" type="button" class="text-red-400" @click="clearCharacterAvatar(i)">Hapus</button>
              </div>
              <p class="text-[10px] text-muted">JPG/PNG/WebP · maks 15 MB</p>
            </div>
            <FormField v-model="c.name" label="Name" placeholder="Character name" :max="30" />
          </div>
          <button class="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-line py-3 text-sm text-muted" @click="addCharacter"><Plus :size="16" /> Add character</button>
          <input ref="avatarInput" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" class="hidden" @change="onCharacterAvatar" />

          <!-- Quest deklaratif: HANYA quest yang ditulis di sini yang hidup
               di world engine (director tidak mengarang quest).
               Tahapan satu per baris = urutan progresi. -->
          <h2 class="pt-2 text-base font-bold">Quests</h2>
          <p class="text-xs text-muted">Tulis quest yang boleh dijalankan cerita. Kosongkan bila tidak ada — engine tidak akan mengarang quest baru.</p>
          <div v-for="(q, i) in questDrafts" :key="i" class="space-y-4 rounded-2xl bg-card p-4">
            <div class="flex items-center justify-between text-sm font-bold">
              Quest <span class="cursor-pointer text-xs font-normal text-muted" @click="removeQuest(i)">Remove</span>
            </div>
            <FormField v-model="q.title" label="Title" placeholder="Find the sunken bell" :max="60" />
            <FormField v-model="q.stakes" label="Stakes" placeholder="The harbor floods if the bell stays silent" :max="160" />
            <label class="block">
              <span class="mb-2 block text-sm font-bold">Stages <span class="font-normal text-muted">(satu per baris)</span></span>
              <textarea
                v-model="q.stagesText"
                rows="4"
                placeholder="Investigate the disturbance&#10;Choose a side&#10;Confront the source"
                class="w-full resize-y rounded-xl border border-line bg-panel px-4 py-3 text-sm outline-none focus:border-brand"
              />
            </label>
          </div>
          <button class="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-line py-3 text-sm text-muted" @click="addQuest"><Plus :size="16" /> Add quest</button>
        </template>

        <!-- SOURCEBOOK -->
        <template v-else-if="tab === 'Sourcebook'">
          <h2 class="text-base font-bold">Connect a Sourcebook <MessageCircleQuestion :size="14" class="inline text-muted" /></h2>
          <p class="text-xs text-muted">Every time a registered keyword is mentioned, it will automatically be sent to the AI model</p>
          <button class="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-panel py-3 text-sm font-semibold text-white/80" @click="sourcebookSheet = true">
            <Plus :size="16" /> Connected Sourcebooks ({{ d.sourcebooks.length }}/5)
          </button>
          <h3 class="pt-3 text-sm font-bold">Recommended <span class="text-muted">›</span></h3>
          <div class="grid grid-cols-3 gap-2">
            <button v-for="b in libraryBooks.slice(0, 6)" :key="b.id || b.title" class="flex items-center gap-2 rounded-xl bg-card p-2 text-left" @click="toggleBook(b.title)">
              <div class="min-w-0 flex-1">
                <p class="truncate text-xs font-bold">{{ b.title }}</p>
                <p class="truncate text-[10px] text-muted">{{ (b as any).author || 'sourcebook' }}</p>
              </div>
              <span class="grid h-5 w-5 shrink-0 place-items-center rounded-full border" :class="d.sourcebooks.includes(b.title) ? 'border-brand bg-brand' : 'border-line'">
                <span v-if="d.sourcebooks.includes(b.title)" class="h-1.5 w-1.5 rounded-full bg-white" />
              </span>
            </button>
            <button v-for="b in recommended" :key="b.title" class="flex items-center gap-2 rounded-xl bg-card p-2 text-left" @click="toggleBook(b.title)">
              <div class="min-w-0 flex-1">
                <p class="truncate text-xs font-bold">{{ b.title }}</p>
                <p class="truncate text-[10px] text-muted">{{ b.author }}</p>
              </div>
              <span class="grid h-5 w-5 shrink-0 place-items-center rounded-full border" :class="d.sourcebooks.includes(b.title) ? 'border-brand bg-brand' : 'border-line'">
                <span v-if="d.sourcebooks.includes(b.title)" class="h-1.5 w-1.5 rounded-full bg-white" />
              </span>
            </button>
          </div>
        </template>

        <!-- STYLE -->
        <template v-else-if="tab === 'Style'">
          <h2 class="text-base font-bold">Customize your Roleplay Style</h2>
          <h3 class="pt-1 text-sm font-bold">Play System</h3>
          <div class="rounded-2xl bg-card">
            <div class="flex items-center justify-between border-b border-line/60 px-4 py-3.5">
              <span class="text-sm">User Response Options</span>
              <ToggleSwitch :on="styleFlag('userResponses')" label="User Response Options" @toggle="toggleStyleFlag('userResponses')" />
            </div>
            <div v-for="group in styleGroups" :key="group.title">
              <div class="flex items-center justify-between px-4 pb-1 pt-3 text-sm font-bold">{{ group.title }} <ChevronUp :size="14" class="text-muted" /></div>
              <div v-for="item in group.items" :key="item.key" class="flex items-center justify-between border-b border-line/60 px-4 py-3 last:border-0">
                <span class="flex items-center gap-2 text-sm"><component :is="item.icon" :size="16" class="text-brand-soft" /> {{ item.label }}</span>
                <ToggleSwitch :on="styleFlag(item.key)" :label="item.label" @toggle="toggleStyleFlag(item.key)" />
              </div>
            </div>
          </div>
          <h3 class="pt-3 text-sm font-bold">Writing style</h3>
          <button v-for="s in styles" :key="s.name" class="mt-2 block w-full rounded-xl border p-4 text-left" :class="d.style === s.name ? 'border-brand bg-brand/10' : 'border-line bg-card'" @click="d.style = s.name">
            <p class="font-bold">{{ s.name }}</p>
            <p class="mt-1 text-sm text-muted">{{ s.desc }}</p>
          </button>
        </template>

        <!-- PLUGINS -->
        <template v-else-if="tab === 'Plugins'">
          <div v-for="p in plugins" :key="p.key" class="flex items-center gap-3 rounded-xl bg-card p-4">
            <div class="flex-1"><p class="font-bold">{{ p.name }}</p><p class="mt-1 text-sm text-muted">{{ p.desc }}</p></div>
            <ToggleSwitch :on="d.plugins[p.key]" :label="p.name" @toggle="d.plugins[p.key] = !d.plugins[p.key]" />
          </div>
        </template>

        <!-- EPISODE -->
        <template v-else-if="tab === 'Episode'">
          <div class="flex items-center gap-2">
            <span class="rounded-lg bg-card px-3 py-1.5 text-xs font-semibold">Default Episode</span>
            <span class="flex items-center gap-1 rounded-lg bg-panel px-3 py-1.5 text-xs font-semibold text-muted"><Plus :size="12" /> Add <span class="text-white/80">1/5</span></span>
          </div>
          <p class="text-center text-xs text-muted">{{ episodeChars.toLocaleString() }}/{{ EPISODE_MAX.toLocaleString() }} characters</p>

          <div class="space-y-3 rounded-2xl bg-card/50 p-3">
            <div v-for="(m, i) in episodeMessages" :key="i" class="flex gap-2" :class="m.role === 'user' ? 'flex-row-reverse' : ''">
              <span class="mt-5 text-muted"><GripVertical :size="16" /></span>
              <div class="min-w-0 max-w-[85%] flex-1" :class="m.role === 'user' ? 'flex flex-col items-end' : ''">
                <div class="flex items-center gap-2" :class="m.role === 'user' ? 'flex-row-reverse' : ''">
                  <img v-if="m.role === 'character' && characterAvatar(d.characters.find((c: any) => c.name === m.name))" :src="characterAvatar(d.characters.find((c: any) => c.name === m.name))" alt="" class="h-7 w-7 rounded-full object-cover" />
                  <div v-else-if="m.role === 'character'" class="grid h-7 w-7 place-items-center rounded-full bg-gradient-to-br from-indigo-400 to-violet-600 text-[10px] font-bold">{{ (m.name || 'C').charAt(0) }}</div>
                  <div v-else-if="m.role === 'user'" class="grid h-7 w-7 place-items-center rounded-full bg-gradient-to-br from-indigo-400 to-fuchsia-500 text-[10px] font-bold">{{ (profile.nickname || 'U').charAt(0) }}</div>
                  <div v-else class="grid h-7 w-7 place-items-center rounded-full bg-[#3a3a3a] text-[10px] font-bold">N</div>
                  <p class="text-xs font-semibold text-muted">{{ episodeSpeaker(m) }}</p>
                </div>
                <div class="mt-1 flex items-end gap-2" :class="m.role === 'user' ? 'flex-row-reverse' : ''">
                  <p
                    class="whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed"
                    :class="m.role === 'narration' ? 'w-full italic text-white/80' : m.role === 'user' ? 'bg-brand text-white' : 'bg-card'"
                    :style="m.role === 'narration' ? 'flex: 1 1 100%' : ''"
                  >{{ m.text }}</p>
                  <button class="icon-btn shrink-0 text-muted hover:text-red-400" aria-label="Hapus pesan" @click="removeEpisodeMessage(i)"><Trash2 :size="15" /></button>
                </div>
              </div>
            </div>
          </div>

          <button class="flex w-full items-center gap-2 rounded-xl bg-card px-3 py-2.5 text-sm" @click="composerTab = composerTab === 'Character' ? 'Narrator' : 'Character'">
            <GripVertical :size="16" class="text-muted" /> Chat Profile Selection
          </button>

          <div class="sticky bottom-0 -mx-4 mt-2 border-t border-line bg-panel px-3 pt-2 pb-2">
            <div class="flex items-center gap-3">
              <button class="flex items-center gap-1 text-xs" :class="(d.episodeMedia?.length || 0) >= 5 ? 'text-muted' : 'text-muted hover:text-white'" :disabled="uploadingMedia" title="Tambah gambar episode" @click="pickMedia">
                <Image :size="16" /> {{ uploadingMedia ? '…' : `${d.episodeMedia?.length || 0}/5` }}
              </button>
              <div class="flex items-center gap-2 text-sm">
                <button v-for="opt in (['Narrator', 'User', 'Character'] as const)" :key="opt" class="flex items-center gap-1 border-b-2 pb-1" :class="composerTab === opt ? 'border-white font-semibold text-white' : 'border-transparent text-muted'" @click="composerTab = opt">
                  <template v-if="opt === 'Narrator'"><Undo2 :size="13" /></template>
                  <template v-else-if="opt === 'User'"><Eye :size="13" /></template>
                  {{ opt === 'Character' ? (d.characters[0]?.name?.trim() || 'Character') : opt }}
                </button>
              </div>
            </div>
            <div class="mt-2 flex items-end gap-2">
              <textarea v-model="composerText" rows="2" :placeholder="composerTab === 'Narrator' ? '*Describe a situation*' : 'Write a message…'" class="min-h-[44px] flex-1 resize-none rounded-xl border border-line bg-card px-3 py-2 text-sm outline-none placeholder:italic placeholder:text-muted" @keydown.enter.exact.prevent="addEpisodeMessage" />
              <button class="icon-btn" aria-label="Kirim" :class="composerText.trim() ? 'text-brand-soft' : 'text-muted'" :disabled="!composerText.trim()" @click="addEpisodeMessage"><Send :size="18" /></button>
            </div>
            <button class="mt-1 rounded-full bg-panel px-2 py-0.5 text-[11px] text-muted" @click="insertUserToken">{{ '\{\{user\}\}' }}</button>
          </div>
          <div v-if="d.episodeMedia?.length" class="flex gap-2 overflow-x-auto pt-1">
            <div v-for="(key, i) in d.episodeMedia" :key="key" class="relative shrink-0">
              <img v-if="avatarCache[key]" :src="avatarCache[key]" alt="" class="h-16 w-16 rounded-lg object-cover" />
              <div v-else class="h-16 w-16 animate-pulse rounded-lg bg-panel" />
              <button class="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-black/70 text-white" aria-label="Hapus gambar" @click="removeMedia(i)">×</button>
            </div>
          </div>
          <input ref="mediaInput" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" class="hidden" @change="onMediaPicked" />
        </template>

        <!-- ABOUT -->
        <template v-else-if="tab === 'About'">
          <div class="rounded-2xl bg-card p-4">
            <div class="flex justify-center">
              <button type="button" class="relative flex h-[132px] w-[100px] flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-brand text-xs font-semibold" :aria-label="d.coverImage ? 'Ganti cover image' : 'Unggah cover image'" @click="pickCoverImage">
                <img v-if="coverImageUrl" :src="coverImageUrl" alt="" class="absolute inset-0 h-full w-full rounded-lg object-cover" />
                <template v-else>
                  <Plus :size="22" />
                  <span>0/10</span>
                  <span>Cover Image</span>
                </template>
                <span v-if="uploadingCover" class="absolute inset-0 grid place-items-center rounded-lg bg-black/60 text-white">…</span>
              </button>
            </div>
            <div v-if="d.coverImage" class="mt-2 flex justify-center gap-3 text-xs">
              <button type="button" class="text-brand-soft" @click="pickCoverImage">Ganti gambar</button>
              <button type="button" class="text-red-400" @click="clearCoverImage">Hapus</button>
            </div>
            <input ref="coverInput" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" class="hidden" @change="onCoverPicked" />

            <FormField v-model="d.headline" label="Headline" placeholder="She needs this job more than you know" :max="85" />

            <p class="mb-1 mt-4 text-sm font-bold">Hashtags</p>
            <p class="mb-2 text-xs text-muted">Hashtags increase exposure up to 10 times</p>
            <div class="flex flex-wrap gap-2">
              <span v-for="(tag, i) in hashtagList" :key="`${tag}-${i}`" class="flex items-center gap-1.5 rounded-lg bg-panel px-2.5 py-1.5 text-xs">
                #{{ tag }}
                <button type="button" class="text-muted hover:text-white" :aria-label="`Hapus #${tag}`" @click="removeHashtag(i)">×</button>
              </span>
              <button v-if="hashtagList.length < HASHTAG_MAX" type="button" class="rounded-lg bg-panel px-2.5 py-1.5 text-xs text-muted" @click="openHashtagSheet">
                <Plus :size="12" class="mr-1 inline" />Add {{ hashtagList.length }}/{{ HASHTAG_MAX }}
              </button>
            </div>
          </div>

          <h2 class="pt-2 text-base font-bold">Introduction</h2>
          <div class="rounded-2xl bg-card p-4">
            <div class="flex items-start justify-between gap-3">
              <div>
                <p class="text-sm font-bold">Customize your introduction</p>
                <p class="mt-0.5 text-xs text-muted">Instead of the basic prompt, you can create a customized introduction. Use images and a markdown for a personal touch!</p>
              </div>
              <ToggleSwitch :on="aboutFlag('customIntro')" label="Customize your introduction" @toggle="toggleAboutFlag('customIntro')" />
            </div>
            <template v-if="aboutFlag('customIntro')">
              <textarea v-model="d.customIntro" rows="7" placeholder="Tulis introduction pakai **bold**, *italic*, dan daftar (-)." class="mt-3 w-full resize-none rounded-xl border border-line bg-panel p-3 text-sm outline-none placeholder:text-muted focus:border-brand" />
              <p class="mt-1 text-[11px] font-semibold text-muted">Preview</p>
              <div class="rounded-xl bg-panel p-3 text-sm">
                <p v-if="!introLines.length" class="italic text-muted">Introduction will appear here.</p>
                <p v-for="(tokens, li) in introLines" :key="li" class="whitespace-pre-wrap">
                  <span v-for="(token, ti) in tokens" :key="ti" :class="{ 'font-bold': token.bold, 'italic': token.italic, 'line-through': token.strike, 'font-mono text-[0.9em]': token.code }">{{ token.text }}</span>
                </p>
              </div>
            </template>
          </div>

          <h2 class="pt-2 text-base font-bold">Additional Information</h2>
          <div class="space-y-2">
            <div class="rounded-2xl bg-card p-4">
              <div class="flex items-start justify-between gap-3">
                <div>
                  <p class="text-sm font-bold">Show Examples</p>
                  <p class="mt-0.5 text-xs text-muted">Other users will be able to view the example scenarios</p>
                </div>
                <ToggleSwitch :on="aboutFlag('showExamples')" label="Show Examples" @toggle="toggleAboutFlag('showExamples')" />
              </div>
              <textarea v-if="aboutFlag('showExamples')" v-model="d.examples" rows="4" placeholder="Contoh skenario pembuka…" class="mt-3 w-full resize-none rounded-xl border border-line bg-panel p-3 text-sm outline-none placeholder:text-muted focus:border-brand" />
            </div>
            <div class="rounded-2xl bg-card p-4">
              <div class="flex items-start justify-between gap-3">
                <div>
                  <p class="text-sm font-bold">Use Creator Comments</p>
                  <p class="mt-0.5 text-xs text-muted">Leave a note for other users to see</p>
                </div>
                <ToggleSwitch :on="aboutFlag('creatorComments')" label="Use Creator Comments" @toggle="toggleAboutFlag('creatorComments')" />
              </div>
              <textarea v-if="aboutFlag('creatorComments')" v-model="d.creatorComments" rows="4" placeholder="Catatan untuk pengguna lain…" class="mt-3 w-full resize-none rounded-xl border border-line bg-panel p-3 text-sm outline-none placeholder:text-muted focus:border-brand" />
            </div>
          </div>

          <FormField v-model="d.about" label="About (dipakai di prompt)" placeholder="Worldview, situation, and anything players should know before they enter." :rows="8" />
          <FormField v-model="d.disclaimer" label="Disclaimer / Content Warning" placeholder="Cerita fiksi. Konten dapat mengandung tema dewasa..." :rows="4" />
        </template>

        <!-- SETUP -->
        <template v-else>
          <div>
            <p class="mb-2 text-sm font-bold">Category</p>
            <div class="flex gap-2">
              <button v-for="c in (['Featured', 'Story Chat', 'Visual Novel'] as const)" :key="c" class="rounded-full px-3 py-1 text-xs" :class="d.category === c ? 'bg-brand text-white' : 'bg-panel text-muted'" @click="d.category = c">{{ c }}</button>
            </div>
          </div>
          <div>
            <p class="mb-2 text-sm font-bold">Cover</p>
            <div class="flex gap-2 overflow-x-auto pb-1">
              <button v-for="c in (['from-indigo-500 via-violet-600 to-slate-900','from-emerald-400 via-sky-400 to-amber-200','from-rose-300 via-fuchsia-400 to-indigo-500','from-amber-700 via-yellow-900 to-black','from-slate-200 via-rose-300 to-slate-700','from-violet-900 via-slate-800 to-zinc-900'] as const)" :key="c" class="h-20 w-14 shrink-0 rounded-lg bg-gradient-to-br" :class="[c, { 'ring-2 ring-brand': d.cover === c }]" @click="d.cover = c" />
            </div>
          </div>
          <div>
            <p class="mb-2 text-sm font-bold">Setting / location</p>
            <input v-model="d.setting" placeholder="Rainy harbor town, the Rusty Anchor inn..." class="w-full rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none" />
          </div>
          <div>
            <p class="mb-2 text-sm font-bold">Visibility</p>
            <div class="flex rounded-xl bg-panel p-1 text-sm font-semibold">
              <button v-for="v in (['Public', 'Private'] as const)" :key="v" class="flex-1 rounded-lg py-2" :class="d.visibility === v ? 'bg-[#333]' : 'text-muted'" @click="d.visibility = v">{{ v }}</button>
            </div>
            <p v-if="d.visibility === 'Private'" class="mt-2 text-xs text-muted">Basic users can only chat with 1 private plot.</p>
          </div>
          <FormField v-model="d.tags" label="Tags" placeholder="Horror, Fantasy, Slowburn" :max="100" />
        </template>
      </div>
    </section>

    <!-- ================= PREVIEW ================= -->
    <section class="min-h-0" :class="showPreview ? 'flex flex-col' : 'hidden lg:flex lg:flex-col'">
      <button class="icon-btn m-2 self-start lg:hidden" aria-label="Back to editor" @click="showPreview = false"><X :size="22" /></button>
      <PlotPreview :draft="d" :profile="profile" :cover-image-url="coverImageUrl" class="min-h-0 flex-1" />
    </section>

    <AppSheet v-model="sourcebookSheet" title="Connected Sourcebooks">
      <p class="mb-3 text-xs text-muted">Keyword dari sourcebook ini dikirim ke model saat disebut di chat. Maksimal 5.</p>
      <p v-if="!d.sourcebooks.length" class="rounded-xl bg-panel px-3 py-4 text-center text-sm text-muted">Belum ada sourcebook terhubung.</p>
      <div v-for="title in d.sourcebooks" :key="title" class="flex items-center gap-3 rounded-xl bg-panel px-3 py-2.5">
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-bold">{{ title }}</p>
          <p class="text-xs text-muted">Connected</p>
        </div>
        <button class="text-xs text-red-400" @click="disconnectBook(title)">Disconnect</button>
      </div>
      <button class="mt-4 w-full rounded-xl bg-brand py-3 text-sm font-bold" @click="sourcebookSheet = false">Okay</button>
    </AppSheet>

    <AppSheet v-model="cropOpen" :title="cropTitle">
      <ImageCropper
        v-if="cropOpen && cropSrc"
        :src="cropSrc"
        :source-type="cropSourceType"
        :aspect="cropAspect"
        :max-size="cropMaxSize"
        :title="cropTitle"
        @confirm="onCropConfirm"
        @cancel="closeCropper"
      />
    </AppSheet>

    <AppSheet v-model="hashtagOpen" title="Hashtags">
      <p class="mb-2 text-xs text-muted">Pisahkan dengan koma. Maksimal {{ HASHTAG_MAX }}.</p>
      <textarea v-model="hashtagDraft" rows="4" placeholder="romance, drama, slowburn" class="w-full resize-none rounded-xl border border-line bg-panel p-3 text-sm outline-none focus:border-brand" />
      <p v-if="hashtagError" class="mt-1 text-xs text-red-400">{{ hashtagError }}</p>
      <p class="mt-1 text-right text-xs text-muted">{{ hashtagDraft.split(',').map((t) => t.trim()).filter(Boolean).length }}/{{ HASHTAG_MAX }}</p>
      <button class="mt-3 w-full rounded-xl bg-brand py-3 text-sm font-bold" @click="confirmHashtags">Okay</button>
    </AppSheet>
  </div>
</template>
