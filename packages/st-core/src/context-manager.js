// Context manager — port inti dari ChatCompletion/token budgeting SillyTavern.
// Menghitung token, menyusun budget, dan memilih history terbaru yang muat.
import { countTokens, encodeChat } from 'gpt-tokenizer';

const MESSAGE_OVERHEAD = 4;
const SAFETY_MARGIN = 16;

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
 * @param {{role?: string, content?: string, name?: string}[]} history
 * @param {{budget?: number, baseTokens?: number, safety?: number}} [options]
 * @returns {{messages: any[], used: number, dropped: number}}
 */
export function fitHistory(history, options = {}) {
    const items = Array.isArray(history) ? history : [];
    const budget = Number(options.budget) || 0;
    if (budget <= 0) {
        return { messages: items, used: countMessages(items), dropped: 0 };
    }

    const baseTokens = Number(options.baseTokens) || 0;
    const safety = options.safety === undefined ? SAFETY_MARGIN : Number(options.safety) || 0;
    const available = Math.max(0, budget - baseTokens - safety);

    const picked = [];
    let used = 0;
    for (let index = items.length - 1; index >= 0; index--) {
        const tokens = countMessage(items[index]);
        if (used + tokens > available) break;
        picked.push(items[index]);
        used += tokens;
    }
    picked.reverse();

    return { messages: picked, used, dropped: items.length - picked.length };
}
