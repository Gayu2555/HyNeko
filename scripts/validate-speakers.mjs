// Validasi kepatuhan label pembicara selama 10-20 giliran.
// Default: mock upstream (menguji kontrak prompt + parser, bukan kualitas model).
// Provider nyata: set YUME_SPEAK_URL (contoh http://127.0.0.1:1234/v1),
// YUME_SPEAK_MODEL, opsional YUME_SPEAK_KEY / YUME_SPEAK_PROVIDER / YUME_SPEAK_TURNS.
import http from 'node:http'
import { buildChatPrompt } from '../packages/st-core/src/prompt-builder.js'
import { buildUpstreamRequest } from '../packages/st-core/src/providers.js'

const TURNS = Math.max(10, Math.min(20, Number(process.env.YUME_SPEAK_TURNS) || 12))
const MAIN = 'Dewi'
const PLAYER = 'Jane'
const CAST = ['Dewi', 'Dian', 'Arun']
const USER_TURNS = [
    'Ibu lagi apa?',
    'Aku pulang, Bu. Hujan di luar.',
    'Dian bilang tadi ada telepon.',
    'Aku taruh tas di kamar dulu.',
    'Bu, tehnya masih ada?',
    'Arun menunggu di depan rumah.',
    'Aku dengar suara motor berhenti.',
    'Dian belum makan dari pagi.',
    'Bu, kita ke pasar sore ini?',
    'Aku ambilkan piring untuk Dian.',
    'Arun minta bicara sebentar.',
    'Aku duduk di kursi dekat jendela.',
]

const REPLY = [
    `${MAIN}: "Tehnya masih hangat. Duduk dulu." *Ia menggeser cangkir ke meja.*\nDian: *menutup pintu* "Aku pulang, Bu."`,
    `${MAIN}: *mengangguk ke arah pintu* "Dian, ganti baju dulu."\nArun: "Saya tidak mau mengganggu lama."`,
    `Dian: *meletakkan tas* "Tadi ada telepon dari Arun."\n${MAIN}: "Biarkan, nanti Ibu jawab."`,
]

function collectSse(body) {
    const reader = body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let text = ''
    return (async () => {
        while (true) {
            const { done, value } = await reader.read()
            if (done) break
            buffer += decoder.decode(value, { stream: true })
            const lines = buffer.split('\n')
            buffer = lines.pop() || ''
            for (const line of lines) {
                const trimmed = line.trim()
                if (!trimmed.startsWith('data:')) continue
                const payload = trimmed.slice(5).trim()
                if (!payload || payload === '[DONE]') continue
                try {
                    const json = JSON.parse(payload)
                    const choice = json?.choices?.[0]
                    text += choice?.delta?.content ?? choice?.message?.content ?? ''
                } catch { /* abaikan */ }
            }
        }
        return text
    })()
}

function sseServer() {
    let index = 0
    const server = http.createServer((req, res) => {
        if (req.method !== 'POST') {
            res.writeHead(404).end()
            return
        }
        req.resume()
        req.on('end', () => {
            const reply = REPLY[index++ % REPLY.length]
            res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' })
            for (const chunk of reply.match(/[\s\S]{1,24}/g) || []) {
                res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: chunk } }] })}\n\n`)
            }
            res.write('data: [DONE]\n\n')
            res.end()
        })
    })
    return new Promise((resolve) => {
        server.listen(0, '127.0.0.1', () => {
            const address = server.address()
            resolve({ server, base: `http://127.0.0.1:${address.port}/v1` })
        })
    })
}

function labelOf(line) {
    const match = line.match(/^[ \t]*[*_]{0,2}([\p{L}\p{N} ._'’-]{1,40})[*_]{0,2}[ \t]*:/u)
    return match ? match[1].trim() : ''
}

function checkReply(reply) {
    const lines = String(reply || '').split('\n').map((line) => line.trim()).filter(Boolean)
    if (!lines.length) return { ok: false, reason: 'balasan kosong' }
    const labels = []
    for (const line of lines) {
        const label = labelOf(line)
        if (!label) continue
        if (label.toLowerCase() === PLAYER.toLowerCase()) return { ok: false, reason: 'model menulis giliran pemain' }
        const known = CAST.find((name) => name.toLowerCase() === label.toLowerCase()
            || name.toLowerCase().startsWith(`${label.toLowerCase()} `))
        if (!known) return { ok: false, reason: `label tidak dikenal: ${label}` }
        labels.push(known)
    }
    if (!labels.length) return { ok: false, reason: 'tidak ada label pembicara' }
    return { ok: true, labels }
}

async function main() {
    const real = Boolean(process.env.YUME_SPEAK_URL)
    let mock = null
    let base = process.env.YUME_SPEAK_URL || ''
    if (!real) {
        mock = await sseServer()
        base = mock.base
    }
    const model = process.env.YUME_SPEAK_MODEL || 'mock-speaker'
    const provider = process.env.YUME_SPEAK_PROVIDER || 'openai-compatible'
    const apiKey = process.env.YUME_SPEAK_KEY || ''
    console.log(real
        ? `Validasi model nyata: ${base} · ${model} · ${TURNS} giliran`
        : `Mode mock: kontrak prompt/parser · ${TURNS} giliran (set YUME_SPEAK_URL untuk model nyata)`)

    const history = []
    const results = []
    try {
        for (let turn = 0; turn < TURNS; turn++) {
            const user = USER_TURNS[turn % USER_TURNS.length]
            history.push({ role: 'user', content: user })
            const built = buildChatPrompt({
                systemPrompt: 'You are a roleplay character. Never write the player\'s dialogue, thoughts, or actions.',
                character: { name: MAIN, description: 'Ibu rumah tangga yang tenang.' },
                userName: PLAYER,
                personaDescription: 'Jane, anak Dewi, baru pulang.',
                chatHistory: history,
                macros: { char: MAIN, user: PLAYER },
                speakerNames: CAST,
                maxContext: 24,
                contextSize: 8192,
                maxTokens: 512,
            })
            const spec = buildUpstreamRequest({
                provider,
                baseUrl: base,
                apiKey,
                model,
                temperature: 0.8,
                maxTokens: 320,
                converted: { messages: built.messages },
                penaltyMode: 'openai',
                frequencyPenalty: 0.2,
                presencePenalty: 0,
            })
            const response = await fetch(spec.url, {
                method: 'POST',
                headers: spec.headers,
                body: JSON.stringify(spec.body),
                signal: AbortSignal.timeout(60000),
            })
            if (!response.ok) throw new Error(`HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`)
            const reply = (await collectSse(response.body)).trim()
            const check = checkReply(reply)
            results.push({ turn: turn + 1, ...check })
            console.log(`giliran ${String(turn + 1).padStart(2, '0')}: ${check.ok ? 'OK' : 'GAGAL'}${check.ok ? ` (${check.labels.join(' → ')})` : ` — ${check.reason}`}`)
            history.push({ role: 'assistant', content: reply })
        }
    } finally {
        mock?.server.close()
    }

    const passed = results.filter((result) => result.ok).length
    const rate = Math.round((passed / results.length) * 100)
    console.log(`\nKepatuhan: ${passed}/${results.length} (${rate}%)`)
    if (rate < 100) {
        console.log('Saran: perketat SPEAKER FORMAT / turunkan temperature / tambah stop sequence giliran pemain.')
        process.exitCode = 1
    }
}

main().catch((error) => {
    console.error('Validasi gagal:', error.message)
    process.exit(1)
})
