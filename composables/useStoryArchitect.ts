import { computed, ref, watch } from 'vue'
// @ts-ignore - pure JS metadata shared with the server engine
import { STORY_STAGES, buildPlotFromBible, buildSyntheticBible, canonicalStageId, emptyStageData, mergeStageData, normalizeStageData, normalizeBible, plotFieldsFromBible } from '~~/packages/st-core/src/index.js'
import { removeCastCharacter } from '~~/packages/st-core/src/index.js'
import { composePersona, useProfile } from './useApp'
import type { ArchitectResult, StoryIssue, StorySuggestion } from './useApi'
import {
  CAST_SUBSTAGE,
  SUGGESTION_IDS,
  STORAGE_KEY,
  clearPersistTimer,
  dataFilled,
  getArchitectStorageKey,
  hydrateArchitectDraft,
  isFilled,
  makeDraft,
  makeStage,
  persistArchitectDraft,
  restored,
  setArchitectStorageIdentity,
  setPath,
  stageIndex,
  stageState,
  state,
  thinBibleWarnings,
  touch,
} from '~/utils/story-architect-state'
import type { ReviewState, StageId, StageState, StoryArchitectDraft } from '~/utils/story-architect-state'


const loading = ref(false)
const busyLabel = ref('')
const error = ref('')
const notice = ref('')
const retryAction = ref<null | (() => Promise<boolean>)>(null)
let requestSeq = 0
let activeController: AbortController | null = null

hydrateArchitectDraft()

watch(state, () => { persistArchitectDraft() }, { deep: true })

// Draft per-user: ikat key storage ke identitas profil aktif. Dipanggil
// halaman wizard setelah profil dimuat; ganti akun lalu buka wizard akan
// membaca key akun itu (dan memigrasi draft global lama bila ada).
export function bindArchitectDraftIdentity(identity?: string) {
  setArchitectStorageIdentity(identity)
  hydrateArchitectDraft()
}

function setField(id: string, path: string, value: any) {
  const st = stageState(id)
  setPath(st.data, path, value)
  touch(id)
}

function setList(id: string, path: string, text: string) {
  setField(id, path, text.split(/\n+/).map((line) => line.trim()).filter(Boolean))
}

function applySuggestion(id: string, suggestion: StorySuggestion, mode: StageState['decision'] = 'accepted') {
  const st = stageState(id)
  st.data = normalizeStageData(id, suggestion.payload)
  st.acceptedId = suggestion.id
  st.skipped = false
  st.notes = suggestion.description || ''
  touch(id, mode)
}

function addSuggestionToCast(suggestion: StorySuggestion) {
  if (suggestion.hasPayload === false) return false
  const incoming: any = normalizeStageData('castplot', suggestion.payload)
  const st = stageState('castplot')
  const before = JSON.stringify(st.data)
  st.data = mergeStageData('castplot', st.data, incoming)
  const changed = JSON.stringify(st.data) !== before
  st.acceptedId = suggestion.id
  st.skipped = false
  st.notes = suggestion.description || ''
  touch('castplot', 'accepted')
  return changed
}

function combineSuggestions(id: string, suggestions: StorySuggestion[]) {
  if (!suggestions.length) return
  let merged = normalizeStageData(id, suggestions[0].payload)
  for (const suggestion of suggestions.slice(1)) merged = mergeStageData(id, merged, suggestion.payload)
  const st = stageState(id)
  st.data = merged
  st.acceptedId = ''
  st.skipped = false
  st.notes = `Combined ${suggestions.length} suggestions.`
  touch(id, 'combined')
}

function dismissSuggestion(id: string, suggestionId: string) {
  const st = stageState(id)
  if (!st.dismissed.includes(suggestionId)) st.dismissed.push(suggestionId)
}

function applyCustom(id: string, data: any, notes = '') {
  const st = stageState(id)
  st.data = normalizeStageData(id, data)
  st.notes = notes
  st.acceptedId = ''
  st.skipped = false
  touch(id, 'custom')
}

