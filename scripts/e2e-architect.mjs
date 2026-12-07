// E2E Auto Create Plot: memanggil endpoint Nitro asli dengan mock provider OpenAI-compatible.
// Jalankan dev/prod server dulu (default http://127.0.0.1:3000), lalu:
//   npm run test:e2e
// Tidak membutuhkan database karena API key dikirim langsung di body.
import http from 'node:http'
import assert from 'node:assert/strict'

const BASE = (process.env.YUME_E2E_BASE || 'http://127.0.0.1:3000').replace(/\/+$/, '')

function readBody(req) {
  return new Promise((resolve) => {
    let raw = ''
    req.on('data', (chunk) => { raw += chunk })
    req.on('end', () => {
      try { resolve(JSON.parse(raw || '{}')) } catch { resolve({}) }
    })
  })
}

function systemText(body) {
  return (body.messages || []).filter((m) => m.role === 'system').map((m) => m.content).join('\n')
}

function makePayload(body) {
  const system = systemText(body)
  if (/opening scene of a roleplay/i.test(system)) {
    return JSON.stringify({
      narration: 'Rain taps the inn window. Arun sets a wet logbook on the table and waits.',
      dialogue: '"You are late," Arun says. "Kelas kosong lagi?"',
    })
  }
  if (/running summary/i.test(system)) {
    return '- Jane arrived at the inn.\n- Arun holds the wet logbook.\n- The ship is still missing.'
  }
  if (/roleplay character/i.test(system)) {
    const raw = JSON.stringify(body)
    const contextMarker = raw.includes('Arun: tetap Arun') && raw.includes('Jane arrived at the inn')
      ? ' CONTEXT_OK'
      : ''
    const openingMarker = raw.includes('OPENING BEAT (required)') ? ' OPENING_OK' : ''
    const repetitionMarker = raw.includes('OPENING VARIATION') ? ' REPEAT_OK' : ''
    return `Arun looks up from the logbook and waits.${contextMarker}${openingMarker}${repetitionMarker}`
  }
  if (/consistency reviewer/i.test(system)) {
    return JSON.stringify({
      summary: 'Satu kontradiksi kecil.',
      issues: [{ severity: 'medium', stage: 'plot', problem: 'Motivasi belum jelas.', recommendation: 'Tentukan taruhan utama.' }],
    })
  }
  if (/Compile a complete Story Bible/i.test(system)) {
    return JSON.stringify({
      bible: {
        storyOverview: 'A missing ship forces a harbor to choose sides.',
        corePremise: 'A debt becomes public.',
        worldLore: 'The harbor runs on fishing and smuggling.',
        historicalBackground: 'A storm closed the old route.',
        characters: [{ id: 'arun', name: 'Arun', role: 'lead', status: 'active', description: 'A tired watch captain.' }],
        relationships: [],
        factions: [{ id: 'watch', name: 'Harbor Watch', objectives: 'Keep order', leadership: 'arun', members: ['arun'] }],
        scenes: [{ title: 'The inn', location: 'Rusty Anchor inn', presentIds: ['arun'], absentIds: [], events: 'Arun waits.' }],
        ensembleArcs: [],
        narrativeStructure: 'Three acts.',
        mainPlot: 'Find the ship.',
        secondaryPlots: [],
        openingScenario: 'Arun waits at the inn.',
        roleplayInstructions: 'Keep factions moving and NPCs limited by their knowledge.',
      },
      plot: {
        title: 'The Missing Ship',
        description: 'A ship vanishes and the harbor turns on itself.',
        setting: 'Rusty Anchor inn',
        narrator: 'Direct, observant narration.',
        openingLine: 'Arun sets a wet logbook on the table.',
        episode: 'Rain hits the windows. Arun waits.',
        about: 'The harbor depends on the missing ship.',
        tags: ['mystery'],
        category: 'Story Chat',
        characters: [{ name: 'Arun', role: 'lead', status: 'active', description: 'A tired watch captain.' }],
      },
    })
  }
  if (/Rewrite the supplied story fields/i.test(system)) {
    return JSON.stringify({
      description: 'A ship vanishes and the harbor turns on itself.',
      about: 'The harbor depends on the missing ship. Smugglers and the Watch both want the cargo.',
      episode: 'Rain hits the windows. Arun waits at a table with a wet logbook.',
      narrator: 'Direct, observant narration. No metaphors.',
      notes: 'Removed poetic imagery.',
    })
  }
  if (/The user supplied their own direction/i.test(system)) {
    return JSON.stringify({
      data: { premise: 'A debt becomes public.', mainConflict: 'The Watch versus the smugglers.', theme: 'loyalty', narrativeDirection: 'pressure rises', stakes: 'the harbor loses its route', dramaticQuestion: 'Who will take the blame?' },
      notes: 'Followed the custom direction.',
    })
  }
  return JSON.stringify({
    suggestions: [{
      title: 'Foggy Harbor',
      description: 'A missing ship and a divided port.',
      why: 'Fits the premise.',
      implications: 'Adds isolation.',
      payload: {
        genre: 'Mystery',
        subgenre: 'Harbor noir',
        setting: 'A foggy harbor town',
        timePeriod: 'Early industrial',
        atmosphere: 'Tense and damp',
        narrativeStyle: 'Direct, observant narration.',
        concept: 'A ship vanishes and the harbor turns on itself.',
        direction: 'Pressure rises over three days.',
      },
    }],
  })
}

