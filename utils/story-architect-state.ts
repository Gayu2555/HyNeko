// Tipe + state factory + persistensi draft untuk wizard Story Architect.
// Dipisah dari useStoryArchitect.ts (logika panggilan AI + mutasi stage).
// Modul ini TIDAK memuat logika AI; hanya bentuk draft dan cara ia
// dihidrasi/disimpan ke localStorage.

import { reactive, ref } from 'vue'
// @ts-ignore - pure JS metadata shared with the server engine
import { STORY_STAGES, emptyStageData, normalizeBible, normalizeStageData } from '~~/packages/st-core/src/index.js'
import type { StoryIssue, StorySuggestion } from '~/composables/api/shared'

export const STORAGE_KEY = 'yume_story_architect_v1'
export const LEGACY_STORAGE_KEY = STORAGE_KEY

// Draft wizard per-user: key menyertakan identitas profil aktif agar ganti
// akun di browser yang sama tidak me-restore draft akun sebelumnya.
// Identitas berasal dari profil lokal (`useProfile`); profil adalah doc
// per-user di backend, jadi id/handle/nickname-nya stabil per akun.
export function architectStorageKey(identity?: string) {
    const id = String(identity || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').slice(0, 48)
    return id ? `${STORAGE_KEY}:${id}` : STORAGE_KEY
}

let currentStorageKey = STORAGE_KEY

export function setArchitectStorageIdentity(identity?: string) {
    currentStorageKey = architectStorageKey(identity)
    return currentStorageKey
}

export function getArchitectStorageKey() {
    return currentStorageKey
}

export const SUGGESTION_IDS = (STORY_STAGES as any[]).filter((s: any) => s.suggests).map((s: any) => s.id as StageId)

export const CAST_SUBSTAGE: Record<string, string> = {
  characters: 'character',
  relationships: 'relationship',
  factions: 'faction',
  scenes: 'scene',
}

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

export function makeStage(id: string): StageState {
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

export function makeDraft(): StoryArchitectDraft {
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

export const state = reactive<StoryArchitectDraft>(makeDraft())
export const restored = ref(false)

export function hydrateArchitectDraft() {
  if (typeof localStorage === 'undefined') return
  try {
    let raw = localStorage.getItem(currentStorageKey)
    if (!raw && currentStorageKey !== LEGACY_STORAGE_KEY) {
      // Migrasi sekali: draft lama (key global) dipindah ke key per-user
      // pertama yang membuka wizard dengan identitas itu, lalu key lama
      // dihapus agar tidak bocor ke akun lain.
      const legacy = localStorage.getItem(LEGACY_STORAGE_KEY)
      if (legacy) {
        try { localStorage.setItem(currentStorageKey, legacy) } catch { /* quota */ }
        localStorage.removeItem(LEGACY_STORAGE_KEY)
        raw = legacy
      }
    }
    if (!raw) return
    const saved = JSON.parse(raw)
    if (!saved || saved.version !== 1 || !saved.stages) return
    const fresh = makeDraft()
    fresh.id = saved.id || fresh.id
    if ((STORY_STAGES as any[]).some((s: any) => s.id === saved.currentStage)) fresh.currentStage = saved.currentStage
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

let saveTimer: ReturnType<typeof setTimeout> | null = null

export function persistArchitectDraft() {
  if (typeof localStorage === 'undefined') return
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(currentStorageKey, JSON.stringify(state)) } catch { /* quota */ }
  }, 300)
}

export function clearPersistTimer() {
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
}

export function stageState(id: string) {
  if (!state.stages[id]) state.stages[id] = makeStage(id)
  return state.stages[id]
}

export function stageIndex(id: string) {
  return (STORY_STAGES as any[]).findIndex((stage) => stage.id === id)
}

export function dataFilled(id: string) {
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

export function isFilled(id: string) {
  if (id === 'review') return Boolean(state.review)
  if (id === 'bible') return Boolean(state.bible)
  return stageState(id).skipped || dataFilled(id)
}

// Peringatan bible tipis: stage creation yang kosong atau dilewati tidak
// menghalangi generate (keputusan desain: skip eksplisit), tetapi bible
// hasil fallback lokal dari stage kosong bisa sangat tipis. Laporkan
// stage mana yang kosong/dilewati agar pengguna tidak terkejut, tanpa
// memblokir alur.
export function thinBibleWarnings() {
  const warnings: string[] = []
  for (const stage of STORY_STAGES as any[]) {
    if (!stage.suggests) continue
    const entry = stageState(stage.id)
    if (entry.skipped) warnings.push(`Stage "${stage.label || stage.id}" dilewati — bible akan tipis di bagian itu.`)
    else if (!dataFilled(stage.id)) warnings.push(`Stage "${stage.label || stage.id}" masih kosong.`)
  }
  return warnings
}

export function touch(id: string, decision: StageState['decision'] = 'edited') {
  const st = stageState(id)
  st.updatedAt = Date.now()
  if (decision) st.decision = decision
  state.updatedAt = Date.now()
}

export function setPath(data: any, path: string, value: any) {
  const keys = path.split('.')
  let node = data
  for (const key of keys.slice(0, -1)) {
    if (!node[key] || typeof node[key] !== 'object') node[key] = {}
    node = node[key]
  }
  node[keys[keys.length - 1]] = value
}