function skipStage(id: string) {
  const st = stageState(id)
  st.skipped = true
  st.decision = 'skipped'
  st.updatedAt = Date.now()
  state.updatedAt = Date.now()
}

function clearSkip(id: string) {
  stageState(id).skipped = false
}

function buildContext() {
  const stages = state.stages
  const context: any = {}
  if (dataFilled('premise')) context.premise = stages.premise.data
  if (dataFilled('opening')) {
    context.opening = stages.opening.data
    context.worldBackground = stages.opening.data.world
    context.storyBackstory = stages.opening.data.story
  }
  if (dataFilled('castplot')) {
    context.castplot = stages.castplot.data
    context.cast = stages.castplot.data
    context.characters = stages.castplot.data.characters
    context.plotSetup = stages.castplot.data.plotSetup
  }
  const profile = useProfile().value
  const userPersona = composePersona(profile)
  if (userPersona) context.userPersona = userPersona
  context.decisions = SUGGESTION_IDS
    .filter((id) => dataFilled(id) || stages[id].skipped)
    .map((id) => {
      const st = stages[id]
      return {
        stage: (STORY_STAGES as any[]).find((stage) => stage.id === id)?.title || id,
        status: st.decision || 'edited',
        note: st.notes || '',
      }
    })
  context.unresolvedQuestions = state.review?.issues?.map((issue) => issue.recommendation).filter(Boolean) || []
  return context
}

async function callArchitect(payload: any, label = ''): Promise<ArchitectResult | null> {
  const seq = ++requestSeq
  const hadInFlight = Boolean(activeController)
  activeController?.abort()
  if (hadInFlight) {
    // Request lama yang dibatalkan oleh panggilan baru: beri tahu pengguna
    // agar tidak terbaca sebagai timeout/hang senyap (B5).
    notice.value = 'Request sebelumnya dibatalkan karena ada request baru.'
  }
  const controller = new AbortController()
  activeController = controller
  loading.value = true
  busyLabel.value = label || 'AI sedang bekerja…'
  error.value = ''
  if (!hadInFlight) notice.value = ''
  try {
    const { architect } = useApi()
    const result = await architect(payload, controller.signal)
    if (seq !== requestSeq) return null
    if (result?.error) throw new Error(result.error)
    if (result?.recovered) notice.value = 'Respons AI terpotong; sebagian data berhasil dipulihkan.'
    else if (result?.contextCompacted) notice.value = 'Konteks diringkas otomatis agar muat di budget model. Detail asli tetap tersimpan di stage.'
    return result
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') {
      if (seq !== requestSeq) return null
      // Abort oleh panggilan baru (bukan pengguna): sudah ada notice di atas.
      return null
    }
    if (seq !== requestSeq) return null
    error.value = e instanceof Error ? e.message : 'Gagal memanggil AI'
    return null
  } finally {
    if (seq === requestSeq) {
      loading.value = false
      busyLabel.value = ''
      activeController = null
    }
  }
}

async function suggest(id: string, count = 3, substage = '') {
  const canonical = canonicalStageId(id)
  const st = stageState(canonical)
  retryAction.value = () => suggest(canonical, count, substage)
  const result = await callArchitect({
    action: 'suggest',
    stage: canonical,
    substage: canonical === 'castplot' ? (CAST_SUBSTAGE[substage] || 'ensemble') : undefined,
    context: buildContext(),
    input: st.custom,
    count,
  }, `Menyusun saran ${canonical}…`)
  if (!result?.suggestions?.length) return false
  // B7: semua saran tanpa payload = respons tidak usable. Jangan tampilkan
  // kartu yang tidak bisa dipakai; minta regenerate dengan pesan jelas.
  if (result.suggestions.every((s: any) => s.hasPayload === false)) {
    error.value = 'AI mengembalikan saran tanpa detail data. Coba Regenerate atau tulis arahan custom.'
    return false
  }
  st.suggestions = result.suggestions
  st.dismissed = []
  st.acceptedId = ''
  return true
}

