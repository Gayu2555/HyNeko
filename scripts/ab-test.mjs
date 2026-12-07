// A/B 10 giliran sampling chat. Butuh provider nyata.
// PowerShell: $env:YUME_AB_URL="http://127.0.0.1:1234/v1"; $env:YUME_AB_MODEL="local-model"; npm run test:ab
const BASE = (process.env.YUME_AB_BASE || 'http://127.0.0.1:3000').replace(/\/+$/, '')
const PROVIDER = process.env.YUME_AB_PROVIDER || 'openai-compatible'
const MODEL = process.env.YUME_AB_MODEL || 'local-model'
const CUSTOM_URL = process.env.YUME_AB_URL || 'http://127.0.0.1:1234/v1'
const API_KEY = process.env.YUME_AB_KEY || ''
const TURNS = Number(process.env.YUME_AB_TURNS || 10)
const VARIANTS = [
  { name: 'A-calm', sampling: { temperature: 0.8, top_p: 0.95, frequency_penalty: 0.2, presence_penalty: 0, penalty_mode: 'openai' } },
  { name: 'B-firm', sampling: { temperature: 0.8, top_p: 0.9, frequency_penalty: 0.5, presence_penalty: 0, penalty_mode: 'openai' } },
]
const USER_TURNS = [
  'I push the door open and step inside, shaking rain from my coat.',
  'I ask who was the last person to see the ship.',
  'I set the wet logbook on the table and wait.',
  'I say that the harbor Watch is hiding something.',
  'I follow the sound toward the back room.',
  'I ask why the cargo manifest is missing a page.',
  'I refuse the offer and stand up.',
  'I check the window for anyone watching the inn.',
  'I ask the innkeeper to close the door.',
  'I take a breath and decide to go down to the docks.',
]

function paragraphs(text) {
  return String(text || '')
    .split(/\n{2,}|\r?\n/)
    .map((line) => line.trim().toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' '))
    .filter((line) => line.length > 20)
}

function metrics(replies) {
  const seen = new Set()
  let total = 0
  let duplicate = 0
  for (const reply of replies) {
    for (const paragraph of paragraphs(reply)) {
      total += 1
      if (seen.has(paragraph)) duplicate += 1
      seen.add(paragraph)
    }
  }
  return { duplicateRate: total ? Math.round((duplicate / total) * 100) : 0, paragraphs: total }
}

function parseSse(text) {
  let out = ''
  for (const line of String(text).split('\n')) {
    const trimmed = line.trim()
    if (!trimmed.startsWith('data:')) continue
    const payload = trimmed.slice(5).trim()
    if (!payload || payload === '[DONE]') continue
    try {
      out += JSON.parse(payload)?.choices?.[0]?.delta?.content || ''
    } catch { /* abaikan */ }
  }
  return out
}

async function runVariant(variant) {
  const history = []
  const replies = []
  for (let turn = 0; turn < TURNS; turn++) {
    history.push({ role: 'user', content: USER_TURNS[turn % USER_TURNS.length] })
    const response = await fetch(`${BASE}/api/prompt/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: {
          systemPrompt: 'You are a roleplay character. Never write the user\'s dialogue or actions.',
          character: { name: 'Arun', description: 'A tired harbor watch captain.' },
          userName: 'Jane',
          personaDescription: 'Name: Jane. A traveler who asks direct questions.',
          chatHistory: history,
          macros: { char: 'Arun', user: 'Jane' },
        },
        provider: PROVIDER,
        model: MODEL,
        custom_url: CUSTOM_URL,
        api_key: API_KEY,
        use_saved_key: !API_KEY,
        session_id: `ab-${variant.name}`,
        context_size: 8192,
        max_tokens: 320,
        ...variant.sampling,
      }),
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`)
    const text = parseSse(await response.text())
    replies.push(text)
    history.push({ role: 'assistant', content: text })
  }
  return metrics(replies)
}

async function main() {
  const results = []
  for (const variant of VARIANTS) {
    const result = await runVariant(variant)
    results.push({ variant: variant.name, ...result })
    console.log(`${variant.name}: duplicate ${result.duplicateRate}% · ${result.paragraphs} paragraf`)
  }
  console.log(JSON.stringify(results, null, 2))
}

main().catch((error) => {
  console.error('A/B gagal:', error.message)
  process.exit(1)
})
