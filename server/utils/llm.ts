import { buildUpstreamRequest, createStreamNormalizer, isSamplingFieldError, isOpenAICompatible } from '~~/packages/st-core/src/index.js'
import { convertPrompt } from '~~/packages/st-core/src/index.js'
import { safeUrl, upstreamErrorMessage } from './security'
import { pinnedFetch } from './pinned-fetch'

export interface LlmSettings {
  provider: string
  customUrl: string
  apiKey: string
  model: string
  maxTokens?: number
  temperature?: number
  timeoutMs?: number
  topP?: number
  frequencyPenalty?: number
  presencePenalty?: number
  repeatPenalty?: number
  stop?: string[]
  penaltyMode?: string
}

export interface LlmResult {
  text: string
  error?: string
  status?: number
  finishReason?: string
}

function contentToText(content: any): string {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content.map((part: any) => {
      if (typeof part === 'string') return part
      return part?.text || part?.content || part?.delta?.text || ''
    }).join('')
  }
  if (content && typeof content === 'object' && typeof content.text === 'string') return content.text
  return ''
}

export interface SamplingRetryResult {
  response: Response
  spec: any
  /** Badan error upstream terakhir (untuk log; JANGAN dikembalikan ke klien). */
  detail: string
  retried: boolean
}

/**
 * Fetch upstream dengan satu kali retry tanpa sampling bila provider
 * menolak field sampling (400/422 + isSamplingFieldError).
 * SATU-SATUNYA implementasi retry sampling — dipakai jalur generate
 * (handlers/prompt.ts) dan jalur sekali-jalan (completeTextResult).
 *
 * @param requestInput input mentah buildUpstreamRequest (bisa di-rebuild dengan sampling:false)
 * @param initialSpec spec dari buildUpstreamRequest(requestInput)
 * @param timeoutMs timeout per percobaan
 * @param tag label log, mis. '[generate]' / '[llm]'
 * @throws bila fetch pertama gagal jaringan (pemanggil membungkus pesan errornya sendiri)
 */
export async function fetchWithSamplingRetry(
  requestInput: any,
  initialSpec: any,
  timeoutMs: number,
  tag = '[llm]',
): Promise<SamplingRetryResult> {
  let spec = initialSpec
  const doFetch = (s: any) => pinnedFetch(s.url, {
    method: 'POST',
    headers: s.headers,
    body: JSON.stringify(s.body),
    signal: AbortSignal.timeout(timeoutMs),
  })

  const response = await doFetch(spec)
  if (response.ok) return { response, spec, detail: '', retried: false }

  const detail = await response.text().catch(() => '')
  if (!((response.status === 400 || response.status === 422) && isSamplingFieldError(detail))) {
    // Bukan kesalahan sampling: kembalikan respons asli + detail untuk log.
    // Body sudah terbaca di sini; pemanggil membaca detail dari hasil ini.
    return { response, spec, detail, retried: false }
  }

  spec = buildUpstreamRequest({ ...requestInput, sampling: false })
  try {
    const retryRes = await doFetch(spec)
    const retryDetail = retryRes.ok ? '' : await retryRes.text().catch(() => '')
    return { response: retryRes, spec, detail: retryDetail, retried: true }
  } catch (error: any) {
    console.error(`${tag} upstream tidak terjangkau (retry): ${error?.message || error}`)
    throw error
  }
}

async function collectStream(body: ReadableStream<Uint8Array>, kind: string) {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  const normalizer = createStreamNormalizer(kind)
  let text = ''
  let buffer = ''
  let finishReason = ''
  let upstreamError = ''

  const handleLine = (line: string) => {
    const trimmed = line.trim()
    if (!trimmed.startsWith('data:')) return
    const payload = trimmed.slice(5).trim()
    if (!payload || payload === '[DONE]') return
    try {
      const json = JSON.parse(payload)
      if (json?.error) {
        upstreamError = String(json.error.message || json.error || 'upstream error')
        return
      }
      const choice = json?.choices?.[0]
      const content = choice?.delta?.content ?? choice?.delta?.text ?? choice?.message?.content
      const piece = contentToText(content)
      if (piece) text += piece
      if (choice?.finish_reason) finishReason = String(choice.finish_reason)
    } catch {
      /* ignore non-JSON lines */
    }
  }

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += normalizer.push(decoder.decode(value, { stream: true }))
    const lines = buffer.split('\n')
    buffer = lines.pop() || ''
    for (const line of lines) handleLine(line)
  }
  const tail = normalizer.flush()
  if (tail) buffer += tail
  if (buffer.trim()) handleLine(buffer)
  const normalizedFinish = (normalizer as any).finishReason
  if (!finishReason && normalizedFinish) finishReason = normalizedFinish
  return { text: text.trim(), finishReason, error: upstreamError || undefined }
}

