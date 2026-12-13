import { setHeader, setResponseStatus } from 'h3'
import { ACTION_MAX_TOKENS, buildArchitectPrompt, parseArchitectOutput } from '~~/packages/st-core/src/index.js'
import { buildPlotFromBible } from '~~/packages/st-core/src/index.js'
import { STORY_STAGES } from '~~/packages/st-core/src/index.js'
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

export async function handleStoryAuto(event: any) {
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

    // Resep tipis di atas architect: wizard legacy (story-wizard.js + parsing
    // ad-hoc) DIPENSIUNKAN. ideas = suggest pada stage description;
    // draft = custom yang menghasilkan data draft plot. Kontrak respons
    // lama {ideas} / {draft} dipertahankan persis.
    const architectInput = stage === 'ideas'
      ? prompt
      : [prompt, idea?.title ? `Idea: ${idea.title}` : '', idea?.logline ? `Logline: ${idea.logline}` : '', direction].filter(Boolean).join('\n')
    const built = buildArchitectPrompt({
      action: stage === 'ideas' ? 'suggest' : 'custom',
      stage: 'description',
      context: stage === 'draft' ? { description: { concept: prompt }, ...idea } : {},
      input: architectInput,
      count: stage === 'ideas' ? 4 : 1,
      contextSize,
      maxTokens,
      userName: String(body.user_name || 'User'),
    })
    if (built.usage) setHeader(event, 'X-Yume-Context', JSON.stringify(built.usage))

    const result = await completeTextResult(settings, built.messages)
    if (!result.text) {
      const reason = result.error || (result.finishReason ? `finish_reason: ${result.finishReason}` : 'provider tidak mengirim konten')
      throw httpError(`AI tidak mengembalikan jawaban: ${reason}`, 502)
    }
    const text = result.text
    const parsed: any = parseArchitectOutput(text, {
      stage: 'description',
      action: stage === 'ideas' ? 'suggest' : 'custom',
      context: {},
    })

    if (stage === 'ideas') {
      const suggestions = Array.isArray(parsed?.suggestions) ? parsed.suggestions : []
      const ideas = suggestions.map((s: any) => {
        const p = s.payload && typeof s.payload === 'object' ? s.payload : {}
        return {
          title: clipText(s.title || p.title || p.concept || '', 80),
          logline: clipText(p.premise || p.logline || s.description || '', 240),
          tone: clipText(p.tone || p.genre || '', 60),
          setting: clipText(p.setting || '', 120),
          hook: clipText(p.hook || s.why || '', 240),
          characters: Array.isArray(p.characters) ? p.characters.map((c: any) => clipText(typeof c === 'string' ? c : c?.name, 60)).filter(Boolean) : [],
        }
      }).filter((entry: any) => entry.title || entry.logline).slice(0, 6)
      if (!ideas.length) {
        const snippet = text.replace(/\s+/g, ' ').slice(0, 240)
        throw httpError(`AI tidak mengembalikan ide yang valid. Respons: ${snippet}`, 502)
      }
      return { ideas }
    }

    // draft: bila architect mengembalikan bible/plot, petakan lewat kanonik;
    // bila hanya data draft, pakai apa adanya (tetap dipotong aman).
    const plotSource = parsed?.plot && typeof parsed.plot === 'object'
      ? parsed.plot
      : parsed?.bible
        ? buildPlotFromBible(parsed.bible, { draft: { title: idea.title, description: idea.logline || prompt } })
        : parsed?.data && typeof parsed.data === 'object'
          ? parsed.data
          : null
    if (!plotSource) {
      const snippet = text.replace(/\s+/g, ' ').slice(0, 240)
      throw httpError(`AI tidak mengembalikan draft yang valid. Respons: ${snippet}`, 502)
    }
    const characters = (Array.isArray(plotSource.characters) ? plotSource.characters : [])
      .map((c: any) => typeof c === 'string'
        ? { name: clipText(c, 60), role: '', personality: '', motivation: '' }
        : {
            name: clipText(c?.name, 60),
            role: clipText(c?.role, 80),
            personality: clipText(c?.personality || c?.description, 240),
            motivation: clipText(c?.motivation, 240),
          })
      .filter((c: any) => c.name)
    const category = ['Story Chat', 'Visual Novel', 'Featured'].includes(plotSource.category) ? plotSource.category : 'Featured'
    return {
      draft: {
        title: clipText(plotSource.title || idea.title || 'Untitled Story', 80),
        description: clipText(plotSource.description || idea.logline || prompt, 600),
        setting: clipText(plotSource.setting || idea.setting || '', 300),
        about: clipText(plotSource.about || plotSource.backstory, 2400),
        narrator: clipText(plotSource.narrator, 600),
        openingLine: clipText(plotSource.openingLine, 400),
        episode: clipText(plotSource.episode, 2400),
        tags: Array.isArray(plotSource.tags)
          ? plotSource.tags.map((t: any) => clipText(t, 30)).filter(Boolean).join(', ')
          : clipText(plotSource.tags, 200),
        category,
        characters,
      },
    }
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
    const stage = String(body.stage || 'description')
    const stageMeta = (STORY_STAGES as any[]).find((entry: any) => entry.id === stage)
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
