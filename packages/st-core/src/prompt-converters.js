// Prompt converters — konversi messages ke format tiap provider.
// Normalisasi nama provider memakai SATU sumber kebenaran:
// normalizeProvider dari providers.js (alias anthropic/google, casing).
// Tanpa dependensi selain itu. Lisensi turunan: AGPL-3.0.
//
// CATATAN media: field `media` pada pesan (lampiran image) TIDAK pernah
// diisi oleh prompt-builder saat ini — builder teks murni. Cabang media
// di bawah dipertahankan sebagai jalur kompatibilitas untuk pemanggil
// yang membangun pesan ber-media manual; tidak terpicu dari jalur utama.

import { normalizeProvider } from './providers.js';

/**
 * @typedef {Object} ChatMessage
 * @property {'user'|'assistant'|'system'} role
 * @property {string} content
 * @property {string} [name]
 * @property {{type:string, source?:any, image_url?:any, text?:string}[]} [media] - Lampiran (image/audio).
 */

/**
 * Ubah media ke part OpenAI (image_url).
 * @param {any[]} media
 * @returns {any[]}
 */
function toOpenAIParts(media) {
    return (media || []).map((m) => {
        if (m.type === 'image') return { type: 'image_url', image_url: m.image_url || { url: m.source?.data } };
        return { type: 'text', text: m.text || '' };
    });
}

/**
 * Ubah media ke part Claude (image source).
 * @param {any[]} media
 * @returns {any[]}
 */
function toClaudeParts(media) {
    return (media || []).map((m) => {
        if (m.type === 'image') return { type: 'image', source: m.source || { type: 'base64', media_type: 'image/png', data: m.source?.data } };
        return { type: 'text', text: m.text || '' };
    });
}

/**
 * Gabungkan pesan berurutan dengan role sama.
 * Konten string digabung dengan pemisah baris dobel; konten ARRAY
 * (parts media Claude) digabung sebagai array parts — tidak pernah
 * dikoersi menjadi "[object Object]".
 * @param {ChatMessage[]} messages
 * @returns {ChatMessage[]}
 */
function mergeConsecutive(messages) {
    const out = [];
    for (const m of messages) {
        const last = out[out.length - 1];
        if (last && last.role === m.role) {
            if (Array.isArray(last.content) || Array.isArray(m.content)) {
                const toParts = (content) => Array.isArray(content)
                    ? content
                    : [{ type: 'text', text: content }];
                last.content = [...toParts(last.content), ...toParts(m.content)];
            } else {
                last.content += `\n\n${m.content}`;
            }
        } else {
            out.push({ ...m });
        }
    }
    return out;
}

/**
 * OpenAI / XAI / Mistral / AI21 — format chat standar.
 * @param {ChatMessage[]} messages
 * @returns {{messages: ChatMessage[]}}
 */
export function convertOpenAIMessages(messages) {
    return {
        messages: messages.map((m) => {
            const base = { role: m.role, ...(m.name ? { name: m.name } : {}) };
            if (m.media && m.media.length) {
                return { ...base, content: [{ type: 'text', text: m.content }, ...toOpenAIParts(m.media)] };
            }
            return { ...base, content: m.content };
        }),
    };
}

export const convertMistralMessages = convertOpenAIMessages;
export const convertAI21Messages = convertOpenAIMessages;
export const convertXAIMessages = convertOpenAIMessages;

/**
 * Anthropic Claude — system dipisah, role user/assistant, tools.
 * @param {ChatMessage[]} messages
 * @param {string} [assistantPrefill]
 * @param {boolean} [useSystemPrompt=true]
 * @param {any[]} [tools] - Definisi tool (OpenAI format).
 * @returns {{system: string, messages: any[], tools?: any[]}}
 */
export function convertClaudeMessages(messages, assistantPrefill = '', useSystemPrompt = true, tools = null, cacheSystem = false) {
    const systemParts = [];
    const chat = [];

    for (const m of messages) {
        if (m.role === 'system') {
            if (useSystemPrompt) systemParts.push(m.content);
        } else {
            if (m.media && m.media.length) {
                chat.push({ role: m.role, content: [{ type: 'text', text: m.content }, ...toClaudeParts(m.media)] });
            } else {
                chat.push({ role: m.role, content: m.content });
            }
        }
    }

    const merged = mergeConsecutive(chat);

    if (assistantPrefill) {
        merged.push({ role: 'assistant', content: assistantPrefill });
    }

    /** @type {any} */
    const result = { system: systemParts.join('\n\n'), messages: merged };
    if (cacheSystem && systemParts.length) {
        result.system = [{ type: 'text', text: systemParts.join('\n\n'), cache_control: { type: 'ephemeral' } }];
    }
    if (tools && tools.length) {
        result.tools = tools
            .filter((t) => t.type === 'function')
            .map((t) => ({ name: t.function.name, description: t.function.description, input_schema: t.function.parameters }));
    }
    return result;
}

