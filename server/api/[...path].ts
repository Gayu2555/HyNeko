import { defineEventHandler, getHeader, getRequestURL, readBody, sendStream, setHeader, setResponseStatus } from 'h3'
import { Readable, Transform } from 'node:stream'

import { isDbReady } from '~~/packages/st-core/src/db.js'
import { countLikes, deleteChatsWithoutPlot, deleteDoc, getDoc, getDocWithMeta, listChatsMeta, listDocs, relatedDocTypes, saveDoc, toggleLike } from '~~/packages/st-core/src/store.js'
import { deleteObject, getObject, isObjectStoreReady, putObject } from '~~/packages/st-core/src/object-store.js'
import { buildChatPrompt } from '~~/packages/st-core/src/prompt-builder.js'
import { buildStyleRules } from '~~/packages/st-core/src/style-flags.js'
import { buildWritingStyleRules } from '~~/packages/st-core/src/writing-style.js'
import { convertPrompt } from '~~/packages/st-core/src/prompt-converters.js'
import { createWorldInfoState } from '~~/packages/st-core/src/world-info.js'
import { INSTRUCT_PRESETS } from '~~/packages/st-core/src/instruct.js'
import { DEFAULT_REASONING_TEMPLATES } from '~~/packages/st-core/src/reasoning.js'
import { buildUpstreamRequest, createStreamNormalizer, isOpenAICompatible, isSamplingFieldError, resolveBaseUrl } from '~~/packages/st-core/src/providers.js'
import { applyStateUpdates, directScene, dynamicSampling, mentionsName, parseStateBlock, stripStateBlock, trimNarration, worldSnapshot } from '~~/packages/st-core/src/scene-director.js'
import { buildRepetitionHint, dedupeHistory, pickOpeningDirective } from '~~/packages/st-core/src/repetition-guard.js'
import { deleteApiKey, getApiKey, listApiKeys, saveApiKey } from '~~/packages/st-core/src/api-keys.js'
import { buildStoryWizardPrompt } from '~~/packages/st-core/src/story-wizard.js'
import { ACTION_MAX_TOKENS, buildArchitectPrompt, parseArchitectOutput, repairTruncatedJson } from '~~/packages/st-core/src/story-architect.js'
import { STORY_STAGES } from '~~/packages/st-core/src/story-stages.js'
import { buildOpeningMessages, buildNarratorMessages, buildStateUpdateMessages, completeText, completeTextResult, pickNarratorAngle, tooSimilar } from '../utils/llm'
import { MAX_BODY_BYTES, httpError, safeUrl, validKey, validateUpload } from '../utils/security'

const sessionStates = new Map<string, ReturnType<typeof createWorldInfoState>>()

function getSessionState(id: string) {
  const key = id || '__default__'
  if (!sessionStates.has(key)) sessionStates.set(key, createWorldInfoState())
  return sessionStates.get(key)!
}

function requireDb(event: any) {
  if (isDbReady()) return true
  setResponseStatus(event, 503)
  return false
}

function requireObjectStore(event: any) {
  if (isObjectStoreReady()) return true
  setResponseStatus(event, 503)
  return false
}

async function readJson(event: any): Promise<any> {
  try {
    return (await readBody(event)) || {}
  } catch {
    throw httpError('body JSON tidak valid', 400)
  }
}

function requireFields(body: any, fields: string[]) {
  for (const field of fields) {
    if (!body?.[field]) throw httpError(`${field} wajib diisi`, 400)
  }
}

function denyApiKeyDoc(body: any) {
  if (String(body?.type || '') === 'api_key') {
    throw httpError('type api_key hanya dapat diakses lewat /api/keys/*', 403)
  }
}

function readApiToken(event: any) {
  const header = String(getHeader(event, 'x-yume-token') || '').trim()
  if (header) return header.replace(/^Bearer\s+/i, '')
  const auth = String(getHeader(event, 'authorization') || '').trim()
  return /^Bearer\s+/i.test(auth) ? auth.replace(/^Bearer\s+/i, '') : ''
}

function tokenUserMap(): Record<string, string> {
  const raw = String(process.env.YUME_TOKEN_USERS || '').trim()
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const out: Record<string, string> = {}
    for (const [token, user] of Object.entries(parsed)) {
      if (token && typeof user === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(user)) out[token] = user
    }
    return out
  } catch {
    return {}
  }
}

function safeUser(value: unknown, fallback = 'default') {
  const user = String(value || '').trim()
  return /^[A-Za-z0-9_-]{1,64}$/.test(user) ? user : fallback
}

/** Token opsional: bila YUME_API_TOKEN / YUME_TOKEN_USERS diisi, semua /api/* wajib token. */
function resolveAuth(event: any) {
  const required = String(process.env.YUME_API_TOKEN || '').trim()
  const users = tokenUserMap()
  const fallbackUser = safeUser(process.env.YUME_DEFAULT_USER || 'default', 'default')
  if (!required && !Object.keys(users).length) {
    event.context.yumeUser = fallbackUser
    return fallbackUser
  }
  const token = readApiToken(event)
  if (required) {
    if (!token || token !== required) throw httpError('token API tidak valid', 401)
    event.context.yumeUser = users[token] || fallbackUser
    return event.context.yumeUser
  }
  if (!token || !users[token]) throw httpError('token API tidak valid', 401)
  event.context.yumeUser = users[token]
  return event.context.yumeUser
}

function currentUser(event: any) {
  return safeUser(event.context?.yumeUser || process.env.YUME_DEFAULT_USER || 'default', 'default')
}

async function resolveApiKey(user: string, provider: string, apiKey: string, useSavedKey = true) {
  if (apiKey) return apiKey
  if (useSavedKey === false) return ''
  try { return await getApiKey(user, provider) } catch { return '' }
}

const CLOUD_PROVIDERS = ['openai', 'claude', 'anthropic', 'gemini', 'google', 'cohere', 'mistral', 'xai', 'openrouter', 'deepseek']

