import { computed, reactive, ref, watch } from 'vue'
// @ts-ignore - pure JS metadata shared with the server engine
import { STORY_STAGES, emptyStageData, mergeStageData, normalizeStageData, normalizeBible, plotFieldsFromBible } from '~~/packages/st-core/src/story-stages.js'
import { removeCastCharacter } from '~~/packages/st-core/src/story-cast.js'
import { composePersona, useProfile } from './useApp'
import type { ArchitectResult, StoryIssue, StorySuggestion } from './useApi'

export type StageId = 'description' | 'core' | 'beginning' | 'backstory' | 'characters' | 'plot' | 'review' | 'bible'

export interface StageState {
  data: any
  suggestions: StorySuggestion[]
  acceptedId: string
  custom: string
  notes: string
  skipped: boolean
  decision: '' | 'accepted' | 'combined' | 'custom' | 'edited' | 'skipped'
  dismissed: string[]
  updatedAt: number
}

export interface ReviewState {
  summary: string
  issues: StoryIssue[]
  updatedAt: number
}

export interface StoryArchitectDraft {
  version: 1
  id: string
  currentStage: StageId
  stages: Record<string, StageState>
  review: ReviewState | null
  bible: any | null
  plot: any | null
  bibleUpdatedAt: number
  updatedAt: number
}

const STORAGE_KEY = 'yume_story_architect_v1'
const SUGGESTION_IDS = STORY_STAGES.filter((s: any) => s.suggests).map((s: any) => s.id as StageId)
const CAST_SUBSTAGE: Record<string, string> = {
  characters: 'character',
  relationships: 'relationship',
  factions: 'faction',
  scenes: 'scene',
}

function makeStage(id: string): StageState {
  return {
    data: emptyStageData(id),
    suggestions: [],
    acceptedId: '',
    custom: '',
    notes: '',
    skipped: false,
    decision: '',
    dismissed: [],
    updatedAt: 0,
  }
}

function makeDraft(): StoryArchitectDraft {
  const stages: Record<string, StageState> = {}
  for (const stage of STORY_STAGES as any[]) stages[stage.id] = makeStage(stage.id)
  return {
    version: 1,
    id: `story-${Date.now().toString(36)}`,
    currentStage: 'description',
    stages,
    review: null,
    bible: null,
    plot: null,
    bibleUpdatedAt: 0,
    updatedAt: Date.now(),
  }
}

const state = reactive<StoryArchitectDraft>(makeDraft())
const restored = ref(false)
const loading = ref(false)
const busyLabel = ref('')
const error = ref('')
const notice = ref('')
const retryAction = ref<null | (() => Promise<boolean>)>(null)
let requestSeq = 0
let activeController: AbortController | null = null

function hydrate() {
  if (typeof localStorage === 'undefined') return
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return
    const saved = JSON.parse(raw)
    if (!saved || saved.version !== 1 || !saved.stages) return
    const fresh = makeDraft()
    fresh.id = saved.id || fresh.id
    if ((STORY_STAGES as any[]).some((s) => s.id === saved.currentStage)) fresh.currentStage = saved.currentStage
    for (const stage of STORY_STAGES as any[]) {
      const entry = saved.stages[stage.id]
      if (!entry) continue
      fresh.stages[stage.id] = {
        ...makeStage(stage.id),
        ...entry,
        data: entry.data ? normalizeStageData(stage.id, entry.data) : emptyStageData(stage.id),
        suggestions: Array.isArray(entry.suggestions) ? entry.suggestions : [],
        dismissed: Array.isArray(entry.dismissed) ? entry.dismissed : [],
      }
    }
    fresh.review = saved.review
      ? {
          summary: String(saved.review.summary || ''),
          issues: Array.isArray(saved.review.issues) ? saved.review.issues : [],
          updatedAt: Number(saved.review.updatedAt) || 0,
        }
      : null
    fresh.bible = saved.bible ? normalizeBible(saved.bible) : null
    fresh.plot = saved.plot || null
    fresh.bibleUpdatedAt = Number(saved.bibleUpdatedAt) || 0
    Object.assign(state, fresh)
    restored.value = true
  } catch {
    /* draft rusak: abaikan */
  }
}

hydrate()

let saveTimer: ReturnType<typeof setTimeout> | null = null
watch(state, () => {
  if (typeof localStorage === 'undefined') return
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)) } catch { /* quota */ }
  }, 300)
}, { deep: true })

