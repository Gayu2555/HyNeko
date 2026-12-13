import { setHeader, setResponseStatus, sendStream } from 'h3'
import { Readable, Transform } from 'node:stream'
import { isDbReady } from '~~/packages/st-core/src/db.js'
import { buildChatPrompt } from '~~/packages/st-core/src/index.js'
import { buildStyleRules } from '~~/packages/st-core/src/index.js'
import { buildWritingStyleRules } from '~~/packages/st-core/src/index.js'
import { convertPrompt } from '~~/packages/st-core/src/index.js'
import { createSessionStates } from '~~/packages/st-core/src/index.js'
import { INSTRUCT_PRESETS } from '~~/packages/st-core/src/index.js'
import { DEFAULT_REASONING_TEMPLATES } from '~~/packages/st-core/src/index.js'
import { buildUpstreamRequest, createStreamNormalizer, isOpenAICompatible } from '~~/packages/st-core/src/index.js'
import { fetchWithSamplingRetry } from '../../utils/llm'
import { directScene, dynamicSampling } from '~~/packages/st-core/src/index.js'
import { buildRepetitionHint, dedupeHistory, pickOpeningDirective } from '~~/packages/st-core/src/index.js'
import { getApiKey } from '~~/packages/st-core/src/api-keys.js'
import { saveDoc } from '~~/packages/st-core/src/store.js'
import { safeUrl, upstreamErrorMessage } from '../../utils/security'
import { currentUser, loadChatDocuments, readJson } from '../../utils/helpers'

// Registry state world-info per sesi: bounded LRU + TTL (lihat world-info.js).
const sessionStates = createSessionStates()

export async function handleGenerate(event: any, user = 'default') {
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
    ? (DEFAULT_REASONING_TEMPLATES.find((t: any) => t.name === reasoning_name) || null)
    : (prompt.reasoning || null)

  const sessionKey = session_id || 'default'
  const docs = await loadChatDocuments(user, sessionKey)
  const scene = directScene({
    chatId: sessionKey,
    plot: docs.plotDoc || {},
    worldState: docs.worldDoc || {},
    npcs: Array.isArray(docs.npcDoc) ? docs.npcDoc : [],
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
  const castNames = (Array.isArray((docs.plotDoc as any)?.castNetwork?.characters)
    ? (docs.plotDoc as any).castNetwork.characters
    : Array.isArray((docs.plotDoc as any)?.storyBible?.characters)
      ? (docs.plotDoc as any).storyBible.characters
      : [])
    .map((character: any) => String(character?.name || '').trim())
    .filter(Boolean)
  const presentNames = ((scene as any).compact?.present || [] as any[])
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
        tension: Number((scene.world as any).tension) || 0,
        phase: 'static',
      }
    : dynamicSampling(scene.world, {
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
  ;(scene.compact as any).sampling = sampling
  setHeader(event, 'X-Yume-Sampling', JSON.stringify(sampling))

  // State dunia baru disimpan setelah request upstream berhasil (lihat di bawah),
  // supaya kegagalan provider tidak memajukan waktu/quest/faksi.

  const built = buildChatPrompt({
    ...prompt,
    chatHistory,
    repetitionHint: repetition.text,
    openingDirective,
    speakerNames,
    styleRules: buildStyleRules((docs.plotDoc as any)?.styleFlags),
    writingStyleRules: buildWritingStyleRules((docs.plotDoc as any)?.style),
    glossary: String(glossary || prompt.glossary || '').slice(0, 4000),
    historySummary: String(history_summary || prompt.historySummary || '').slice(0, 4000),
    instruct: resolvedInstruct,
    reasoning: resolvedReasoning,
    contextSize: context_size,
    maxTokens: max_tokens,
    worldStateText: scene.worldText,
    sceneText: scene.sceneText,
    npcDossiers: scene.npcText,
    worldInfoState: sessionStates.get(session_id),
    // currentTurn dari panjang history agar timed[] benar-benar hidup;
    // probabilitySeed per sesi agar probabilitas deterministik (bukan Math.random).
    worldInfoDynamic: {
      currentTurn: rawHistory.length,
      probabilitySeed: String(session_id || 'default'),
    },
    // Faktor koreksi tokenizer per provider di fitHistory.
    provider,
    // Konteks makro server: {{user}} dari nama pemain/akun, {{persona}} dari
    // persona prompt, {{charDescription}} dari kartu. Sebelumnya tidak pernah
    // diteruskan sehingga {{user}} selalu jatuh ke default "User".
    macros: {
      char: String(prompt.character?.name || ''),
      user: String(prompt.userName || (event.context as any)?.yumeAccount?.username || 'User'),
      persona: String(prompt.personaDescription || ''),
      charDescription: String(prompt.character?.description || ''),
      vars: {},
      ...(prompt.macros && typeof prompt.macros === 'object' ? prompt.macros : {}),
    },
  })

  if (built.context) {
    setHeader(event, 'X-Yume-Context', JSON.stringify(built.context))
  }
  setHeader(event, 'X-Yume-World', encodeURIComponent(JSON.stringify(scene.compact)))

  let resolvedApiKey = api_key
  if (!resolvedApiKey && use_saved_key !== false) {
    try { resolvedApiKey = await getApiKey(user, provider) } catch { /* DB/key belum siap */ }
  }

  // convertPrompt menormalisasi alias/casing sendiri; tanpa peta ad-hoc.
  const converted = !isOpenAICompatible(provider)
    ? convertPrompt(provider, built.messages, { useSystemPrompt: true, tools })
    : { messages: built.messages, ...(tools ? { tools } : {}) }

  // Stop preset instruct (mis. <|eot_id|> llama3, <|im_end|> chatml):
  // digabung dengan stop dari pengguna, dedup, maks 4 (batas provider umum).
  const presetStop = String((built as any).stopSequence || '').trim()
  const mergedStop = [...new Set([
    ...(Array.isArray(stop) ? stop : [stop].filter(Boolean)),
    ...(presetStop ? [presetStop] : []),
  ])].slice(0, 4)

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
    stop: mergedStop,
    penaltyMode: penalty_mode,
    converted,
  }
  let spec = buildUpstreamRequest(requestInput)

  // Helper bersama: pin DNS + satu retry tanpa sampling bila ditolak.
  let fetched: Awaited<ReturnType<typeof fetchWithSamplingRetry>>
  try {
    fetched = await fetchWithSamplingRetry(requestInput, spec, 180000, '[generate]')
  } catch (error: any) {
    console.error(`[generate] upstream tidak terjangkau: ${error?.message || error}`)
    setResponseStatus(event, 502)
    return { error: 'upstream tidak terjangkau' }
  }
  const upstreamRes = fetched.response
  spec = fetched.spec
  const upstreamDetail = fetched.detail

  if (!upstreamRes.ok || !upstreamRes.body) {
    const detail = upstreamDetail
    console.error(`[generate] upstream ${upstreamRes.status}: ${detail.slice(0, 800)}`)
    setResponseStatus(event, upstreamRes.status || 502)
    return { error: upstreamErrorMessage(upstreamRes.status || 502) }
  }

  // Upstream menerima request: baru sekarang world tick boleh disimpan.
  try {
    if (isDbReady()) {
      await saveDoc(user, 'world_state', sessionKey, scene.world)
      await saveDoc(user, 'npcs', sessionKey, scene.npcs)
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

export async function handlePromptGenerate(event: any) {
  try {
    return await handleGenerate(event, currentUser(event))
  } catch (error: any) {
    setResponseStatus(event, error.status || 500)
    return { error: error.message }
  }
}