async function resolveStoryProvider(body: any, user = 'default') {
  const provider = String(body.provider || 'openai')
  const apiKey = await resolveApiKey(user, provider, body.api_key || '', body.use_saved_key !== false)
  const customUrl = String(body.custom_url || '').trim()
  if (!apiKey && !customUrl && CLOUD_PROVIDERS.includes(provider)) {
    throw httpError(`API key provider "${provider}" belum ada. Simpan di Model Settings atau isi kolom API key.`, 400)
  }
  return { provider, apiKey, customUrl }
}

function parseJsonLoose(text: string) {
  const source = String(text || '').replace(/```json/gi, '').replace(/```/g, '').trim()
  try {
    const parsed = JSON.parse(source)
    if (typeof parsed === 'string') {
      try { return JSON.parse(parsed) } catch { return parsed }
    }
    return parsed
  } catch { /* lanjut */ }
  const start = source.indexOf('{')
  const end = source.lastIndexOf('}')
  if (start >= 0 && end > start) {
    try { return JSON.parse(source.slice(start, end + 1)) } catch { return null }
  }
  return null
}

function clipText(value: unknown, max = 400) {
  return String(value ?? '').trim().slice(0, max)
}

function describeWorld(world: any, npcs: any[]) {
  const activeQuest = (world?.quests || []).find((q: any) => q.status === 'active');
  const stages = activeQuest?.stages || [];
  const conflict = String(world?.conflict || '').trim();
  const worldText = [
    `Time: ${world?.time || 'present'}`,
    `Location: ${world?.location || 'the scene'}`,
    conflict ? `Active conflict: ${conflict}` : '',
    conflict ? `Tension: ${world?.tension || 0}/5` : '',
    (world?.factions || []).length ? `Factions: ${world.factions.map((f: any) => `${f.name} (${f.attitude}; ${f.goal})`).join('; ')}` : '',
    activeQuest ? `Active quest: ${activeQuest.title} — ${stages[activeQuest.stage] || ''}` : '',
    (world?.timeline || []).length ? `Recent events: ${world.timeline.slice(-3).map((e: any) => e.summary).join(' | ')}` : '',
    'Use only the characters, factions, and events listed above. Do not invent new named characters, factions, quests, or conflicts.',
  ].filter(Boolean).join('\n');
  const npcText = (npcs || []).map((npc: any) => `${npc.name} (${npc.role}): ${npc.personality}; motivation: ${npc.motivation}; status: ${npc.status}; location: ${npc.location}`).join('\n');
  return { worldText, npcText };
}