function startMockProvider() {
  const server = http.createServer(async (req, res) => {
    const body = await readBody(req)
    const text = makePayload(body)
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    })
    const chunk = JSON.stringify({ choices: [{ delta: { content: text }, finish_reason: null }] })
    res.write(`data: ${chunk}\n\n`)
    res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] })}\n\n`)
    res.write('data: [DONE]\n\n')
    res.end()
  })
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      resolve({ server, url: `http://127.0.0.1:${address.port}/v1` })
    })
  })
}

async function callArchitect(payload) {
  const response = await fetch(`${BASE}/api/story/architect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      provider: 'openai-compatible',
      custom_url: payload.customUrl,
      api_key: 'test-key',
      use_saved_key: false,
      model: 'mock-model',
      context_size: 8192,
      ...payload.body,
    }),
  })
  const text = await response.text()
  let json
  try { json = JSON.parse(text) } catch { json = { error: text.slice(0, 200) } }
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${json.error || text.slice(0, 200)}`)
  return json
}

async function callOpening(customUrl) {
  const response = await fetch(`${BASE}/api/story/opening`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      provider: 'openai-compatible',
      custom_url: customUrl,
      api_key: 'test-key',
      use_saved_key: false,
      model: 'mock-model',
      title: 'The Missing Ship',
      description: 'A ship vanishes and the harbor turns on itself.',
      setting: 'Rusty Anchor inn, rainy evening',
      narrator: 'First person, limited to Dian.',
      about: 'The harbor depends on the missing ship.',
      characters: [{ name: 'Dian', role: 'lead', description: 'A student coming home.' }],
      characterName: 'Dian',
    }),
  })
  const text = await response.text()
  const json = JSON.parse(text)
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${json.error || text.slice(0, 200)}`)
  assert.match(json.narration, /Rain taps the inn window/)
  assert.match(json.dialogue, /You are late/)
}

async function callGenerateRepetition(customUrl) {
  const repeated = 'Dian menurunkan tas dari bahu dan meletakkannya di lantai lorong, agak jauh dari kaki. Ia tidak langsung menjawab.'
  const response = await fetch(`${BASE}/api/prompt/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      provider: 'openai-compatible',
      custom_url: customUrl,
      api_key: 'test-key',
      use_saved_key: false,
      model: 'mock-model',
      session_id: 'e2e-repeat',
      context_size: 2048,
      max_tokens: 128,
      prompt: {
        systemPrompt: 'You are a roleplay character. Stay in character.',
        character: { name: 'Dian', description: 'A student coming home.' },
        userName: 'Dewi',
        personaDescription: 'Name: Dewi. Dian\'s mother.',
        chatHistory: [
          { role: 'assistant', content: repeated },
          { role: 'assistant', content: repeated.replace('agak jauh', 'sedikit lebih keras') },
          { role: 'assistant', content: repeated.replace('tidak langsung menjawab', 'hanya diam') },
          { role: 'user', content: 'Kamu kenapa?' },
        ],
        macros: { char: 'Dian', user: 'Dewi' },
      },
    }),
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`)
  const sse = await response.text()
  assert.match(sse, /REPEAT_OK/)
  const sampling = JSON.parse(response.headers.get('x-yume-sampling'))
  assert.equal(sampling.repetitionGuard, true)
  assert.ok(sampling.temperature >= 0.9, `temperature=${sampling.temperature} guard=${sampling.repetitionGuard}`)
}

async function callSummarize(customUrl) {
  const response = await fetch(`${BASE}/api/chat/summarize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      provider: 'openai-compatible',
      custom_url: customUrl,
      api_key: 'test-key',
      use_saved_key: false,
      model: 'mock-model',
      messages: [
        { role: 'user', content: 'I enter the inn.' },
        { role: 'assistant', content: 'Arun looks up from the logbook.' },
      ],
    }),
  })
  const text = await response.text()
  let json
  try { json = JSON.parse(text) } catch { json = { error: text.slice(0, 200) } }
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${json.error || text.slice(0, 200)}`)
  return json
}

async function callGenerate(customUrl) {
  const response = await fetch(`${BASE}/api/prompt/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      provider: 'openai-compatible',
      custom_url: customUrl,
      api_key: 'test-key',
      use_saved_key: false,
      model: 'mock-model',
      session_id: 'e2e-chat',
      context_size: 1024,
      max_tokens: 128,
      prompt: {
        systemPrompt: 'You are a roleplay character. Stay in character.',
        character: { name: 'Arun', description: 'A tired harbor watch captain.' },
        userName: 'Jane',
        personaDescription: 'Name: Jane. A traveler.',
        glossary: 'Arun: tetap Arun.',
        historySummary: 'Jane arrived at the inn.',
        chatHistory: [{ role: 'user', content: 'I enter the inn.' }],
        macros: { char: 'Arun', user: 'Jane' },
      },
    }),
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`)
  const sse = await response.text()
  assert.match(sse, /Arun looks up/)
  assert.match(sse, /CONTEXT_OK/)
  assert.match(sse, /OPENING_OK/)
  const context = JSON.parse(response.headers.get('x-yume-context'))
  assert.ok(context)
  assert.ok(context.breakdown.glossary > 0)
  assert.ok(context.breakdown.memory > 0)
  assert.ok(context.breakdown.history > 0)
  const sampling = JSON.parse(response.headers.get('x-yume-sampling'))
  assert.ok(sampling.temperature > 0)
  assert.ok(sampling.phase)
}

async function callPulse(customUrl) {
  const response = await fetch(`${BASE}/api/world/pulse`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: 'e2e-idle',
      history: [{ role: 'user', content: 'bu lagi apa' }],
      provider: 'openai-compatible',
      custom_url: customUrl,
      api_key: 'test-key',
      use_saved_key: false,
      model: 'mock-model',
    }),
  })
  const text = await response.text()
  const json = JSON.parse(text)
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${json.error || text.slice(0, 200)}`)
  return json
}

