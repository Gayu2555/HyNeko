import { setResponseStatus } from 'h3'
import { getDoc } from '~~/packages/st-core/src/store.js'
import { isDbReady } from '~~/packages/st-core/src/db.js'
import { applyStateUpdates, directScene, dynamicSampling, mentionsName, parseStateBlock, stripStateBlock, trimNarration, worldSnapshot } from '~~/packages/st-core/src/index.js'
import { buildNarratorMessages, buildStateUpdateMessages, completeText, pickNarratorAngle, tooSimilar } from '../../utils/llm'
import { clipText, currentUser, loadChatDocuments, persistWorldState, readJson, resolveApiKey } from '../../utils/helpers'

export async function handleChatSummarize(event: any) {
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

    const provider = String(body.provider || 'openai')
    const settings = {
      provider,
      customUrl: String(body.custom_url || ''),
      apiKey: await resolveApiKey(user, provider, body.api_key || '', body.use_saved_key !== false),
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
    if (!text) {
      const { httpError } = await import('../../utils/security')
      throw httpError('AI tidak mengembalikan ringkasan', 502)
    }
    return { summary: text.slice(0, 8000), upto: messages.length }
  } catch (error: any) {
    setResponseStatus(event, error.status || 502)
    return { error: error.message }
  }
}

export async function handleWorldPulse(event: any) {
  let body: any = {}
  try {
    body = await readJson(event)
  } catch (error: any) {
    setResponseStatus(event, error.status || 500)
    return { error: error.message }
  }
  try {
    const user = currentUser(event)
    const sessionKey = String(body.chat_id || 'default')

    // Pulse tidak boleh membaca pulse: buang pesan bertanda kind === 'pulse'.
    const cleanHistory = (Array.isArray(body.history) ? body.history : [])
      .filter((message: any) => message?.kind !== 'pulse')
    const previousNarrations: string[] = (Array.isArray(body.previous_narrations) ? body.previous_narrations : [])
      .slice(-8)
      .map((entry: any) => String(entry || ''))
      .filter(Boolean)

    const { plotDoc, worldDoc, npcDoc } = await loadChatDocuments(user, sessionKey)

    // Pulse adalah tick LATAR: tidak menaikkan giliran pemain.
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
      advanceTurn: false,
    })

    // Compact awal hanya untuk gate grounded-scene & sampling pulse.
    // Snapshot yang DIKEMBALIKAN ke klien dihitung ulang sesudah apply
    // (di akhir handler) agar tidak basi satu langkah.
    const initialCompact = worldSnapshot(directed.world, directed.npcs)
    const compact = initialCompact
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
    // Dunia hanya berjalan bila ada konflik berjalan, quest, atau NPC yang
    // benar-benar hadir/disebut. plotDoc saja tidak cukup: tanpa itu pulse
    // menembak upstream tiap interval untuk sesi berplot tanpa konflik.
    const hasGroundedScene = Boolean(conflict || compact.quest || presentMentioned || (compact.present || []).length)

    const persistWorld = () => persistWorldState(user, sessionKey, directed.world, directed.npcs)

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
    // Snapshot final SESUDAH apply state pulse (bukan yang pra-update).
    const finalCompact = worldSnapshot(directed.world, directed.npcs)
    ;(finalCompact as any).sampling = pulseSampling
    return { narration, compact: finalCompact, source, angle: lastAngle }
  } catch (error: any) {
    setResponseStatus(event, error.status || 500)
    return { error: error.message }
  }
}

export async function handleWorldUpdate(event: any) {
  try {
    const body = await readJson(event)
    const user = currentUser(event)
    const sessionKey = String(body.chat_id || 'default')
    let worldDoc: any = null
    let npcDoc: any = null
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
    // Satu format worldText kanonik (builder directScene, tanpa menaikkan
    // giliran pemain — update berita tidak memajukan turn).
    const directed = directScene({
      chatId: sessionKey,
      plot: {},
      worldState: worldDoc,
      npcs,
      history: Array.isArray(body.messages) ? body.messages : [],
      intensity: 0,
      advanceTurn: false,
    })
    const text = await completeText(settings, buildStateUpdateMessages({
      worldText: directed.worldText,
      npcText: directed.npcText,
      messages: Array.isArray(body.messages) ? body.messages : [],
    }))
    const updates = parseStateBlock(text)
    if (!updates) return { ok: false }

    const applied = applyStateUpdates(worldDoc, npcs, updates)
    try {
      if (isDbReady()) {
        const { saveDoc } = await import('~~/packages/st-core/src/store.js')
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