/**
 * Google Gemini — systemInstruction + contents (role user/model) + tools.
 * @param {ChatMessage[]} messages
 * @param {boolean} [useSystemPrompt=true]
 * @param {any[]} [tools] - Definisi tool (OpenAI format).
 * @returns {{systemInstruction: any, contents: any[], tools?: any[]}}
 */
export function convertGooglePrompt(messages, useSystemPrompt = true, tools = null) {
    const systemParts = [];
    const contents = [];

    for (const m of messages) {
        if (m.role === 'system') {
            if (useSystemPrompt) systemParts.push({ text: m.content });
        } else {
            const role = m.role === 'assistant' ? 'model' : 'user';
            const parts = [{ text: m.content }];
            for (const media of m.media || []) {
                if (media.type === 'image') {
                    parts.push({ inline_data: { mime_type: media.source?.media_type || 'image/png', data: media.source?.data } });
                }
            }
            // Gemini menolak dua contents berurutan dengan role sama:
            // gabungkan parts-nya (pesan user/assistant bersebelahan umum
            // dari history roleplay).
            const last = contents[contents.length - 1];
            if (last && last.role === role) {
                last.parts.push(...parts);
            } else {
                contents.push({ role, parts });
            }
        }
    }

    /** @type {any} */
    const result = {
        systemInstruction: systemParts.length ? { role: 'system', parts: systemParts } : undefined,
        contents,
    };
    if (tools && tools.length) {
        result.tools = [{
            function_declarations: tools
                .filter((t) => t.type === 'function')
                .map((t) => ({ name: t.function.name, description: t.function.description, parameters: t.function.parameters })),
        }];
    }
    return result;
}

/**
 * Cohere — preamble (system) + messages role USER/CHATBOT.
 * @param {ChatMessage[]} messages
 * @returns {{preamble: string, messages: object[]}}
 */
export function convertCohereMessages(messages) {
    const systemParts = [];
    const chat = [];

    for (const m of messages) {
        if (m.role === 'system') {
            systemParts.push(m.content);
        } else {
            chat.push({ role: m.role === 'assistant' ? 'CHATBOT' : 'USER', message: m.content });
        }
    }

    return { preamble: systemParts.join('\n\n'), messages: chat };
}

/**
 * Dispatcher berdasarkan sumber.
 * @param {string} source - 'openai'|'claude'|'gemini'|'cohere'|'mistral'|'ai21'|'xai'
 * @param {ChatMessage[]} messages
 * @param {object} [options]
 * @returns {object}
 */
export function convertPrompt(source, messages, options = {}) {
    const tools = options.tools || null;
    // Normalisasi kanonik: alias anthropic/google dan casing apa pun
    // bekerja. Provider tak dikenal MELEMPAR (error jelas) — bukan
    // diam-diam jatuh ke format OpenAI yang oleh upstream dibaca salah.
    const name = normalizeProvider(source);
    switch (name) {
        case 'claude': return convertClaudeMessages(messages, options.assistantPrefill, options.useSystemPrompt, tools, options.cacheSystem);
        case 'gemini': return convertGooglePrompt(messages, options.useSystemPrompt, tools);
        case 'cohere': return convertCohereMessages(messages);
        case 'mistral': return { messages: convertMistralMessages(messages).messages, ...(tools ? { tools } : {}) };
        case 'ai21': return { messages: convertAI21Messages(messages).messages, ...(tools ? { tools } : {}) };
        case 'xai': return { messages: convertXAIMessages(messages).messages, ...(tools ? { tools } : {}) };
        case 'openai':
        case 'openai-compatible':
        case 'deepseek':
        case 'openrouter':
        case 'router':
            return { ...convertOpenAIMessages(messages), ...(tools ? { tools } : {}) };
        default:
            // Tidak tercapai (normalizeProvider sudah melempar), dijaga demi kejelasan.
            throw new Error(`provider tidak dikenal: "${source}"`);
    }
}