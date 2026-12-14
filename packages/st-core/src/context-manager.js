// Context manager — port inti dari ChatCompletion/token budgeting SillyTavern.
// Menghitung token, menyusun budget, dan memilih history terbaru yang muat.
import { countTokens, encodeChat } from 'gpt-tokenizer';

const MESSAGE_OVERHEAD = 4;
// Safety margin proporsional: 2% dari contextSize, dijepit [16, 256].
// Tetap 16 token untuk konteks kecil; konteks besar mendapat bantalan
// yang sebanding (sebelumnya tetap 16 untuk semua ukuran).
const SAFETY_MARGIN_MIN = 16;
const SAFETY_MARGIN_MAX = 256;
const SAFETY_MARGIN_RATIO = 0.02;

export function safetyMarginFor(contextSize, budget) {
    const base = Number(contextSize) || Number(budget) || 0;
    if (!base) return SAFETY_MARGIN_MIN;
    return Math.min(SAFETY_MARGIN_MAX, Math.max(SAFETY_MARGIN_MIN, Math.round(base * SAFETY_MARGIN_RATIO)));
}

// Faktor koreksi tokenizer gpt-4o universal per provider.
// Tokenizer Claude/Gemini/lokal cenderung menghasilkan jumlah berbeda
// untuk teks yang sama (umumnya dalam ±15%). Faktor >1 membuat estimasi
// konservatif (fit lebih ketat). Provider tak dikenal memakai 1.0.
const TOKENIZER_FACTOR = {
    openai: 1.0,
    'openai-compatible': 1.0,
    router: 1.0,
    openrouter: 1.0,
    deepseek: 1.05,
    claude: 1.1,
    anthropic: 1.1,
    'anthropic-compatible': 1.1,
    gemini: 1.05,
    google: 1.05,
    cohere: 1.05,
    mistral: 1.05,
    xai: 1.05,
    local: 1.15,
};

export function tokenizerFactorFor(provider) {
    const key = String(provider || '').toLowerCase();
    return TOKENIZER_FACTOR[key] ?? (key.includes('claude') || key.includes('anthropic') ? 1.1 : 1.0);
}

/**
 * @param {string} text
 * @returns {number}
 */
export function countText(text) {
    return countTokens(String(text || ''));
}

/**
 * @param {{role?: string, content?: string, name?: string}} message
 * @returns {number}
 */
export function countMessage(message) {
    const content = String(message?.content || '');
    const role = message?.role || 'user';
    if (!content) return MESSAGE_OVERHEAD;
    try {
        return encodeChat([{
            role,
            content,
            ...(message?.name ? { name: message.name } : {}),
        }], 'gpt-4o').length;
    } catch {
        return countText(content) + MESSAGE_OVERHEAD;
    }
}

/**
 * @param {{role?: string, content?: string, name?: string}[]} messages
 * @returns {number}
 */
export function countMessages(messages) {
    return (messages || []).reduce((sum, message) => sum + countMessage(message), 0);
}

/**
 * @param {{contextSize?: number, maxTokens?: number}} [input]
 * @returns {{contextSize: number, maxTokens: number, budget: number}}
 */
export function resolveBudget(input = {}) {
    const contextSize = Number(input.contextSize) || 0;
    if (contextSize <= 0) {
        return { contextSize: 0, maxTokens: Number(input.maxTokens) || 0, budget: 0 };
    }
    const maxTokens = Math.max(1, Math.min(Number(input.maxTokens) || 512, contextSize - 1));
    return { contextSize, maxTokens, budget: Math.max(0, contextSize - maxTokens) };
}

/**
 * Ambil pesan terbaru yang muat dalam budget, urutan tetap kronologis.
 * History HARUS sudah diexpand sebelum masuk sini (prompt-builder
 * meng-expand dulu, baru fit) — estimasi token selalu terhadap teks final.
 * @param {{role?: string, content?: string, name?: string}[]} history - pesan TEREXPAND
 * @param {{budget?: number, baseTokens?: number, safety?: number, contextSize?: number, provider?: string}} [options]
 * @returns {{messages: any[], used: number, dropped: number}}
 */
 export function fitHistory(history, options = {}) {
    const items = Array.isArray(history) ? history : [];
    const budget = Number(options.budget) || 0;
    const factor = tokenizerFactorFor(options.provider);
    if (budget <= 0) {
        return { messages: items, used: Math.round(countMessages(items) * factor), dropped: 0 };
    }

    const baseTokens = Number(options.baseTokens) || 0;
    const safety = options.safety === undefined
        ? safetyMarginFor(options.contextSize, budget)
        : Number(options.safety) || 0;
    const available = Math.max(0, budget - Math.round(baseTokens * factor) - safety);

    // Dulu: dua pesan terakhir dipaksa masuk walaupun meledakkan budget.
    // Sekarang: pesan yang sendirian sudah melewati sisa budget dilewati
    // (dropped), bukan dipaksa; pesan berukuran wajar tetap diambil.
    // E3: PIN pesan pembuka (beberapa pesan pertama) — fakta adegan awal
    // tidak boleh terbuang hanya karena dialog menumpuk. Yang dibuang dari
    // tengah, bukan dari kepala. Budget dibagi: pin hanya boleh memakai
    // setengah budget yang tersedia, sisanya untuk pesan terbaru. Tanpa
    // partisi ini, pin menghabiskan seluruh budget kecil dan pesan terbaru
    // giliran langsung hilang (kontrak "newest selalu ikut" dilanggar).
    const PIN_COUNT = 4;
    const pickedIndices = new Set();
    let used = 0;
    const tokensOf = (index) => Math.round(countMessage(items[index]) * factor);
    const tryPick = (index, limit) => {
        if (pickedIndices.has(index)) return;
        const tokens = tokensOf(index);
        if (used + tokens > limit) return;
        pickedIndices.add(index);
        used += tokens;
    };

    const pinLimit = Math.floor(available / 2);
    let pinUsed = 0;
    for (let index = 0; index < Math.min(PIN_COUNT, items.length); index++) {
        const tokens = tokensOf(index);
        if (pinUsed + tokens > pinLimit && items.length > PIN_COUNT) continue;
        if (pickedIndices.has(index)) continue;
        const usedBefore = used;
        tryPick(index, available);
        if (used > usedBefore) pinUsed += tokensOf(index);
    }
    for (let index = items.length - 1; index >= 0; index--) tryPick(index, available);

    const picked = [...pickedIndices].sort((a, b) => a - b).map((index) => items[index]);

    return { messages: picked, used, dropped: items.length - picked.length };
 }