export async function completeTextResult(settings: LlmSettings, messages: { role: string; content: string }[]): Promise<LlmResult> {
  const convertProvider = settings.provider === 'anthropic-compatible' ? 'claude' : settings.provider
  const converted = !isOpenAICompatible(settings.provider)
    ? convertPrompt(convertProvider, messages as any, { useSystemPrompt: true })
    : { messages }

  const requestInput = {
    provider: settings.provider,
    baseUrl: safeUrl(settings.customUrl),
    apiKey: settings.apiKey,
    model: settings.model,
    maxTokens: settings.maxTokens ?? 400,
    temperature: settings.temperature ?? 0.8,
    topP: settings.topP,
    frequencyPenalty: settings.frequencyPenalty,
    presencePenalty: settings.presencePenalty,
    repeatPenalty: settings.repeatPenalty,
    stop: settings.stop,
    penaltyMode: settings.penaltyMode,
    converted,
  }

  let spec: any
  try {
    spec = buildUpstreamRequest(requestInput)
  } catch (error: any) {
    return { text: '', error: `provider/URL tidak valid: ${error?.message || error}` }
  }

  let fetched: SamplingRetryResult
  try {
    fetched = await fetchWithSamplingRetry(requestInput, spec, settings.timeoutMs ?? 45000, '[llm]')
  } catch (error: any) {
    console.error(`[llm] upstream tidak terjangkau: ${error?.message || error}`)
    return { text: '', error: 'upstream tidak terjangkau' }
  }
  const response = fetched.response
  spec = fetched.spec
  const upstreamDetail = fetched.detail

  if (!response.ok) {
    // Detail upstream hanya untuk log server; klien menerima pesan generik.
    console.error(`[llm] upstream ${response.status}: ${(upstreamDetail || '').slice(0, 800)}`)
    return { text: '', status: response.status, error: upstreamErrorMessage(response.status) }
  }
  if (!response.body) return { text: '', status: response.status, error: 'upstream tidak mengirim body' }

  const result = await collectStream(response.body, spec.kind)
  return { ...result, status: response.status }
}

export async function completeText(settings: LlmSettings, messages: { role: string; content: string }[]) {
  return (await completeTextResult(settings, messages)).text
}

// ---------------------------------------------------------------------------
// Narator pulse: tiap beat memakai sudut pandang berbeda supaya tidak
// menggambar ulang momen yang sama.
// ---------------------------------------------------------------------------

const NARRATOR_ANGLES = [
  'a sound from elsewhere in the house or outside',
  'light, weather, or time of day touching the room',
  'a smell, temperature, or texture in the air',
  'the silence or tension in the room, expressed through a small detail of the environment',
  'a small action by an NPC, not the player',
  'an object in the room that carries emotional weight',
  'a memory or unspoken worry drifting through an NPC',
]

export function pickNarratorAngle(exclude = '') {
  const pool = NARRATOR_ANGLES.filter((angle) => angle !== exclude)
  return pool[Math.floor(Math.random() * pool.length)]
}

export function buildOpeningMessages(input: {
  title?: string
  description?: string
  setting?: string
  narrator?: string
  about?: string
  characters?: { name?: string; role?: string; description?: string }[]
  characterName?: string
  glossary?: string
}) {
  const system = [
    'You write the opening scene of a roleplay.',
    'Return ONLY valid JSON with this shape: {"narration":"...","dialogue":"..."}',
    'narration: 2-4 present-tense sentences describing the immediate moment, grounded in the supplied setting and cast. No summary, no backstory lecture, no time skip.',
    'dialogue: 1-3 short lines spoken by the viewpoint character, wrapped in quotation marks. Do not write the player\'s dialogue, thoughts, or actions.',
    'Do not invent named characters, factions, quests, or locations beyond the supplied context.',
    'Keep the same language as the title/description. Show the moment instead of explaining it.',
  ].join(' ')
  const characters = (input.characters || [])
    .filter((character) => character?.name)
    .slice(0, 8)
    .map((character) => `- ${character.name}${character.role ? ` (${character.role})` : ''}: ${character.description || ''}`)
    .join('\n')
  const user = [
    input.title ? `TITLE\n${input.title}` : '',
    input.description ? `DESCRIPTION\n${input.description}` : '',
    input.setting ? `SETTING\n${input.setting}` : '',
    input.narrator ? `NARRATOR STYLE\n${input.narrator}` : '',
    input.about ? `CONTEXT\n${input.about}` : '',
    characters ? `CHARACTERS\n${characters}` : '',
    input.characterName ? `VIEWPOINT CHARACTER\n${input.characterName}` : '',
    input.glossary ? `GLOSSARY\n${input.glossary}` : '',
  ].filter(Boolean).join('\n\n')
  return [
    { role: 'system', content: system },
    { role: 'user', content: user || 'Write the opening scene from the available context.' },
  ]
}

