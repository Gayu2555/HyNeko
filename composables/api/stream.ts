// Mesin streaming SSE + panggilan LLM sekali-jalan (architect, opening,
// summarize, world pulse/update, models, provider test, BYOK keys).
// Dipecah dari useApi.ts; perilaku retry/SSE dipertahankan persis.

import type { Ref } from 'vue'
import type { ApiClient } from './client'
import type {
  ArchitectResult,
  ContextUsage,
  OpeningResult,
  PromptOptions,
  SharedApiState,
  StoryDraft,
  StoryIdea,
  WorldStateView,
} from './shared'
import { DEFAULT_BLOCKS, MAX_HISTORY_MESSAGES } from './shared'

export interface StreamApi {
  generateOpening(context: any, signal?: AbortSignal): Promise<OpeningResult>
  summarizeChat(chatId: string, messages: { role: string; content: string }[], previousSummary?: string, signal?: AbortSignal): Promise<{ summary?: string; error?: string }>
  listModels(provider: string, customUrl: string, apiKey?: string): Promise<{ models: { id: string; name: string; provider?: string }[] }>
  autoStory(payload: { stage: 'ideas' | 'draft'; prompt: string; idea?: StoryIdea; direction?: string }): Promise<{ ideas?: StoryIdea[]; draft?: StoryDraft; error?: string }>
  architect(payload: { action: 'suggest' | 'custom' | 'review' | 'bible' | 'rewrite'; stage?: string; substage?: string; context?: any; input?: string; count?: number }, signal?: AbortSignal): Promise<ArchitectResult>
  testProvider(provider: string, customUrl: string, model: string, apiKey?: string): Promise<{ ok: boolean; error?: string; text?: string }>
  saveApiKey(provider: string, apiKey: string, label?: string): Promise<{ provider: string; hint: string; label: string; updatedAt: number }>
  listApiKeys(): Promise<{ provider: string; hint: string; label: string; updatedAt: number }[]>
  deleteApiKey(provider: string): Promise<{ provider: string }>
  worldPulse(chatId: string, history: { role: string; content: string }[], intensity: number): Promise<{ narration: string; compact: WorldStateView; source?: string }>
  worldUpdate(chatId: string, messages: { role: string; content: string }[]): Promise<{ ok: boolean; compact?: WorldStateView }>
  generateStream(
    history: { role: string; content: string; name?: string }[],
    onChunk: (text: string) => void,
    sessionId?: string,
    signal?: AbortSignal,
    historySummary?: string,
    openingDirective?: string,
  ): Promise<void>
}

export function createStreamApi(
  shared: SharedApiState,
  client: ApiClient,
  contextUsage: Ref<ContextUsage | null>,
  worldState: Ref<WorldStateView | null>,
  persist: () => void,
): StreamApi {
  const { base, apiToken, opts, blocks, loading } = shared
  const { api } = client

  function authHeaders(): Record<string, string> {
    return apiToken.value ? { 'X-Yume-Token': apiToken.value } : {}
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
        credentials: 'include',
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
        const payloadLine = trimmed.slice(5).trim()
        if (!payloadLine || payloadLine === '[DONE]') return
        try {
          const json = JSON.parse(payloadLine)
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
      client.setError('')
      persist()
    } catch (e) {
      // Abort (pengguna menekan Stop) bukan error: jangan munculkan banner merah.
      if (e instanceof DOMException && e.name === 'AbortError') throw e
      const errMessage = e instanceof Error ? e.message : String(e)
      const hint = e instanceof TypeError ? ' (server tidak terjangkau; jalankan "npm run dev")' : ''
      client.setError(errMessage + hint)
      throw e
    } finally {
      loading.value = false
    }
  }

  return {
    generateOpening, summarizeChat, listModels, autoStory, architect, testProvider,
    saveApiKey, listApiKeys, deleteApiKey, worldPulse, worldUpdate, generateStream,
  }
}