async function interpretCustom(id: string, substage = '') {
  const canonical = canonicalStageId(id)
  const st = stageState(canonical)
  const input = st.custom.trim()
  if (!input) {
    error.value = 'Tulis arahan dulu sebelum meminta AI menafsirkannya.'
    return false
  }
  retryAction.value = () => interpretCustom(canonical, substage)
  const result = await callArchitect({
    action: 'custom',
    stage: canonical,
    substage: canonical === 'castplot' ? (CAST_SUBSTAGE[substage] || 'ensemble') : undefined,
    context: buildContext(),
    input,
  }, `Menafsirkan arahan ${canonical}…`)
  if (!result?.data) return false
  if (canonical === 'castplot') {
    st.data = mergeStageData('castplot', st.data, result.data)
    st.notes = result.notes || ''
    st.acceptedId = ''
    st.skipped = false
    touch('castplot', 'custom')
  } else {
    applyCustom(canonical, result.data, result.notes || '')
  }
  return true
}

async function runReview() {
  retryAction.value = () => runReview()
  // Review adalah tombol opsional di stage bible sekarang (bukan stage),
  // tetapi request tetap memakai stage 'bible' dengan action review.
  const result = await callArchitect({ action: 'review', stage: 'bible', context: buildContext() }, 'Memeriksa konsistensi…')
  if (!result) return false
  state.review = {
    summary: result.summary || (result.issues?.length ? '' : 'Tidak ada masalah besar yang ditemukan.'),
    issues: result.issues || [],
    updatedAt: Date.now(),
  }
  return true
}

async function generateBible() {
  retryAction.value = () => generateBible()
  const result = await callArchitect({ action: 'bible', stage: 'bible', context: buildContext() }, 'Menyusun Story Bible…')
  if (!result?.bible) return false
  state.bible = normalizeBible(result.bible)
  state.plot = result.plot || null
  state.bibleUpdatedAt = Date.now()
  const bibleStage = stageState('bible')
  bibleStage.updatedAt = Date.now()
  bibleStage.decision = 'edited'
  state.currentStage = 'bible'
  const thin = thinBibleWarnings()
  if (thin.length) notice.value = `Story Bible dibuat, tetapi tipis: ${thin.join(' ')}`
  return true
}

function generateBibleFallback() {
  // Perakitan bible+plot kanonik di st-core (buildSyntheticBible +
  // buildPlotFromBible) — frontend hanya meneruskan data stage.
  const stages = state.stages
  const bible: any = buildSyntheticBible({
    premise: stages.premise?.data || {},
    opening: stages.opening?.data || {},
    castplot: stages.castplot?.data || emptyStageData('castplot'),
  })
  state.bible = bible
  const previousFirstMessage = state.plot?.firstMessage
  const derived = buildPlotFromBible(bible, {
    premise: stages.premise?.data || {},
    opening: stages.opening?.data || {},
    castplot: stages.castplot?.data || {},
  })
  state.plot = {
    firstMessage: previousFirstMessage,
    ...derived,
    characters: derived.characters.map((c: any) => ({ ...c, images: 0 })),
  }
  state.bibleUpdatedAt = Date.now()
  const bibleStage = stageState('bible')
  bibleStage.updatedAt = Date.now()
  bibleStage.decision = 'edited'
  error.value = ''
  const thin = thinBibleWarnings()
  notice.value = thin.length
    ? `Story Bible disusun dari data lokal, tetapi tipis: ${thin.join(' ')} Isi stage itu lalu generate ulang untuk bible yang lebih kaya.`
    : 'Story Bible disusun dari data lokal (fallback tanpa AI).'
  return true
}

function syncPlotFromBible() {
  if (!state.bible) return
  if (!state.plot) state.plot = {}
  const fields = plotFieldsFromBible(state.bible, state.plot)
  state.plot.description = fields.description
  state.plot.episode = fields.episode
  state.plot.about = fields.about
  if (!String(state.plot.title || '').trim()) state.plot.title = fields.title
}