export function buildNarratorMessages(input: {
  worldText: string
  sceneText: string
  npcText: string
  timeline: string[]
  recentMessages: { role: string; content: string }[]
  angle?: string
}) {
  const angle = input.angle || pickNarratorAngle()
  const system = [
    'You are an atmosphere narrator for an ongoing roleplay. You add one short beat of mood or emotion between turns.',
    'Write in the same language as the most recent turns. If they are Indonesian, write in Indonesian.',
    `Focus of this beat: ${angle}.`,
    'The beat must add something NEW that has not been described yet. Never re-describe actions, positions, clothing, or objects already mentioned in the recent turns.',
    'Narrate only the environment and NPCs. Never write the player\'s actions, speech, thoughts, or movements.',
    'Write 1-2 plain, grammatical sentences (under 50 words). No cryptic fragments, no word chains, no questions to the player.',
    'Do not advance time, move factions, start quests, or introduce new named characters, factions, conflicts, or locations.',
    'If the world state has no active conflict, keep the beat calm.',
    'The hidden state block is optional. Only if a real, concrete change happened, append exactly one block using existing entities:',
    '<state>{"relationships":[{"npc":"Existing NPC","target":"player","value":"wary"}],"timeline":["event that actually happened"],"consequences":["consequence"]}</state>',
    'Never mention the state block in the narration. If nothing changed, omit it.',
  ].join(' ')

  // SCENE sengaja hanya dikirim bila diisi: snapshot statis adalah yang digambar ulang.
  const user = [
    'WORLD STATE',
    input.worldText,
    input.sceneText ? 'SCENE' : '',
    input.sceneText,
    'NPCs',
    input.npcText,
    input.timeline.length ? `Recent timeline: ${input.timeline.join(' | ')}` : '',
    input.recentMessages.length ? `Recent turns:\n${input.recentMessages.map((m) => `${m.role}: ${m.content}`).join('\n')}` : '',
  ].filter(Boolean).join('\n\n')

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ]
}

function trigrams(text: string, n = 3) {
  const words = String(text).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean)
  const out = new Set<string>()
  for (let i = 0; i <= words.length - n; i++) out.add(words.slice(i, i + n).join(' '))
  return out
}

/** true bila teks berbagi >= threshold n-gram dengan salah satu teks sebelumnya. */
export function tooSimilar(text: string, previous: string[], threshold = 0.25) {
  const a = trigrams(text)
  if (!a.size) return false
  return previous.some((p) => {
    const b = trigrams(p)
    let hit = 0
    for (const gram of a) if (b.has(gram)) hit++
    return hit / a.size >= threshold
  })
}

export function buildStateUpdateMessages(input: {
  worldText: string
  npcText: string
  messages: { role: string; content: string }[]
}) {
  const system = [
    'You are a strict world-state tracker.',
    'Return ONLY valid JSON with this shape (omit unchanged fields):',
    '{"tension":3,"location":"...","time":"...","relationships":[{"npc":"Name","target":"player","value":"wary"}],"factions":[{"name":"Faction","attitude":"hostile","power":2}],"quests":[{"id":"main","stage":1,"progress":0,"status":"active"}],"npcs":[{"name":"Name","status":"present","location":"...","memory":"..."}],"timeline":["event"],"consequences":["consequence"],"flags":["flag"]}',
    'Use only existing NPCs, factions, and quests. Do not invent named NPCs. If nothing changed, return {}.',
  ].join(' ')

  const user = [
    'WORLD STATE',
    input.worldText,
    'NPCs',
    input.npcText,
    'RECENT TURNS',
    input.messages.map((m) => `${m.role}: ${m.content}`).join('\n'),
  ].join('\n\n')

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ]
}