async function main() {
  try {
    const ping = await fetch(`${BASE}/version`).catch(() => null)
    if (!ping || !ping.ok) throw new Error('server tidak terjangkau')
  } catch {
    console.error(`Server belum berjalan di ${BASE}. Jalankan "npm run dev" lalu ulangi "npm run test:e2e".`)
    process.exit(1)
  }

  const mock = await startMockProvider()
  const customUrl = mock.url
  try {
    const suggest = await callArchitect({ customUrl, body: { action: 'suggest', stage: 'description', count: 2, context: {} } })
    assert.ok(Array.isArray(suggest.suggestions) && suggest.suggestions.length > 0)
    assert.equal(suggest.suggestions[0].payload.genre, 'Mystery')

    const custom = await callArchitect({ customUrl, body: { action: 'custom', stage: 'core', input: 'Make it tense.', context: {} } })
    assert.equal(custom.data.premise, 'A debt becomes public.')

    const review = await callArchitect({ customUrl, body: { action: 'review', context: {} } })
    assert.equal(review.issues[0].severity, 'medium')

    const bible = await callArchitect({ customUrl, body: { action: 'bible', context: { description: { concept: 'A missing ship' } } } })
    assert.equal(bible.plot.title, 'The Missing Ship')
    assert.ok(bible.bible.characters.length > 0)

    const rewrite = await callArchitect({ customUrl, body: { action: 'rewrite', stage: 'description', input: JSON.stringify({ about: 'The sea was a mouth.' }) } })
    assert.equal(rewrite.data.narrator, 'Direct, observant narration. No metaphors.')

    const summary = await callSummarize(customUrl)
    assert.match(summary.summary, /Jane arrived at the inn/)

    await callGenerate(customUrl)
    await callGenerateRepetition(customUrl)
    await callOpening(customUrl)

    const idlePulse = await callPulse(customUrl)
    assert.equal(idlePulse.narration, '')
    assert.equal(idlePulse.source, 'idle')
    assert.ok(idlePulse.compact.sampling.phase)

    console.log('E2E Auto Create Plot: OK (suggest, custom, review, bible, rewrite, opening, summarize, generate, idle pulse)')
  } finally {
    await new Promise((resolve) => mock.server.close(resolve))
  }
}

main().catch((error) => {
  console.error('E2E Auto Create Plot gagal:', error.message)
  process.exit(1)
})
