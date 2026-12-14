import { setHeader, setResponseStatus } from 'h3'
import { ACTION_MAX_TOKENS, buildArchitectPrompt, parseArchitectOutput } from '~~/packages/st-core/src/index.js'
import { STORY_STAGES, canonicalStageId } from '~~/packages/st-core/src/index.js'
import { parseStateBlock } from '~~/packages/st-core/src/index.js'
import { buildOpeningMessages, completeTextResult } from '../../utils/llm'
import { httpError } from '../../utils/security'
import { clipText, currentUser, readJson, resolveStoryProvider } from '../../utils/helpers'

export async function handleStoryOpening(event: any) {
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
      const paragraphs = text.split(/\n{2,}/).map((part: string) => part.trim()).filter(Boolean)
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


export async function handleStoryArchitect(event: any) {
  try {
    const body = await readJson(event)
    const user = currentUser(event)
    const action = String(body.action || 'suggest')
    if (!['suggest', 'custom', 'review', 'bible', 'rewrite'].includes(action)) throw httpError('action tidak dikenal', 400)
    const stage = canonicalStageId(String(body.stage || 'premise'))
    const stageMeta = (STORY_STAGES as any[]).find((entry: any) => entry.id === stage)
    if ((action === 'suggest' || action === 'custom') && (!stageMeta || !stageMeta.suggests)) {
      throw httpError('stage tidak dikenal', 400)
    }
    const substage = stage === 'castplot' ? String(body.substage || 'ensemble') : ''
    if (stage === 'castplot' && !['ensemble', 'character', 'relationship', 'faction', 'scene'].includes(substage)) {
      throw httpError('substage tidak dikenal', 400)
    }
    const input = clipText(body.input, action === 'rewrite' ? 12000 : 4000)
    if (action === 'custom' && !input) throw httpError('arahan custom wajib diisi', 400)
    const count = Math.min(Math.max(Number(body.count) || 3, 2), 4)
    const context = body.context && typeof body.context === 'object' ? body.context : {}
    const rawContextSize = Math.max(0, Number(body.context_size) || 0)
    const contextSize = rawContextSize >= 512 ? rawContextSize : 0
    const defaultMax = action === 'suggest' && stage === 'castplot' && substage === 'ensemble'
      ? 3200
      : ACTION_MAX_TOKENS[action as keyof typeof ACTION_MAX_TOKENS] || 1500
    const requestedMaxTokens = Math.min(Math.max(Number(body.max_tokens) || defaultMax, 256), 6000)
    // B6: context_size kecil tidak boleh menjatuhkan budget output di bawah
    // minimum schema action. Tanpa lantai ini suggest selalu `length`.
    const ACTION_FLOOR: Record<string, number> = { suggest: 1200, custom: 1200, review: 1500, bible: 3000, rewrite: 1500 }
    const floorTokens = ACTION_FLOOR[action] || 1200
    const maxTokens = contextSize > 0
      ? Math.max(floorTokens, Math.min(requestedMaxTokens, contextSize < 1024 ? Math.floor(contextSize * 0.35) : Math.floor(contextSize / 2)))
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
        // Model reasoning yang menghabiskan budget untuk berpikir: text
        // kosong tapi reasoning terisi. Pesan spesifik agar tidak terasa
        // seperti "provider mati" (B3).
        const reasoningOnly = Boolean(String((result as any).reasoningText || '').trim())
        lastReason = reasoningOnly
          ? 'model menghabiskan token untuk reasoning tanpa menghasilkan jawaban (naikkan max output/context atau pakai model non-reasoning)'
          : (result.error || (result.finishReason ? `finish_reason: ${result.finishReason}` : 'provider tidak mengirim konten'))
        if ((result.finishReason === 'length' || reasoningOnly) && attempt === 0) {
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

      // B2: hasil recovery dari parser adalah data usable â€” jangan dibuang
      // demi retry. Retry hanya bila parse benar-benar gagal (null).
      // Stream terputus parsial (truncated) sama: bila recovered, pakai.
      const truncated = result.finishReason === 'length' && attempt === 0 && !parsed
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