function stageState(id: string) {
  if (!state.stages[id]) state.stages[id] = makeStage(id)
  return state.stages[id]
}

function stageIndex(id: string) {
  return (STORY_STAGES as any[]).findIndex((stage) => stage.id === id)
}

function dataFilled(id: string) {
  const data = stageState(id).data
  if (!data) return false
  if (id === 'characters') {
    return ['characters', 'relationships', 'factions', 'scenes'].some((key) => Array.isArray(data[key]) && data[key].length > 0)
  }
  if (id === 'backstory') {
    return [...Object.values(data.world || {}), ...Object.values(data.story || {})].some((value) => String(value || '').trim())
  }
  if (id === 'plot') {
    return Boolean(String(data.mainArc || '').trim() || String(data.structure || '').trim())
      || Object.keys(data).some((key) => Array.isArray(data[key]) && data[key].length > 0)
  }
  return Object.values(data).some((value) => Array.isArray(value) ? value.length > 0 : String(value || '').trim())
}

function isFilled(id: string) {
  if (id === 'review') return Boolean(state.review)
  if (id === 'bible') return Boolean(state.bible)
  return stageState(id).skipped || dataFilled(id)
}

function touch(id: string, decision: StageState['decision'] = 'edited') {
  const st = stageState(id)
  st.updatedAt = Date.now()
  if (decision) st.decision = decision
  state.updatedAt = Date.now()
}