async function handleGenerate(event: any, user = 'default') {
  const body = await readJson(event)
  const {
    prompt = {},
    glossary = '',
    history_summary = '',
    model = 'gpt-4o-mini',
    custom_url = 'http://127.0.0.1:1234/v1',
    api_key = '',
    max_tokens = 512,
    temperature = 0.8,
    context_size = 0,
    director_intensity = 1,
    provider = 'openai',
    session_id = '',
    tools = null,
    instruct_name = '',
    reasoning_name = '',
    use_saved_key = true,
    top_p = undefined,
    frequency_penalty = undefined,
    presence_penalty = undefined,
    repeat_penalty = undefined,
    stop = [],
    penalty_mode = 'auto',
    dynamic_sampling = true,
    multi_speaker = false,
    opening_directive = '',
  } = body

  const resolvedInstruct = instruct_name && instruct_name !== 'none'
    ? (INSTRUCT_PRESETS[instruct_name] || null)
    : (prompt.instruct || null)
  const resolvedReasoning = reasoning_name && reasoning_name !== 'None'
    ? (DEFAULT_REASONING_TEMPLATES.find((t) => t.name === reasoning_name) || null)
    : (prompt.reasoning || null)

  const sessionKey = session_id || 'default'
  let plotDoc = null
  let worldDoc = null
  let npcDoc = null
  try {
    plotDoc = await getDoc(user, 'plot', sessionKey)
    if (!plotDoc) plotDoc = await getDoc(user, 'story', sessionKey)
    worldDoc = await getDoc(user, 'world_state', sessionKey)
    npcDoc = await getDoc(user, 'npcs', sessionKey)
  } catch { /* DB belum siap: director tetap jalan tanpa persistensi */ }

  const directed = directScene({
    chatId: sessionKey,
    plot: plotDoc || {},
    worldState: worldDoc || {},
    npcs: Array.isArray(npcDoc) ? npcDoc : [],
    history: prompt.chatHistory || [],
    characterName: prompt.character?.name,
    playerName: prompt.userName,
    playerPersona: prompt.personaDescription,
    intensity: director_intensity,
  })

  const rawHistory = Array.isArray(prompt.chatHistory) ? prompt.chatHistory : []
  const playerNames = new Set([prompt.userName]
    .map((name: any) => String(name || '').trim().toLowerCase())
    .filter(Boolean))
  const castNames = (Array.isArray((plotDoc as any)?.castNetwork?.characters)
    ? (plotDoc as any).castNetwork.characters
    : Array.isArray((plotDoc as any)?.storyBible?.characters)
      ? (plotDoc as any).storyBible.characters
      : [])
    .map((character: any) => String(character?.name || '').trim())
    .filter(Boolean)
  const presentNames = ((directed as any).compact?.present || [] as any[])
    .map((npc: any) => String(npc?.name || '').trim())
    .filter(Boolean)
  const uniqueNames = (names: string[]) => [...new Set(names)].filter((name) => name && !playerNames.has(name.toLowerCase()))
  const labelNames = uniqueNames([String(prompt.character?.name || '').trim(), ...castNames, ...presentNames])
  const speakerNames = multi_speaker
    ? uniqueNames([String(prompt.character?.name || '').trim(), ...presentNames])
    : []
  const firstCounts = new Map<string, number>()
  for (const name of labelNames) {
    const first = name.split(/\s+/)[0].toLowerCase()
    firstCounts.set(first, (firstCounts.get(first) || 0) + 1)
  }
  const labelSpeakers = labelNames.map((name) => {
    const first = name.split(/\s+/)[0]
    const aliasOk = first.length >= 3 && first.toLowerCase() !== name.toLowerCase() && firstCounts.get(first.toLowerCase()) === 1
    return { name, aliases: aliasOk ? [first] : [] }
  })
  const chatHistory = dedupeHistory(rawHistory, labelSpeakers)
  const repetition = buildRepetitionHint(rawHistory, 4, 16, labelSpeakers)
  const openingDirective = String(opening_directive || pickOpeningDirective()).slice(0, 160)

  // Sampling dinamis mengikuti fase cerita. Nilai user tetap jangkar; hanya
  // digeser sedikit (−/+ ~0.1) berdasarkan tension, mood, dan konflik.
  const sampling = dynamic_sampling === false
    ? {
        temperature: Number(temperature) || 0.8,
        topP: top_p,
        frequencyPenalty: frequency_penalty,
        presencePenalty: presence_penalty,
        tension: Number((directed.world as any).tension) || 0,
        phase: 'static',
      }
    : dynamicSampling(directed.world, {
        temperature: Number(temperature) || 0.8,
        topP: top_p,
        frequencyPenalty: frequency_penalty,
        presencePenalty: presence_penalty,
      })
  if (repetition.text) {
    sampling.frequencyPenalty = Math.max(0.3, Math.min(0.5, Number(sampling.frequencyPenalty || 0.2) + 0.1))
    sampling.presencePenalty = Math.max(0.1, Math.min(0.3, Number(sampling.presencePenalty || 0) + 0.05))
    // Guard hanya menaikkan sedikit dari nilai user; jangan memaksa suhu tinggi
    // karena suhu tinggi justru memicu word-salad pada model kecil.
    sampling.temperature = Math.min(1.05, Math.max(0.8, Number(sampling.temperature || 0.8) + 0.05))
    ;(sampling as any).repetitionGuard = true
    ;(sampling as any).minP = 0.05
  }
  ;(directed.compact as any).sampling = sampling
  setHeader(event, 'X-Yume-Sampling', JSON.stringify(sampling))

  // State dunia baru disimpan setelah request upstream berhasil (lihat di bawah),
  // supaya kegagalan provider tidak memajukan waktu/quest/faksi.

  const built = buildChatPrompt({
    ...prompt,
    chatHistory,
    repetitionHint: repetition.text,
    openingDirective,
    speakerNames,
    styleRules: buildStyleRules((plotDoc as any)?.styleFlags),
    writingStyleRules: buildWritingStyleRules((plotDoc as any)?.style),
    glossary: String(glossary || prompt.glossary || '').slice(0, 4000),
    historySummary: String(history_summary || prompt.historySummary || '').slice(0, 4000),
    instruct: resolvedInstruct,
    reasoning: resolvedReasoning,
    contextSize: context_size,
    maxTokens: max_tokens,
    worldStateText: directed.worldText,
    sceneText: directed.sceneText,
    npcDossiers: directed.npcText,
    worldInfoState: getSessionState(session_id),
  })

  if (built.context) {
    setHeader(event, 'X-Yume-Context', JSON.stringify(built.context))
  }
  setHeader(event, 'X-Yume-World', encodeURIComponent(JSON.stringify(directed.compact)))

  let resolvedApiKey = api_key
  if (!resolvedApiKey && use_saved_key !== false) {
    try { resolvedApiKey = await getApiKey(user, provider) } catch { /* DB/key belum siap */ }
  }

  const convertProvider = provider === 'anthropic-compatible' ? 'claude' : provider
  const converted = !isOpenAICompatible(provider)
    ? convertPrompt(convertProvider, built.messages, { useSystemPrompt: true, tools })
    : { messages: built.messages, ...(tools ? { tools } : {}) }

  const requestInput = {
    provider,
    baseUrl: safeUrl(custom_url),
    apiKey: resolvedApiKey,
    model,
    temperature: sampling.temperature,
    maxTokens: max_tokens,
    topP: sampling.topP,
    frequencyPenalty: sampling.frequencyPenalty,
    presencePenalty: sampling.presencePenalty,
    minP: (sampling as any).minP,
    repeatPenalty: repeat_penalty,
    stop,
    penaltyMode: penalty_mode,
    converted,
  }
  let spec = buildUpstreamRequest(requestInput)

  let upstreamRes: Response
  try {
    upstreamRes = await fetch(spec.url, {
      method: 'POST',
      headers: spec.headers,
      body: JSON.stringify(spec.body),
      signal: AbortSignal.timeout(180000),
    })
  } catch (error: any) {
    setResponseStatus(event, 502)
    return { error: `upstream tidak terjangkau: ${error.message}` }
  }

  let upstreamDetail = ''
  if (!upstreamRes.ok) {
    upstreamDetail = await upstreamRes.text().catch(() => '')
    if ((upstreamRes.status === 400 || upstreamRes.status === 422) && isSamplingFieldError(upstreamDetail)) {
      spec = buildUpstreamRequest({ ...requestInput, sampling: false })
      try {
        upstreamRes = await fetch(spec.url, {
          method: 'POST',
          headers: spec.headers,
          body: JSON.stringify(spec.body),
          signal: AbortSignal.timeout(180000),
        })
        upstreamDetail = upstreamRes.ok ? '' : await upstreamRes.text().catch(() => '')
      } catch (error: any) {
        setResponseStatus(event, 502)
        return { error: `upstream tidak terjangkau: ${error.message}` }
      }
    }
  }

  if (!upstreamRes.ok || !upstreamRes.body) {
    const detail = upstreamDetail || await upstreamRes.text().catch(() => '')
    setResponseStatus(event, upstreamRes.status || 502)
    return { error: `upstream error ${upstreamRes.status}`, detail: detail.slice(0, 800) }
  }

  // Upstream menerima request: baru sekarang world tick boleh disimpan.
  try {
    if (isDbReady()) {
      await saveDoc(user, 'world_state', sessionKey, directed.world)
      await saveDoc(user, 'npcs', sessionKey, directed.npcs)
    }
  } catch { /* abaikan kegagalan persistensi state */ }

  setHeader(event, 'Content-Type', 'text/event-stream')
  setHeader(event, 'Cache-Control', 'no-cache')
  setHeader(event, 'Connection', 'keep-alive')

  const normalizer = createStreamNormalizer(spec.kind)
  const transform = new Transform({
    transform(chunk: any, _encoding: any, callback: any) {
      try {
        callback(null, normalizer.push(chunk.toString('utf8')))
      } catch (error) {
        callback(error as Error)
      }
    },
    flush(callback: any) {
      try {
        const tail = normalizer.flush()
        if (tail) this.push(tail)
        callback()
      } catch (error) {
        callback(error as Error)
      }
    },
  })

  const nodeStream = Readable.fromWeb(upstreamRes.body as any).pipe(transform)
  return sendStream(event, nodeStream)
}

