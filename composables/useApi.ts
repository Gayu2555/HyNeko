// API client ke Nitro (buildChatPrompt + upstream stream).
import { reactive, ref, type Ref } from 'vue'
// @ts-ignore - blok prompt murni JS, dipakai juga oleh test dan server
import { DEFAULT_PROMPT_BLOCKS, migratePromptBlocks } from '~/packages/st-core/src/prompt-blocks.js'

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

const MAX_HISTORY_MESSAGES = 24

const DEFAULT_BLOCKS: PromptBlock[] = DEFAULT_PROMPT_BLOCKS as PromptBlock[]

const REASONING_TEMPLATES = [
  { name: 'Think XML', prefix: '<thinking>', suffix: '</thinking>', separator: '\n' },
  { name: 'Think Markdown', prefix: '**Thinking**\n\n', suffix: '\n\n**Answer**\n\n', separator: '\n' },
  { name: 'DeepSeek R1', prefix: '<｜begin▁thinking｜>', suffix: '<｜end▁thinking｜>', separator: '\n' },
  { name: 'Details', prefix: '<details>\n', suffix: '\n</details>\n\n', separator: '\n' },
  { name: 'None', prefix: '', suffix: '', separator: '' },
]

function loadBlocks(): PromptBlock[] {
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

let sharedBase: Ref<string> | null = null
let sharedToken: Ref<string> | null = null
let sharedOpts: PromptOptions | null = null
let sharedBlocks: Ref<PromptBlock[]> | null = null
const sharedLoading = ref(false)

export function stripReasoningText(text: string, name: string): string {
  const template = REASONING_TEMPLATES.find((t) => t.name === name)
  if (!template || !template.prefix) return text
  const start = text.indexOf(template.prefix)
  if (start === -1) return text
  const end = text.indexOf(template.suffix, start + template.prefix.length)
  if (end === -1) return text
  return `${text.slice(0, start)}${text.slice(end + template.suffix.length)}`.trim()
}

export function useApi() {
  const storedBase = localStorage.getItem('yume_api_base')
  const isLegacyBase = /^https?:\/\/[^/]+:(?:8000|8001)\/?$/.test(storedBase || '')
  const initialBase = storedBase && !isLegacyBase ? storedBase : ''
  const base = sharedBase ?? ref(initialBase)
  sharedBase = base
  const apiToken = sharedToken ?? ref(localStorage.getItem('yume_api_token') || '')
  sharedToken = apiToken
  const loading = sharedLoading
  const apiError = useState<string>('api-error', () => '')
  const contextUsage = useState<ContextUsage | null>('yume-context-usage', () => null)
  const worldState = useState<WorldStateView | null>('yume-world-state', () => null)
  // Sinyal live untuk daftar chat/drawer: naik setiap ada save/delete chat.
  const chatRevision = useState<number>('yume-chat-revision', () => 0)
  const bumpChatRevision = () => { chatRevision.value += 1 }
  const setError = (message: string) => { apiError.value = message }

  localStorage.removeItem('yume_apikey')

  const blocks = sharedBlocks ?? ref<PromptBlock[]>(loadBlocks())
  sharedBlocks = blocks

  const opts = sharedOpts ?? reactive<PromptOptions>({
    charName: localStorage.getItem('yume_char') || 'Jasmine',
    charDescription: localStorage.getItem('yume_char_desc') || '',
    scenario: localStorage.getItem('yume_scenario') || '',
    userName: 'User',
    personaDescription: localStorage.getItem('yume_persona') || '',
    worldInfoJson: localStorage.getItem('yume_wi') || '[]',
    instructPreset: localStorage.getItem('yume_instruct') || 'none',
    reasoningName: localStorage.getItem('yume_reasoning') || 'Think XML',
    model: localStorage.getItem('yume_model') || 'gpt-4o-mini',
    contextSize: Number(localStorage.getItem('yume_context_size')) || 8192,
    maxTokens: Number(localStorage.getItem('yume_max_tokens')) || 512,
    temperature: Number(localStorage.getItem('yume_temperature')) || 0.8,
    topP: Number(localStorage.getItem('yume_top_p') ?? 0.95),
    frequencyPenalty: Number(localStorage.getItem('yume_freq_penalty') ?? 0.2),
    presencePenalty: Number(localStorage.getItem('yume_pres_penalty') ?? 0),
    repeatPenalty: Number(localStorage.getItem('yume_repeat_penalty') ?? 1.08),
    stop: localStorage.getItem('yume_stop') || '',
    penaltyMode: (localStorage.getItem('yume_penalty_mode') as PromptOptions['penaltyMode']) || 'auto',
    glossary: localStorage.getItem('yume_glossary') || '',
    directorIntensity: Number(localStorage.getItem('yume_director')) || 1,
    dynamicSampling: localStorage.getItem('yume_dynamic_sampling') !== '0',
    autoUpdateWorld: localStorage.getItem('yume_auto_world') !== '0',
    multiSpeaker: localStorage.getItem('yume_multi_speaker') === '1',
    nsfw: localStorage.getItem('yume_nsfw') === '1',
    customUrl: localStorage.getItem('yume_custom_url') ?? '',
    provider: localStorage.getItem('yume_provider') || 'openai',
    apiKey: '',
    systemPrompt: localStorage.getItem('yume_sysprompt') || 'You are a roleplay character. Stay in character.',
  })
  sharedOpts = opts

  function authHeaders(): Record<string, string> {
    return apiToken.value ? { 'X-Yume-Token': apiToken.value } : {}
  }

  function persist() {
    localStorage.setItem('yume_api_base', base.value)
    localStorage.setItem('yume_api_token', apiToken.value)
    localStorage.setItem('yume_char', opts.charName)
    localStorage.setItem('yume_char_desc', opts.charDescription)
    localStorage.setItem('yume_scenario', opts.scenario)
    localStorage.setItem('yume_persona', opts.personaDescription)
    localStorage.setItem('yume_wi', opts.worldInfoJson)
    localStorage.setItem('yume_instruct', opts.instructPreset)
    localStorage.setItem('yume_reasoning', opts.reasoningName)
    localStorage.setItem('yume_model', opts.model)
    localStorage.setItem('yume_context_size', String(opts.contextSize))
    localStorage.setItem('yume_max_tokens', String(opts.maxTokens))
    localStorage.setItem('yume_temperature', String(opts.temperature))
    localStorage.setItem('yume_top_p', String(opts.topP))
    localStorage.setItem('yume_freq_penalty', String(opts.frequencyPenalty))
    localStorage.setItem('yume_pres_penalty', String(opts.presencePenalty))
    localStorage.setItem('yume_repeat_penalty', String(opts.repeatPenalty))
    localStorage.setItem('yume_stop', opts.stop)
    localStorage.setItem('yume_penalty_mode', opts.penaltyMode)
    localStorage.setItem('yume_glossary', opts.glossary)
    localStorage.setItem('yume_director', String(opts.directorIntensity))
    localStorage.setItem('yume_dynamic_sampling', opts.dynamicSampling ? '1' : '0')
    localStorage.setItem('yume_auto_world', opts.autoUpdateWorld ? '1' : '0')
    localStorage.setItem('yume_multi_speaker', opts.multiSpeaker ? '1' : '0')
    localStorage.setItem('yume_nsfw', opts.nsfw ? '1' : '0')
    localStorage.setItem('yume_custom_url', opts.customUrl)
    localStorage.setItem('yume_provider', opts.provider)
    localStorage.setItem('yume_sysprompt', opts.systemPrompt)
    localStorage.setItem('yume_blocks', JSON.stringify(blocks.value))
    localStorage.removeItem('yume_apikey')
  }

  function moveBlock(i: number, dir: -1 | 1) {
    const j = i + dir
    if (j < 0 || j >= blocks.value.length) return
    const arr = blocks.value
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }

  function resetBlocks() {
    blocks.value = DEFAULT_BLOCKS.map((b) => ({ ...b }))
  }

  async function ping() {
    const res = await fetch(`${base.value.replace(/\/$/, '')}/version`, { headers: authHeaders() })
    return res.ok
  }

  // Helper POST JSON.
  async function api<T = any>(path: string, body: any, options: { signal?: AbortSignal } = {}): Promise<T> {
    let res: Response
    try {
      res = await fetch(`${base.value.replace(/\/$/, '')}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify(body),
        signal: options.signal,
      })
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') throw e
      const message = `tidak dapat menghubungi server (${base.value || 'same-origin'}): ${e instanceof Error ? e.message : String(e)}. Jalankan "npm run dev".`
      setError(message)
      throw new Error(message)
    }

    if (!res.ok) {
      const raw = await res.text().catch(() => '')
      let message = `HTTP ${res.status}`
      if (raw) {
        try {
          const parsed = JSON.parse(raw)
          message = parsed?.detail || parsed?.error || message
        } catch {
          message = `${message}: ${raw.slice(0, 200)}`
        }
      }
      setError(message)
      throw new Error(message)
    }

    const text = await res.text()
    if (apiError.value) apiError.value = ''
    if (!text) return {} as T
    try {
      return JSON.parse(text) as T
    } catch {
      throw new Error(`respons server bukan JSON: ${text.slice(0, 160)}`)
    }
  }

  // --- Persistensi chat (Postgres) ---
  const saveChat = async (id: string, messages: any[]) => {
    const result = await api('/api/doc/save', { user: 'default', type: 'chat', id, data: messages })
    bumpChatRevision()
    return result
  }
  const loadChat = (id: string) =>
    api<any[]>('/api/doc/load', { user: 'default', type: 'chat', id })
  const listChats = () =>
    api<string[]>('/api/doc/list', { user: 'default', type: 'chat' })
  const deleteChat = async (id: string) => {
    const result = await api('/api/doc/delete', { user: 'default', type: 'chat', id })
    bumpChatRevision()
    return result
  }

  // --- Judul & ringkasan chat (metadata) ---
  const saveChatMeta = async (id: string, meta: { title?: string; summary?: string; summaryUpto?: number }) => {
    const result = await api('/api/doc/save', { user: 'default', type: 'chat_meta', id, data: meta })
    bumpChatRevision()
    return result
  }
  const loadChatMeta = (id: string) =>
    api<{ title?: string; summary?: string; summaryUpto?: number }>('/api/doc/load', { user: 'default', type: 'chat_meta', id })
  const saveChatTitle = async (id: string, title: string) => {
    const existing = await loadChatMeta(id).catch(() => ({} as { title?: string; summary?: string; summaryUpto?: number }))
    return saveChatMeta(id, { ...existing, title })
  }
  const loadChatTitle = (id: string) =>
    api<{ title?: string; summary?: string; summaryUpto?: number }>('/api/doc/load', { user: 'default', type: 'chat_meta', id })
  const listChatsMeta = () =>
    api<{ id: string; title: string }[]>('/api/doc/list-chats', { user: 'default' })
  const cleanupChatsWithoutPlot = async () => {
    const result = await api<{ deleted: number }>('/api/doc/cleanup-chats', { user: 'default' })
    bumpChatRevision()
    return result
  }

  const generateOpening = (context: any, signal?: AbortSignal) =>
    api<OpeningResult>('/api/story/opening', {
      ...context,
      model: opts.model,
      provider: opts.provider,
      custom_url: opts.customUrl,
      api_key: opts.apiKey,
      use_saved_key: true,
      context_size: opts.contextSize,
      glossary: opts.glossary,
    }, { signal })

  const summarizeChat = (
    chatId: string,
    messages: { role: string; content: string }[],
    previousSummary = '',
    signal?: AbortSignal,
  ) =>
    api<{ summary?: string; error?: string }>('/api/chat/summarize', {
      chat_id: chatId,
      messages,
      previous_summary: previousSummary,
      model: opts.model,
      provider: opts.provider,
      custom_url: opts.customUrl,
      api_key: opts.apiKey,
      use_saved_key: true,
      max_tokens: 600,
    }, { signal })

  const listModels = (provider: string, customUrl: string, apiKey = '') =>
    api<{ models: { id: string; name: string; provider?: string }[] }>('/api/models/list', {
      provider,
      custom_url: customUrl,
      api_key: apiKey,
      use_saved_key: true,
    })

  const autoStory = (payload: {
    stage: 'ideas' | 'draft'
    prompt: string
    idea?: StoryIdea
    direction?: string
  }) =>
    api<{ ideas?: StoryIdea[]; draft?: StoryDraft; error?: string }>('/api/story/auto', {
      ...payload,
      model: opts.model,
      provider: opts.provider,
      custom_url: opts.customUrl,
      api_key: opts.apiKey,
      use_saved_key: true,
      context_size: opts.contextSize,
      max_tokens: payload.stage === 'ideas' ? 1400 : 2800,
    })

  const architect = (payload: {
    action: 'suggest' | 'custom' | 'review' | 'bible' | 'rewrite'
    stage?: string
    substage?: string
    context?: any
    input?: string
    count?: number
  }, signal?: AbortSignal) =>
    api<ArchitectResult>('/api/story/architect', {
      ...payload,
      model: opts.model,
      provider: opts.provider,
      custom_url: opts.customUrl,
      api_key: opts.apiKey,
      use_saved_key: true,
      context_size: opts.contextSize,
    }, { signal })

  const testProvider = (provider: string, customUrl: string, model: string, apiKey = '') =>
    api<{ ok: boolean; error?: string; text?: string }>('/api/provider/test', {
      provider,
      custom_url: customUrl,
      model,
      api_key: apiKey,
      use_saved_key: true,
    })

  const saveApiKey = (provider: string, apiKey: string, label = '') =>
    api<{ provider: string; hint: string; label: string; updatedAt: number }>('/api/keys/save', {
      provider,
      api_key: apiKey,
      label,
    })
  const listApiKeys = () =>
    api<{ provider: string; hint: string; label: string; updatedAt: number }[]>('/api/keys/list', {})
  const deleteApiKey = (provider: string) =>
    api<{ provider: string }>('/api/keys/delete', { provider })

  const worldPulse = (chatId: string, history: { role: string; content: string }[], intensity: number) =>
    api<{ narration: string; compact: WorldStateView; source?: string }>('/api/world/pulse', {
      chat_id: chatId,
      intensity,
      history,
      character_name: opts.charName,
      player_name: opts.userName,
      player_persona: opts.personaDescription,
      model: opts.model,
      provider: opts.provider,
      custom_url: opts.customUrl,
      api_key: opts.apiKey,
      use_saved_key: true,
      max_tokens: Math.min(Math.max(opts.maxTokens, 550), 700),
      temperature: Math.min(opts.temperature, 0.6),
    })

  const worldUpdate = (chatId: string, messages: { role: string; content: string }[]) =>
    api<{ ok: boolean; compact?: WorldStateView }>('/api/world/update', {
      chat_id: chatId,
      messages,
      model: opts.model,
      provider: opts.provider,
      custom_url: opts.customUrl,
      api_key: opts.apiKey,
      use_saved_key: true,
      max_tokens: 300,
    })

  // --- Dokumen generik (story/plot/sourcebook/profile/post) ---
  const saveDoc = (type: string, id: string, data: any, expectedUpdatedAt?: number) =>
    api<{ ok: boolean; updatedAt?: number }>('/api/doc/save', {
      user: 'default', type, id, data,
      ...(expectedUpdatedAt ? { expected_updated_at: expectedUpdatedAt } : {}),
    })
  const loadDoc = (type: string, id: string) =>
    api<any>('/api/doc/load', { user: 'default', type, id })
  const loadDocWithMeta = (type: string, id: string) =>
    api<{ data: any; updatedAt: number }>('/api/doc/load', { user: 'default', type, id, with_meta: true })
  const listDocs = (type: string) =>
    api<string[]>('/api/doc/list', { user: 'default', type })
  const deleteDoc = async (type: string, id: string) => {
    const result = await api('/api/doc/delete', { user: 'default', type, id })
    if (type === 'plot' || type === 'story' || type === 'chat') bumpChatRevision()
    return result
  }
  const toggleLike = (type: string, id: string) =>
    api<{ liked: boolean; likes: number }>('/api/doc/like', { user: 'default', type, id })

  // --- Object storage (MinIO/S3) ---
  const putObject = (key: string, dataBase64: string, contentType = 'application/octet-stream') =>
    api('/api/object/put', { key, data: dataBase64, contentType })
  const getObject = (key: string) =>
    api<{ data?: string }>('/api/object/get', { key })
  const deleteObject = (key: string) =>
    api('/api/object/delete', { key })

  async function getObjectDataUrl(key: string): Promise<string> {
    if (!key) return ''
    if (/^(data:|blob:|https?:)/.test(key)) return key
    const { data } = await getObject(key)
    if (!data) return ''
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
    let type = 'image/png'
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) type = 'image/jpeg'
    else if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) type = 'image/gif'
    else if (bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) type = 'image/webp'
    return `data:${type};base64,${data}`
  }

  // Upload avatar (File) ke MinIO.
  const AVATAR_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif'])
  const MAX_AVATAR_BYTES = 15 * 1024 * 1024

  async function uploadAvatar(file: File, name: string) {
    if (!AVATAR_TYPES.has(file.type)) throw new Error('tipe gambar tidak diizinkan')
    if (file.size > MAX_AVATAR_BYTES) throw new Error('ukuran gambar maksimal 15 MB')
    const bytes = new Uint8Array(await file.arrayBuffer())
    let binary = ''
    const chunk = 0x8000
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
    }
    const base64 = btoa(binary)
    const key = `avatars/${name.replace(/[^A-Za-z0-9._-]/g, '_')}`
    await putObject(key, base64, file.type)
    return key
  }

  // Kirim chatHistory (role user/character) + opsi -> stream balasan.
  async function generateStream(
    history: { role: string; content: string; name?: string }[],
    onChunk: (text: string) => void,
    sessionId = 'default',
    signal?: AbortSignal,
    historySummary = '',
    openingDirective = '',
  ) {
    loading.value = true
    try {
      let worldInfo: any[] = []
      try { worldInfo = JSON.parse(opts.worldInfoJson || '[]') } catch { worldInfo = [] }

      const nsfwBlock = blocks.value.find((b) => b.id === 'nsfw')
        || DEFAULT_BLOCKS.find((b) => b.id === 'nsfw')
      const promptManagerBlocks = opts.nsfw && nsfwBlock
        ? [{ ...nsfwBlock, enabled: true }, ...blocks.value.filter((b) => b.id !== 'nsfw')]
        : blocks.value

      const userStops = String(opts.stop || '')
        .split(/\n|,/)
        .map((value) => value.trim())
        .filter(Boolean)
      const playerStops = [...new Set([opts.userName]
        .flatMap((name) => {
          const display = String(name || '').trim()
          if (display.length < 3) return []
          const first = display.split(/\s+/)[0]
          return first.length >= 3 && first.toLowerCase() !== display.toLowerCase() ? [display, first] : [display]
        }))].slice(0, 2).map((name) => `\n${name}:`)
      const stopSequences = [...playerStops, ...userStops].slice(0, 4)

      const payload = JSON.stringify({
          prompt: {
            systemPrompt: opts.systemPrompt,
            character: { name: opts.charName, description: opts.charDescription, scenario: opts.scenario },
            userName: opts.userName,
            personaDescription: opts.personaDescription,
            worldInfo,
            chatHistory: history,
            macros: { char: opts.charName, user: opts.userName },
            promptManager: promptManagerBlocks,
            maxContext: MAX_HISTORY_MESSAGES,
            historySummary,
            glossary: opts.glossary,
          },
          model: opts.model,
          custom_url: opts.customUrl,
          provider: opts.provider,
          instruct_name: opts.instructPreset,
          reasoning_name: opts.reasoningName,
          api_key: opts.apiKey,
          use_saved_key: true,
          session_id: sessionId,
          context_size: opts.contextSize,
          max_tokens: opts.maxTokens,
          temperature: opts.temperature,
          top_p: opts.topP,
          frequency_penalty: opts.frequencyPenalty,
          presence_penalty: opts.presencePenalty,
          repeat_penalty: opts.repeatPenalty,
          stop: stopSequences,
          penalty_mode: opts.penaltyMode,
          glossary: opts.glossary,
          director_intensity: opts.directorIntensity,
          dynamic_sampling: opts.dynamicSampling,
          multi_speaker: opts.multiSpeaker,
          opening_directive: openingDirective,
        })
      const url = `${base.value.replace(/\/$/, '')}/api/prompt/generate`
      const doFetch = () => fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: payload,
        signal,
      })
      const extractErrorMessage = (raw: string) => {
        if (!raw) return ''
        try {
          const parsed = JSON.parse(raw)
          let value: any = parsed?.detail ?? parsed?.error ?? parsed?.message ?? ''
          if (typeof value === 'string' && value.trim().startsWith('{')) {
            try {
              const nested = JSON.parse(value)
              value = nested?.error ?? nested?.detail ?? nested?.message ?? value
            } catch { /* biarkan string asli */ }
          }
          if (value && typeof value === 'object') value = value.message || value.error?.message || value.detail || ''
          return typeof value === 'string' ? value : ''
        } catch {
          return raw.slice(0, 300)
        }
      }
      const isTransient = (status: number, message: string) =>
        status === 429 || status === 503 || status >= 500
        || /temporary error|try again|upstream_error|timeout|rate limit|overloaded/i.test(message)

      let res = await doFetch()
      let message = ''
      for (let attempt = 0; attempt < 3; attempt++) {
        if (res.ok && res.body) break
        const raw = await res.text().catch(() => '')
        message = extractErrorMessage(raw) || `HTTP ${res.status}`
        if (!isTransient(res.status, message) || attempt >= 2) throw new Error(message)
        await new Promise((resolve) => setTimeout(resolve, 1200 * (attempt + 1)))
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
        res = await doFetch()
      }
      if (!res.ok || !res.body) throw new Error(message || `HTTP ${res.status}`)

      const rawContext = res.headers.get('X-Yume-Context')
      if (rawContext) {
        try { contextUsage.value = JSON.parse(rawContext) } catch { /* abaikan */ }
      }
      const rawWorld = res.headers.get('X-Yume-World')
      if (rawWorld) {
        try { worldState.value = JSON.parse(decodeURIComponent(rawWorld)) } catch { /* abaikan */ }
      }

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buf = ''
      let streamError = ''
      const handleLine = (line: string) => {
        const trimmed = line.trim()
        if (!trimmed.startsWith('data:')) return
        const payload = trimmed.slice(5).trim()
        if (!payload || payload === '[DONE]') return
        try {
          const json = JSON.parse(payload)
          if (json?.error) {
            streamError = json.error?.message || json.error?.detail || (typeof json.error === 'string' ? json.error : 'upstream error')
            return
          }
          if (json?.detail && !json?.choices) {
            streamError = String(json.detail)
            return
          }
          const delta = json?.choices?.[0]?.delta?.content
          if (delta) onChunk(delta)
        } catch { /* abaikan baris non-JSON */ }
      }
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buf += decoder.decode(value, { stream: true })
        const lines = buf.split('\n')
        buf = lines.pop() || ''
        for (const line of lines) handleLine(line)
      }
      if (buf.trim()) handleLine(buf)
      if (streamError) throw new Error(streamError)
      if (apiError.value) apiError.value = ''
      persist()
    } catch (e) {
      // Abort (pengguna menekan Stop) bukan error: jangan munculkan banner merah.
      if (e instanceof DOMException && e.name === 'AbortError') throw e
      const message = e instanceof Error ? e.message : String(e)
      const hint = e instanceof TypeError ? ' (server tidak terjangkau; jalankan "npm run dev")' : ''
      setError(message + hint)
      throw e
    } finally {
      loading.value = false
    }
  }

  return { base, apiToken, loading, apiError, contextUsage, worldState, chatRevision, opts, blocks, ping, api, saveChat, loadChat, listChats, deleteChat, saveChatMeta, loadChatMeta, saveChatTitle, loadChatTitle, listChatsMeta, cleanupChatsWithoutPlot, toggleLike, generateOpening, summarizeChat, worldPulse, worldUpdate, listModels, testProvider, autoStory, architect, saveApiKey, listApiKeys, deleteApiKey, saveDoc, loadDoc, loadDocWithMeta, listDocs, deleteDoc, putObject, getObject, getObjectDataUrl, deleteObject, uploadAvatar, generateStream, persist, moveBlock, resetBlocks }
}