function setPath(data: any, path: string, value: any) {
  const keys = path.split('.')
  let node = data
  for (const key of keys.slice(0, -1)) {
    if (!node[key] || typeof node[key] !== 'object') node[key] = {}
    node = node[key]
  }
  node[keys[keys.length - 1]] = value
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
  const incoming: any = normalizeStageData('characters', suggestion.payload)
  const st = stageState('characters')
  const before = JSON.stringify(st.data)
  st.data = mergeStageData('characters', st.data, incoming)
  const changed = JSON.stringify(st.data) !== before
  st.acceptedId = suggestion.id
  st.skipped = false
  st.notes = suggestion.description || ''
  touch('characters', 'accepted')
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
  if (dataFilled('description')) context.description = stages.description.data
  if (dataFilled('core')) context.core = stages.core.data
  if (dataFilled('beginning')) context.beginning = stages.beginning.data
  if (dataFilled('backstory')) {
    context.worldBackground = stages.backstory.data.world
    context.storyBackstory = stages.backstory.data.story
  }
  if (dataFilled('characters')) {
    context.cast = stages.characters.data
    context.characters = stages.characters.data.characters
  }
  if (dataFilled('plot')) context.plotSetup = stages.plot.data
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
  activeController?.abort()
  const controller = new AbortController()
  activeController = controller
  loading.value = true
  busyLabel.value = label || 'AI sedang bekerja…'
  error.value = ''
  notice.value = ''
  try {
    const { architect } = useApi()
    const result = await architect(payload, controller.signal)
    if (seq !== requestSeq) return null
    if (result?.error) throw new Error(result.error)
    if (result?.recovered) notice.value = 'Respons AI terpotong; sebagian data berhasil dipulihkan.'
    else if (result?.contextCompacted) notice.value = 'Konteks diringkas otomatis agar muat di budget model. Detail asli tetap tersimpan di stage.'
    return result
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return null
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
  const st = stageState(id)
  retryAction.value = () => suggest(id, count, substage)
  const result = await callArchitect({
    action: 'suggest',
    stage: id,
    substage: id === 'characters' ? (CAST_SUBSTAGE[substage] || 'ensemble') : undefined,
    context: buildContext(),
    input: st.custom,
    count,
  }, `Menyusun saran ${id}…`)
  if (!result?.suggestions?.length) return false
  st.suggestions = result.suggestions
  st.dismissed = []
  st.acceptedId = ''
  return true
}

async function interpretCustom(id: string, substage = '') {
  const st = stageState(id)
  const input = st.custom.trim()
  if (!input) {
    error.value = 'Tulis arahan dulu sebelum meminta AI menafsirkannya.'
    return false
  }
  retryAction.value = () => interpretCustom(id, substage)
  const result = await callArchitect({
    action: 'custom',
    stage: id,
    substage: id === 'characters' ? (CAST_SUBSTAGE[substage] || 'ensemble') : undefined,
    context: buildContext(),
    input,
  }, `Menafsirkan arahan ${id}…`)
  if (!result?.data) return false
  if (id === 'characters') {
    st.data = mergeStageData('characters', st.data, result.data)
    st.notes = result.notes || ''
    st.acceptedId = ''
    st.skipped = false
    touch('characters', 'custom')
  } else {
    applyCustom(id, result.data, result.notes || '')
  }
  return true
}

async function runReview() {
  retryAction.value = () => runReview()
  const result = await callArchitect({ action: 'review', stage: 'review', context: buildContext() }, 'Memeriksa konsistensi…')
  if (!result) return false
  state.review = {
    summary: result.summary || (result.issues?.length ? '' : 'Tidak ada masalah besar yang ditemukan.'),
    issues: result.issues || [],
    updatedAt: Date.now(),
  }
  const reviewStage = stageState('review')
  reviewStage.updatedAt = Date.now()
  reviewStage.decision = 'edited'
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
  return true
}

function generateBibleFallback() {
  const stages = state.stages
  const description = stages.description?.data || {}
  const core = stages.core?.data || {}
  const beginning = stages.beginning?.data || {}
  const backstory = stages.backstory?.data || { world: {}, story: {} }
  const cast = stages.characters?.data || emptyStageData('characters')
  const plot = stages.plot?.data || {}
  const bible: any = normalizeBible({
    storyOverview: description.concept || core.premise || 'Ringkasan belum diisi.',
    corePremise: core.premise || description.concept || '',
    worldLore: [backstory.world?.history, backstory.world?.society, backstory.world?.rules].filter(Boolean).join('\n\n'),
    historicalBackground: [backstory.story?.precedingEvents, backstory.story?.pastConflicts, backstory.story?.secrets].filter(Boolean).join('\n\n'),
    characters: cast.characters || [],
    relationships: cast.relationships || [],
    factions: cast.factions || [],
    scenes: cast.scenes || [],
    ensembleArcs: plot.details ? [plot.details.slice(0, 400)] : [],
    narrativeStructure: plot.structure || '',
    mainPlot: plot.mainArc || '',
    secondaryPlots: [],
    openingScenario: beginning.openingSituation || beginning.hook || '',
    roleplayInstructions: 'Jalankan cerita sesuai konteks; setiap karakter hanya tahu informasi yang pernah ia peroleh, dan karakter off-screen tetap menjalankan agenda sendiri.',
  })
  state.bible = bible
  const previousFirstMessage = state.plot?.firstMessage
  state.plot = {
    firstMessage: previousFirstMessage,
    title: (description.concept || core.premise || 'Untitled Story').slice(0, 80),
    description: core.premise || description.concept || '',
    setting: description.setting || '',
    narrator: description.narrativeStyle || '',
    openingLine: beginning.hook || '',
    episode: beginning.openingSituation || '',
    about: [bible.worldLore, bible.historicalBackground, core.premise].filter(Boolean).join('\n\n'),
    tags: [description.genre, description.subgenre, description.atmosphere].filter(Boolean).join(', '),
    category: 'Story Chat',
    characters: (bible.characters || []).map((c: any) => ({
      name: c.name, role: c.role, status: c.status || c.currentStatus || 'active',
      description: c.description || c.personality || '', images: 0,
    })).filter((c: any) => c.name),
  }
  state.bibleUpdatedAt = Date.now()
  const bibleStage = stageState('bible')
  bibleStage.updatedAt = Date.now()
  bibleStage.decision = 'edited'
  error.value = ''
  notice.value = 'Story Bible disusun dari data lokal (fallback tanpa AI).'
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
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
  if (typeof localStorage !== 'undefined') localStorage.removeItem(STORAGE_KEY)
  Object.assign(state, makeDraft())
  restored.value = false
  error.value = ''
  notice.value = ''
  retryAction.value = null
}

function goToStage(id: string) {
  state.currentStage = id as StageId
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
  const index = stageIndex(id)
  const st = stageState(id)
  if (!st.updatedAt) return false
  for (const earlier of (STORY_STAGES as any[]).slice(0, Math.max(0, index))) {
    const prev = state.stages[earlier.id]
    if (prev && prev.updatedAt > st.updatedAt) return true
  }
  return false
}

export function useStoryArchitect() {
  return {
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