export default defineEventHandler(async (event) => {
  const path = getRequestURL(event).pathname
  setHeader(event, 'X-Content-Type-Options', 'nosniff')
  setHeader(event, 'Referrer-Policy', 'no-referrer')
  setHeader(event, 'Cache-Control', 'no-store')

  if (event.method !== 'POST') {
    setResponseStatus(event, 404)
    return { error: 'not found' }
  }

  try {
    resolveAuth(event)
  } catch (error: any) {
    setResponseStatus(event, error.status || 401)
    return { error: error.message }
  }

  const length = Number(getHeader(event, 'content-length') || 0)
  if (length > MAX_BODY_BYTES) {
    setResponseStatus(event, 413)
    return { error: 'payload terlalu besar' }
  }

  if (path === '/api/story/opening') {
    try {
      const body = await readJson(event)
      const user = currentUser(event)
      const { provider, apiKey, customUrl } = await resolveStoryProvider(body, user)
      const result = await completeTextResult({
        provider,
        customUrl,
        apiKey,
        model: String(body.model || 'gpt-4o-mini'),
        maxTokens: Math.min(Math.max(Number(body.max_tokens) || 700, 300), 1200),
        temperature: Math.min(Math.max(Number(body.temperature) || 0.8, 0.4), 1.1),
        timeoutMs: 60000,
        frequencyPenalty: 0.2,
        presencePenalty: 0,
        penaltyMode: 'auto',
      }, buildOpeningMessages({
        title: clipText(body.title, 200),
        description: clipText(body.description, 2000),
        setting: clipText(body.setting, 800),
        narrator: clipText(body.narrator, 800),
        about: clipText(body.about, 2600),
        characters: Array.isArray(body.characters)
          ? body.characters.slice(0, 8).map((character: any) => ({
              name: clipText(character?.name, 80),
              role: clipText(character?.role, 80),
              description: clipText(character?.description, 800),
            }))
          : [],
        characterName: clipText(body.characterName, 80),
        glossary: clipText(body.glossary, 1500),
      }))

      const text = String(result.text || '').trim()
      const parsed = parseStateBlock(text, true)
      let narration = String(parsed?.narration || '').trim()
      let dialogue = String(parsed?.dialogue || parsed?.openingLine || '').trim()
      if (!narration && !dialogue) {
        const paragraphs = text.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean)
        narration = paragraphs[0] || ''
        dialogue = paragraphs.slice(1).join('\n\n')
      }
      if (!narration && !dialogue) throw httpError('AI tidak mengembalikan first message', 502)
      return { narration, dialogue, openingLine: dialogue }
    } catch (error: any) {
      setResponseStatus(event, error.status || 502)
      return { error: error.message }
    }
  }

  if (path === '/api/chat/summarize') {
    try {
      const body = await readJson(event)
      const user = currentUser(event)
      const previous = clipText(body.previous_summary, 8000)
      const messages = Array.isArray(body.messages) ? body.messages : []
      if (!messages.length) return { summary: previous, upto: 0 }
      const transcript = messages.slice(-80)
        .map((message: any) => `${message?.role || 'assistant'}: ${clipText(message?.content, 1200)}`)
        .filter((line: string) => line.trim().length > 6)
        .join('\n')
      if (!transcript.trim()) return { summary: previous, upto: messages.length }

      const { provider, apiKey, customUrl } = await resolveStoryProvider(body, user)
      const settings = {
        provider,
        customUrl,
        apiKey,
        model: String(body.model || 'gpt-4o-mini'),
        maxTokens: Math.min(Math.max(Number(body.max_tokens) || 600, 200), 1200),
        temperature: 0.2,
        timeoutMs: 60000,
        frequencyPenalty: 0,
        presencePenalty: 0,
        penaltyMode: 'auto',
      }
      const text = await completeText(settings, [
        {
          role: 'system',
          content: [
            'You maintain a compact running summary of a roleplay story for context recovery.',
            'Keep canonical names, glossary terms, relationships, promises, injuries, items, and unresolved threads exactly as written.',
            'Do not invent facts, do not add interpretation, and do not write dialogue or actions for the user.',
            'Use plain, concrete language. Output 6-12 short bullet points, no headings.',
          ].join(' '),
        },
        {
          role: 'user',
          content: [
            previous ? `PREVIOUS SUMMARY\n${previous}` : 'PREVIOUS SUMMARY\n(none)',
            `NEW TRANSCRIPT\n${transcript}`,
          ].join('\n\n'),
        },
      ])
      if (!text) throw httpError('AI tidak mengembalikan ringkasan', 502)
      return { summary: text.slice(0, 8000), upto: messages.length }
    } catch (error: any) {
      setResponseStatus(event, error.status || 502)
      return { error: error.message }
    }
  }

  if (path === '/api/world/pulse') {
    try {
      const body = await readJson(event)
      const user = currentUser(event)
      const sessionKey = String(body.chat_id || 'default')

      // Pulse tidak boleh membaca pulse: buang pesan bertanda kind === 'pulse'.
      const cleanHistory = (Array.isArray(body.history) ? body.history : [])
        .filter((message: any) => message?.kind !== 'pulse')
      const previousNarrations: string[] = (Array.isArray(body.previous_narrations) ? body.previous_narrations : [])
        .slice(-8)
        .map((entry: any) => String(entry || ''))
        .filter(Boolean)

      let plotDoc = null
      let worldDoc = null
      let npcDoc = null
      try {
        plotDoc = await getDoc(user, 'plot', sessionKey)
        if (!plotDoc) plotDoc = await getDoc(user, 'story', sessionKey)
        worldDoc = await getDoc(user, 'world_state', sessionKey)
        npcDoc = await getDoc(user, 'npcs', sessionKey)
      } catch { /* DB belum siap */ }

      const directed = directScene({
        chatId: sessionKey,
        plot: plotDoc || {},
        worldState: worldDoc || {},
        npcs: Array.isArray(npcDoc) ? npcDoc : [],
        history: cleanHistory,
        characterName: body.character_name,
        playerName: body.player_name,
        playerPersona: body.player_persona,
        intensity: body.intensity,
      })

      const compact = worldSnapshot(directed.world, directed.npcs)
      const pulseSampling = dynamicSampling(directed.world, {
        temperature: Math.min(Math.max(Number(body.temperature) || 0.6, 0.35), 0.85),
        topP: 0.95,
        frequencyPenalty: 0.2,
        presencePenalty: 0,
      })
      ;(compact as any).sampling = pulseSampling

      const conflict = String((directed.world as any).conflict || '').trim()
      const recentText = cleanHistory
        .slice(-8)
        .map((message: any) => String(message?.content || ''))
        .join('\n')
        .toLowerCase()
      const presentMentioned = (compact.present || []).some((npc: any) =>
        mentionsName(recentText, npc?.name))
      // Dunia tetap berjalan selama ada plot/cast/konflik yang jelas. Tanpa
      // konflik, narrator diminta memberi beat ambient, bukan drama baru.
      const hasGroundedScene = Boolean(conflict || compact.quest || presentMentioned || plotDoc || (compact.present || []).length)

      const persistWorld = async () => {
        try {
          if (isDbReady()) {
            await saveDoc(user, 'world_state', sessionKey, directed.world)
            await saveDoc(user, 'npcs', sessionKey, directed.npcs)
          }
        } catch { /* abaikan */ }
      }

      if (!hasGroundedScene) {
        await persistWorld()
        return { narration: '', compact, source: 'idle' }
      }

      const provider = String(body.provider || 'openai')
      const baseSettings = {
        provider,
        customUrl: String(body.custom_url || ''),
        apiKey: await resolveApiKey(user, provider, body.api_key || '', body.use_saved_key !== false),
        model: String(body.model || 'gpt-4o-mini'),
        // Beri ruang untuk narasi + blok state opsional; jangan potong di tengah.
        maxTokens: Math.min(Math.max(Number(body.max_tokens) || 550, 300), 700),
        temperature: pulseSampling.temperature,
        topP: pulseSampling.topP,
        frequencyPenalty: pulseSampling.frequencyPenalty,
        presencePenalty: pulseSampling.presencePenalty,
        penaltyMode: 'auto',
      }

      const timeline = ((directed.world as any).timeline || [])
        .slice(-4)
        .map((entry: any) => entry.summary)
      const recentTurns = cleanHistory.slice(-4)

      let narration = ''
      let source = 'idle'
      let lastAngle = ''

      for (let attempt = 0; attempt < 2; attempt++) {
        lastAngle = pickNarratorAngle(lastAngle)
        let text = ''
        try {
          text = await completeText(
            {
              ...baseSettings,
              // Percobaan ke-2 sedikit lebih bebas supaya tidak mengulang hasil yang ditolak.
              temperature: Math.min(0.95, (baseSettings.temperature || 0.6) + 0.1 + attempt * 0.1),
            },
            buildNarratorMessages({
              worldText: directed.worldText,
              sceneText: '',
              npcText: directed.npcText,
              timeline,
              recentMessages: recentTurns,
              angle: lastAngle,
            }),
          )
        } catch { /* coba lagi atau menyerah */ }
        if (!text) continue

        // Hanya blok <state> eksplisit yang boleh mengubah world.
        const updates = parseStateBlock(text, true)
        const stripped = trimNarration(stripStateBlock(text))
        if (!stripped) continue

        // Tolak narasi yang terlalu mirip dengan pulse sebelumnya.
        if (tooSimilar(stripped, previousNarrations)) {
          previousNarrations.push(stripped)
          continue
        }

        if (updates) applyStateUpdates(directed.world, directed.npcs, updates)
        narration = stripped
        source = 'llm'
        break
      }

      // Fallback deterministik hanya dipakai kalau tidak mirip pulse sebelumnya.
      if (!narration) {
        const fallback = String(directed.narration || '').trim()
        if (fallback && !tooSimilar(fallback, previousNarrations)) {
          narration = fallback
          source = 'fallback'
        }
      }

      await persistWorld()
      return { narration, compact, source, angle: lastAngle }
    } catch (error: any) {
      setResponseStatus(event, error.status || 500)
      return { error: error.message }
    }
  }

  if (path === '/api/story/auto') {
    try {
      const body = await readJson(event)
      const user = currentUser(event)
      const stage = String(body.stage || 'ideas')
      if (stage !== 'ideas' && stage !== 'draft') throw httpError('stage tidak dikenal', 400)
      const prompt = clipText(body.prompt, 400)
      if (!prompt) throw httpError('prompt wajib diisi', 400)

      const idea = body.idea && typeof body.idea === 'object' ? body.idea : {}
      const direction = clipText(body.direction, 200)
      const rawContextSize = Math.max(0, Number(body.context_size) || 0)
      const contextSize = rawContextSize >= 512 ? rawContextSize : 0
      const stageMaxTokens = stage === 'ideas' ? 1400 : 2800
      const requestedMaxTokens = Math.min(Math.max(Number(body.max_tokens) || stageMaxTokens, 256), 6000)
      const maxTokens = contextSize > 0
        ? Math.max(64, Math.min(requestedMaxTokens, contextSize < 1024 ? Math.floor(contextSize * 0.35) : Math.floor(contextSize / 2)))
        : requestedMaxTokens
      const requestedTemperature = Number(body.temperature)
      const temperature = Number.isFinite(requestedTemperature)
        ? Math.min(Math.max(requestedTemperature, 0), 2)
        : (stage === 'ideas' ? 0.9 : 0.8)

      const { provider, apiKey, customUrl } = await resolveStoryProvider(body, user)
      const settings = {
        provider,
        customUrl,
        apiKey,
        model: String(body.model || 'gpt-4o-mini'),
        maxTokens,
        temperature,
        timeoutMs: 60000,
        frequencyPenalty: 0,
        presencePenalty: 0,
        penaltyMode: 'auto',
      }

      const wizard = buildStoryWizardPrompt({
        stage,
        prompt,
        idea,
        direction,
        contextSize,
        maxTokens,
        userName: String(body.user_name || 'User'),
      })
      if (wizard.context) setHeader(event, 'X-Yume-Context', JSON.stringify(wizard.context))

      const result = await completeTextResult(settings, wizard.messages)
      if (!result.text) {
        const reason = result.error || (result.finishReason ? `finish_reason: ${result.finishReason}` : 'provider tidak mengirim konten')
        throw httpError(`AI tidak mengembalikan jawaban: ${reason}`, 502)
      }
      const text = result.text

      if (stage === 'ideas') {
        const data = parseJsonLoose(text) || repairTruncatedJson(text)
        const firstArray = data && typeof data === 'object' && !Array.isArray(data)
          ? Object.values(data as Record<string, any>).find((value) => Array.isArray(value))
          : null
        const raw = Array.isArray(data?.ideas) ? data.ideas
          : Array.isArray(data?.recommendations) ? data.recommendations
          : Array.isArray(data?.stories) ? data.stories
          : Array.isArray(data?.results) ? data.results
          : Array.isArray(data?.items) ? data.items
          : Array.isArray(data) ? data
          : Array.isArray(firstArray) ? firstArray
          : data && typeof data === 'object' ? Object.values(data as Record<string, any>).filter((value) => value && typeof value === 'object')
          : []
        const ideas = raw.map((entry: any) => {
          if (typeof entry === 'string') {
            return { title: clipText(entry, 80), logline: clipText(entry, 240), tone: '', setting: '', hook: '', characters: [] }
          }
          return {
            title: clipText(entry?.title || entry?.name, 80),
            logline: clipText(entry?.logline || entry?.description || entry?.summary || entry?.premise, 240),
            tone: clipText(entry?.tone || entry?.genre, 60),
            setting: clipText(entry?.setting || entry?.world, 120),
            hook: clipText(entry?.hook || entry?.conflict, 240),
            characters: Array.isArray(entry?.characters) ? entry.characters.map((c: any) => clipText(typeof c === 'string' ? c : c?.name, 60)).filter(Boolean) : [],
          }
        }).filter((idea: any) => idea.title || idea.logline).slice(0, 6)
        if (!ideas.length) {
          const snippet = text.replace(/\s+/g, ' ').slice(0, 240)
          throw httpError(`AI tidak mengembalikan ide yang valid. Respons: ${snippet}`, 502)
        }
        return { ideas }
      }

      const data = parseJsonLoose(text) || repairTruncatedJson(text)
      if (!data || typeof data !== 'object') {
        const snippet = text.replace(/\s+/g, ' ').slice(0, 240)
        throw httpError(`AI tidak mengembalikan draft yang valid. Respons: ${snippet}`, 502)
      }
      const source = data.draft || data.plot || data.story || data
      const characters = (Array.isArray(source.characters) ? source.characters : [])
        .map((c: any) => typeof c === 'string'
          ? { name: clipText(c, 60), role: '', personality: '', motivation: '' }
          : {
              name: clipText(c?.name, 60),
              role: clipText(c?.role, 80),
              personality: clipText(c?.personality, 240),
              motivation: clipText(c?.motivation, 240),
            })
        .filter((c: any) => c.name)
      const category = ['Story Chat', 'Visual Novel'].includes(source.category) ? source.category : 'Featured'
      return {
        draft: {
          title: clipText(source.title || idea.title || 'Untitled Story', 80),
          description: clipText(source.description || idea.logline || prompt, 600),
          setting: clipText(source.setting || idea.setting || '', 300),
          about: clipText(source.about || source.backstory, 2400),
          narrator: clipText(source.narrator, 600),
          openingLine: clipText(source.openingLine, 400),
          episode: clipText(source.episode, 2400),
          tags: Array.isArray(source.tags)
            ? source.tags.map((t: any) => clipText(t, 30)).filter(Boolean).join(', ')
            : clipText(source.tags, 200),
          category,
          characters,
        },
      }
    } catch (error: any) {
      setResponseStatus(event, error.status || 502)
      return { error: error.message }
    }
  }

  if (path === '/api/story/architect') {
    try {
      const body = await readJson(event)
      const user = currentUser(event)
      const action = String(body.action || 'suggest')
      if (!['suggest', 'custom', 'review', 'bible', 'rewrite'].includes(action)) throw httpError('action tidak dikenal', 400)
      const stage = String(body.stage || 'description')
      const stageMeta = STORY_STAGES.find((entry) => entry.id === stage)
      if ((action === 'suggest' || action === 'custom') && (!stageMeta || !stageMeta.suggests)) {
        throw httpError('stage tidak dikenal', 400)
      }
      const substage = stage === 'characters' ? String(body.substage || 'ensemble') : ''
      if (stage === 'characters' && !['ensemble', 'character', 'relationship', 'faction', 'scene'].includes(substage)) {
        throw httpError('substage tidak dikenal', 400)
      }
      const input = clipText(body.input, action === 'rewrite' ? 12000 : 4000)
      if (action === 'custom' && !input) throw httpError('arahan custom wajib diisi', 400)
      const count = Math.min(Math.max(Number(body.count) || 3, 2), 4)
      const context = body.context && typeof body.context === 'object' ? body.context : {}
      const rawContextSize = Math.max(0, Number(body.context_size) || 0)
      const contextSize = rawContextSize >= 512 ? rawContextSize : 0
      const defaultMax = action === 'suggest' && stage === 'characters' && substage === 'ensemble'
        ? 3200
        : ACTION_MAX_TOKENS[action as keyof typeof ACTION_MAX_TOKENS] || 1500
      const requestedMaxTokens = Math.min(Math.max(Number(body.max_tokens) || defaultMax, 256), 6000)
      const maxTokens = contextSize > 0
        ? Math.max(64, Math.min(requestedMaxTokens, contextSize < 1024 ? Math.floor(contextSize * 0.35) : Math.floor(contextSize / 2)))
        : requestedMaxTokens
      const effectiveCount = maxTokens < 1200 ? Math.min(count, 2) : count
      const requestedTemperature = Number(body.temperature)
      const fallbackTemperature = action === 'review' ? 0.2 : action === 'bible' ? 0.5 : action === 'suggest' ? 0.9 : 0.8
      const temperature = Number.isFinite(requestedTemperature)
        ? Math.min(Math.max(requestedTemperature, 0), 2)
        : fallbackTemperature

      const { provider, apiKey, customUrl } = await resolveStoryProvider(body, user)
      const settings = {
        provider,
        customUrl,
        apiKey,
        model: String(body.model || 'gpt-4o-mini'),
        maxTokens,
        temperature,
        timeoutMs: action === 'bible' ? 90000 : 60000,
        frequencyPenalty: 0,
        presencePenalty: 0,
        penaltyMode: 'auto',
      }

      let currentMaxTokens = maxTokens
      let parsed: any = null
      let lastText = ''
      let lastReason = ''
      let lastUsage: any = null

      for (let attempt = 0; attempt < 2; attempt++) {
        const architect = buildArchitectPrompt({
          action: action as 'suggest' | 'custom' | 'review' | 'bible',
          stage,
          substage,
          context,
          input,
          count: effectiveCount,
          contextSize,
          maxTokens: currentMaxTokens,
          userName: String(body.user_name || 'User'),
        })
        lastUsage = architect.usage
        if (architect.usage) setHeader(event, 'X-Yume-Context', JSON.stringify(architect.usage))

        const result = await completeTextResult({ ...settings, maxTokens: currentMaxTokens }, architect.messages)
        if (!result.text) {
          lastReason = result.error || (result.finishReason ? `finish_reason: ${result.finishReason}` : 'provider tidak mengirim konten')
          if (result.finishReason === 'length' && attempt === 0) {
            const boosted = contextSize > 0
              ? Math.min(6000, Math.max(currentMaxTokens * 2, Math.floor(contextSize * 0.5)))
              : Math.min(6000, Math.max(currentMaxTokens * 2, currentMaxTokens + 1200))
            if (boosted > currentMaxTokens) {
              currentMaxTokens = boosted
              continue
            }
          }
          break
        }
        lastText = result.text
        parsed = parseArchitectOutput(lastText, { stage, action, context, substage })

        const truncated = result.finishReason === 'length' && attempt === 0 && (!parsed || parsed.recovered)
        if (!truncated) break

        const boosted = contextSize > 0
          ? Math.min(6000, Math.max(currentMaxTokens * 2, Math.floor(contextSize * 0.5)))
          : Math.min(6000, Math.max(currentMaxTokens * 2, currentMaxTokens + 1200))
        if (boosted <= currentMaxTokens) break
        currentMaxTokens = boosted
      }

      if (!lastText) {
        const hint = lastReason.includes('length') ? ' (model kehabisan token sebelum menjawab; naikkan max output/context atau pakai model non-reasoning)' : ''
        throw httpError(`AI tidak mengembalikan jawaban: ${lastReason || 'provider tidak mengirim konten'}${hint}`, 502)
      }
      if (!parsed) {
        const snippet = lastText.replace(/\s+/g, ' ').slice(0, 260)
        throw httpError(`AI tidak mengembalikan JSON yang valid. Respons: ${snippet}`, 502)
      }
      return { ...parsed, contextCompacted: Boolean(lastUsage?.compacted) }
    } catch (error: any) {
      setResponseStatus(event, error.status || 502)
      return { error: error.message }
    }
  }

  if (path === '/api/provider/test') {
    try {
      const body = await readJson(event)
      const provider = String(body.provider || 'openai')
      const apiKey = await resolveApiKey(currentUser(event), provider, body.api_key || '', body.use_saved_key !== false)
      const text = await completeText({
        provider,
        customUrl: String(body.custom_url || ''),
        apiKey,
        model: String(body.model || 'gpt-4o-mini'),
        maxTokens: 8,
        temperature: 0,
      }, [{ role: 'user', content: 'Reply with OK.' }])
      if (!text) return { ok: false, error: 'tidak ada respons dari provider (cek URL, key, model)' }
      return { ok: true, text: text.slice(0, 60) }
    } catch (error: any) {
      setResponseStatus(event, error.status || 502)
      return { ok: false, error: error.message }
    }
  }

  if (path === '/api/world/update') {
    try {
      const body = await readJson(event)
      const user = currentUser(event)
      const sessionKey = String(body.chat_id || 'default')
      let worldDoc = null
      let npcDoc = null
      try {
        worldDoc = await getDoc(user, 'world_state', sessionKey)
        npcDoc = await getDoc(user, 'npcs', sessionKey)
      } catch { /* DB belum siap */ }
      if (!worldDoc) return { ok: false, error: 'world state belum ada' }

      const npcs = Array.isArray(npcDoc) ? npcDoc : []
      const provider = String(body.provider || 'openai')
      const settings = {
        provider,
        customUrl: String(body.custom_url || ''),
        apiKey: await resolveApiKey(user, provider, body.api_key || '', body.use_saved_key !== false),
        model: String(body.model || 'gpt-4o-mini'),
        maxTokens: Math.min(Number(body.max_tokens) || 300, 400),
        temperature: 0.2,
        frequencyPenalty: 0,
        presencePenalty: 0,
        penaltyMode: 'auto',
      }
      const { worldText, npcText } = describeWorld(worldDoc, npcs)
      const text = await completeText(settings, buildStateUpdateMessages({
        worldText,
        npcText,
        messages: Array.isArray(body.messages) ? body.messages : [],
      }))
      const updates = parseStateBlock(text)
      if (!updates) return { ok: false }

      const applied = applyStateUpdates(worldDoc, npcs, updates)
      try {
        if (isDbReady()) {
          await saveDoc(user, 'world_state', sessionKey, applied.world)
          await saveDoc(user, 'npcs', sessionKey, applied.npcs)
        }
      } catch { /* abaikan */ }
      return { ok: true, compact: worldSnapshot(applied.world, applied.npcs) }
    } catch (error: any) {
      setResponseStatus(event, error.status || 500)
      return { error: error.message }
    }
  }

  if (path === '/api/prompt/generate') {
    try {
      return await handleGenerate(event, currentUser(event))
    } catch (error: any) {
      setResponseStatus(event, error.status || 500)
      return { error: error.message }
    }
  }

  try {
    if (path === '/api/models/list') {
      const body = await readJson(event)
      const provider = String(body.provider || 'openai')
      if (!isOpenAICompatible(provider)) throw httpError('daftar model router hanya untuk provider OpenAI-compatible', 400)
      const apiKey = await resolveApiKey(currentUser(event), provider, body.api_key || '', body.use_saved_key !== false)
      const base = resolveBaseUrl(provider, body.custom_url || '')
      if (!base) throw httpError('Custom URL router wajib diisi', 400)
      const response = await fetch(`${base.replace(/\/+$/, '')}/models`, {
        headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
        signal: AbortSignal.timeout(20000),
      })
      if (!response.ok) {
        const detail = await response.text().catch(() => '')
        throw httpError(`router error ${response.status}: ${detail.slice(0, 200)}`, 502)
      }
      const data = await response.json()
      const raw = Array.isArray(data) ? data : data?.data || data?.models || []
      const models = raw
        .map((entry: any) => typeof entry === 'string'
          ? { id: entry, name: entry }
          : { id: String(entry.id || entry.name || entry.model || ''), name: String(entry.name || entry.id || ''), provider: String(entry.provider || entry.owned_by || '') })
        .filter((entry: any) => entry.id)
      return { models }
    }

    if (path === '/api/keys/save') {
      if (!requireDb(event)) return { error: 'database belum siap (periksa env PostgreSQL)' }
      const body = await readJson(event)
      return await saveApiKey(currentUser(event), body.provider, body.api_key ?? body.apiKey, body.label)
    }

    if (path === '/api/keys/list') {
      if (!requireDb(event)) return { error: 'database belum siap (periksa env PostgreSQL)' }
      await readJson(event)
      return await listApiKeys(currentUser(event))
    }

    if (path === '/api/keys/delete') {
      if (!requireDb(event)) return { error: 'database belum siap (periksa env PostgreSQL)' }
      const body = await readJson(event)
      return await deleteApiKey(currentUser(event), body.provider)
    }

    if (path === '/api/object/put') {
      if (!requireObjectStore(event)) return { error: 'object storage belum siap (periksa env AWS_* / MinIO)' }
      const body = await readJson(event)
      const { buf, contentType } = validateUpload(body)
      await putObject(body.key, buf, contentType)
      return { ok: true }
    }

    if (path === '/api/object/get') {
      if (!requireObjectStore(event)) return { error: 'object storage belum siap (periksa env AWS_* / MinIO)' }
      const body = await readJson(event)
      if (!validKey(body.key)) throw httpError('key tidak valid', 400)
      const obj = await getObject(body.key)
      return obj ? { data: obj.toString('base64') } : {}
    }

    if (path === '/api/object/delete') {
      if (!requireObjectStore(event)) return { error: 'object storage belum siap (periksa env AWS_* / MinIO)' }
      const body = await readJson(event)
      if (!validKey(body.key)) throw httpError('key tidak valid', 400)
      await deleteObject(body.key)
      return { ok: true }
    }

    if (path === '/api/doc/save') {
      if (!requireDb(event)) return { error: 'database belum siap (periksa env PostgreSQL)' }
      const body = await readJson(event)
      requireFields(body, ['type', 'id'])
      denyApiKeyDoc(body)
      const expected = body.expected_updated_at === undefined ? undefined : Number(body.expected_updated_at)
      const result = await saveDoc(currentUser(event), body.type, body.id, body.data, expected)
      return { ok: true, updatedAt: result?.updatedAt }
    }

    if (path === '/api/doc/load') {
      if (!requireDb(event)) return { error: 'database belum siap (periksa env PostgreSQL)' }
      const body = await readJson(event)
      requireFields(body, ['type', 'id'])
      denyApiKeyDoc(body)
      if (body.with_meta) {
        const row = await getDocWithMeta(currentUser(event), body.type, body.id)
        return row ? { data: row.data, updatedAt: row.updatedAt } : { data: {}, updatedAt: 0 }
      }
      return (await getDoc(currentUser(event), body.type, body.id)) ?? {}
    }

    if (path === '/api/doc/delete') {
      if (!requireDb(event)) return { error: 'database belum siap (periksa env PostgreSQL)' }
      const body = await readJson(event)
      requireFields(body, ['type', 'id'])
      denyApiKeyDoc(body)
      const user = currentUser(event)
      // Hapus berantai: plot/story -> chat + metadata + world state; chat ->
      // metadata + world state. Tanpa ini chat tetap muncul di daftar.
      for (const related of relatedDocTypes(body.type)) {
        await deleteDoc(user, related, body.id).catch(() => {})
      }
      await deleteDoc(user, body.type, body.id)
      return { ok: true }
    }

    if (path === '/api/doc/list') {
      if (!requireDb(event)) return { error: 'database belum siap (periksa env PostgreSQL)' }
      const body = await readJson(event)
      requireFields(body, ['type'])
      denyApiKeyDoc(body)
      return await listDocs(currentUser(event), body.type)
    }

    if (path === '/api/doc/list-chats') {
      if (!requireDb(event)) return { error: 'database belum siap (periksa env PostgreSQL)' }
      const body = await readJson(event)
      return await listChatsMeta(currentUser(event))
    }

    if (path === '/api/doc/cleanup-chats') {
      if (!requireDb(event)) return { error: 'database belum siap (periksa env PostgreSQL)' }
      return { deleted: await deleteChatsWithoutPlot(currentUser(event)) }
    }

    if (path === '/api/doc/like') {
      if (!requireDb(event)) return { error: 'database belum siap (periksa env PostgreSQL)' }
      const body = await readJson(event)
      requireFields(body, ['id'])
      denyApiKeyDoc(body)
      const user = currentUser(event)
      const plotId = String(body.id)
      const type = body.type === 'story' ? 'story' : 'plot'
      // Like disimpan di dokumen terpisah; dokumen plot tidak pernah ditulis,
      // sehingga suntingan plot yang belum disimpan tidak bisa tertimpa.
      const result = await toggleLike(user, plotId)
      const plotDoc = await getDoc(user, type, plotId).catch(() => null)
      return { liked: result.liked, likes: countLikes(plotDoc, result.liked) }
    }
  } catch (error: any) {
    setResponseStatus(event, error.status || 500)
    return { error: error.message }
  }

  setResponseStatus(event, 404)
  return { error: 'not found' }
})