function setBibleField(key: string, value: any) {
  if (!state.bible) state.bible = normalizeBible({})
  state.bible[key] = value
  state.bibleUpdatedAt = Date.now()
  syncPlotFromBible()
  touch('bible')
}

function setBibleList(key: string, text: string) {
  setBibleField(key, text.split(/\n+/).map((line) => line.trim()).filter(Boolean))
}

function setBibleCharacter(index: number, key: string, value: string) {
  if (!state.bible?.characters?.[index]) return
  state.bible.characters[index][key] = value
  state.bibleUpdatedAt = Date.now()
  touch('bible')
}

function newBibleCharacter() {
  return {
    id: `char-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: '',
    role: '',
    status: 'active',
    description: '',
  }
}

function addBibleCharacter() {
  if (!state.bible) state.bible = normalizeBible({})
  state.bible.characters.push(newBibleCharacter())
  state.bibleUpdatedAt = Date.now()
  touch('bible')
}

function removeBibleCharacter(index: number) {
  const character = state.bible?.characters?.[index]
  if (!character) return
  if (character.id) removeCastCharacter(state.bible, character.id)
  else state.bible?.characters?.splice(index, 1)
  state.bibleUpdatedAt = Date.now()
  touch('bible')
}

function setPlotField(key: string, value: any) {
  if (!state.plot) state.plot = {}
  state.plot[key] = value
}

function clearError() {
  error.value = ''
  notice.value = ''
  retryAction.value = null
}

async function retryLast() {
  const action = retryAction.value
  if (!action || loading.value) return
  error.value = ''
  await action()
}

function reset() {
  requestSeq++
  activeController?.abort()
  activeController = null
  clearPersistTimer()
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(getArchitectStorageKey())
    if (getArchitectStorageKey() !== STORAGE_KEY) localStorage.removeItem(STORAGE_KEY)
  }
  Object.assign(state, makeDraft())
  restored.value = false
  error.value = ''
  notice.value = ''
  retryAction.value = null
}

function goToStage(id: string) {
  state.currentStage = canonicalStageId(id) as StageId
}

function nextStage() {
  const index = stageIndex(state.currentStage)
  if (index >= 0 && index < STORY_STAGES.length - 1) state.currentStage = (STORY_STAGES as any[])[index + 1].id
}

function prevStage() {
  const index = stageIndex(state.currentStage)
  if (index > 0) state.currentStage = (STORY_STAGES as any[])[index - 1].id
}

const progress = computed(() => {
  const total = SUGGESTION_IDS.length
  const done = SUGGESTION_IDS.filter((id) => isFilled(id)).length
  return { done, total, percent: total ? Math.round((done / total) * 100) : 0 }
})

function isStale(id: string) {
  const canonical = canonicalStageId(id)
  const index = stageIndex(canonical)
  const st = stageState(canonical)
  if (!st.updatedAt) return false
  for (const earlier of (STORY_STAGES as any[]).slice(0, Math.max(0, index))) {
    const prev = state.stages[earlier.id]
    if (prev && prev.updatedAt > st.updatedAt) return true
  }
  return false
}

export function useStoryArchitect() {
  return {
    bindArchitectDraftIdentity,
    state,
    restored,
    loading,
    busyLabel,
    error,
    notice,
    retryAction,
    progress,
    stageState,
    stageIndex,
    isFilled,
    isStale,
    setField,
    setList,
    touch,
    applySuggestion,
    addSuggestionToCast,
    combineSuggestions,
    dismissSuggestion,
    applyCustom,
    skipStage,
    clearSkip,
    buildContext,
    suggest,
    interpretCustom,
    runReview,
    generateBible,
    generateBibleFallback,
    retryLast,
    clearError,
    setBibleField,
    setBibleList,
    setBibleCharacter,
    addBibleCharacter,
    removeBibleCharacter,
    setPlotField,
    reset,
    goToStage,
    nextStage,
    prevStage,
  }
}
