// Shared state + tipe domain bersama untuk lapisan API klien.
// Dipecah dari useApi.ts (god-composable): file ini hanya memuat
// tipe, blok prompt default, dan store singleton lintas-panggilan.

import { ref, type Ref } from 'vue'
// @ts-ignore - blok prompt murni JS, dipakai juga oleh test dan server
import { DEFAULT_PROMPT_BLOCKS, migratePromptBlocks } from '~/packages/st-core/src/index.js'
// @ts-ignore - reasoning kanonik tunggal di st-core (klien tidak meniru lagi)
import { stripReasoningText as stripReasoningTextCore } from '~/packages/st-core/src/index.js'

/** Strip blok reasoning dari balasan model — implementasi kanonik st-core. */
export function stripReasoningText(text: string, templateName: string): string {
  return stripReasoningTextCore(text, templateName)
}

export interface PromptOptions {
  charName: string
  charDescription: string
  scenario: string
  userName: string
  personaDescription: string
  worldInfoJson: string
  instructPreset: string
  reasoningName: string
  model: string
  contextSize: number
  maxTokens: number
  temperature: number
  topP: number
  frequencyPenalty: number
  presencePenalty: number
  repeatPenalty: number
  stop: string
  penaltyMode: 'auto' | 'openai' | 'llama' | 'vllm' | 'off'
  glossary: string
  directorIntensity: number
  dynamicSampling: boolean
  autoUpdateWorld: boolean
  multiSpeaker: boolean
  nsfw: boolean
  customUrl: string
  provider: string
  apiKey: string
  systemPrompt: string
}

export interface AccountUser {
  id: string
  email: string
  username: string
  birth_date: string
}

export interface WorldStateView {
  time: string
  location: string
  conflict: string
  tension: number
  mood: string
  beat: string
  sampling?: { temperature: number; topP: number; frequencyPenalty: number; presencePenalty: number; tension: number; phase: string }
  factions?: { name: string; goal: string; attitude: string; alliances?: string[]; rivalries?: string[] }[]
  quest?: { title: string; stage: string; stakes: string } | null
  timeline?: string[]
  present: { name: string; role: string; personality: string }[]
}

export interface StoryIdea {
  title: string
  logline: string
  tone: string
  setting: string
  hook: string
  characters: string[]
}

export interface StoryDraft {
  title: string
  description: string
  setting: string
  about: string
  narrator: string
  openingLine: string
  episode: string
  tags: string
  category: 'Featured' | 'Story Chat' | 'Visual Novel'
  characters: { name: string; role: string; personality: string; motivation: string }[]
}

export interface StorySuggestion {
  id: string
  title: string
  description: string
  why: string
  implications: string
  hasPayload?: boolean
  kind?: string
  payload: any
}

export interface StoryIssue {
  severity: 'low' | 'medium' | 'high'
  stage: string
  problem: string
  recommendation: string
}

export interface ArchitectResult {
  suggestions?: StorySuggestion[]
  data?: any
  notes?: string
  summary?: string
  issues?: StoryIssue[]
  bible?: any
  plot?: any
  recovered?: boolean
  contextCompacted?: boolean
  error?: string
}

export interface OpeningResult {
  narration?: string
  dialogue?: string
  openingLine?: string
  error?: string
}

export interface ContextUsage {
  contextSize: number
  maxTokens: number
  budget: number
  baseTokens: number
  historyTokens: number
  usedTokens: number
  keptMessages: number
  droppedMessages: number
  totalMessages: number
  breakdown?: Record<string, number>
}

// Blok prompt manager (urutan kustom).
export interface PromptBlock {
  id: string
  name: string
  role: string
  content: string
  enabled: boolean
}

export const MAX_HISTORY_MESSAGES = 24

export const DEFAULT_BLOCKS: PromptBlock[] = DEFAULT_PROMPT_BLOCKS as PromptBlock[]

// Template reasoning + stripper TIDAK lagi didefinisikan di klien:
// implementasi kanonik hanya di packages/st-core/src/index.js
// (stripReasoningText). Import dari sana via useApi facade.

export function loadBlocks(): PromptBlock[] {
  let blocks: PromptBlock[] = DEFAULT_BLOCKS.map((b) => ({ ...b }))
  try {
    const raw = localStorage.getItem('yume_blocks')
    if (raw) {
      const saved = JSON.parse(raw)
      if (Array.isArray(saved) && saved.length) blocks = saved as PromptBlock[]
    }
  } catch { /* abaikan */ }

  const ids = new Set(blocks.map((b: PromptBlock) => b.id))
  if (!ids.has('nsfw')) {
    const nsfw = DEFAULT_BLOCKS.find((b) => b.id === 'nsfw')
    if (nsfw) {
      blocks.unshift({ ...nsfw })
      ids.add('nsfw')
    }
  }
  if (!ids.has('director')) {
    const director = DEFAULT_BLOCKS.find((b) => b.id === 'director')
    if (director) {
      const systemIndex = blocks.findIndex((b: PromptBlock) => b.id === 'system')
      blocks.splice(systemIndex >= 0 ? systemIndex + 1 : 0, 0, { ...director })
      ids.add('director')
    }
  }
  if (!ids.has('persona')) {
    const persona = DEFAULT_BLOCKS.find((b) => b.id === 'persona')
    if (persona) {
      const charIndex = blocks.findIndex((b: PromptBlock) => b.id === 'character')
      blocks.splice(charIndex >= 0 ? charIndex : blocks.length, 0, { ...persona })
      ids.add('persona')
    }
  }
  const missing = ['world', 'scene', 'npcs'].filter((id) => !ids.has(id))
  if (missing.length) {
    const charIndex = blocks.findIndex((b: PromptBlock) => b.id === 'character')
    let insertAt = charIndex >= 0 ? charIndex + 1 : blocks.length
    for (const id of missing) {
      const def = DEFAULT_BLOCKS.find((b) => b.id === id)
      if (def) blocks.splice(insertAt++, 0, { ...def })
    }
  }
  return migratePromptBlocks(blocks as any) as PromptBlock[]
}

// stripReasoningText lama (duplikat klien yang membiarkan thinking
// tak-tertutup bocor) sudah dihapus. Pakai implementasi kanonik st-core:

// Singleton lintas-panggilan useApi(): base/token/opts/blocks/loading
// dipertahankan persis seperti sebelumnya agar semua halaman berbagi
// state yang sama tanpa Pinia.
export interface SharedApiState {
  base: Ref<string>
  apiToken: Ref<string>
  opts: PromptOptions
  blocks: Ref<PromptBlock[]>
  loading: Ref<boolean>
}

let shared: SharedApiState | null = null

export function getSharedState(init: () => SharedApiState): SharedApiState {
  if (!shared) shared = init()
  return shared
}
