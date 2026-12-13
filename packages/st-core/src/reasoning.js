// Reasoning — implementasi KANONIK tunggal (dipakai server dan klien).
// Template, auto-parse, strip. Klien TIDAK boleh meniru logika ini:
// stripReasoningText di sini adalah satu-satunya sumber kebenaran.
// Lisensi turunan: AGPL-3.0.

/**
 * @typedef {Object} ReasoningTemplate
 * @property {string} name
 * @property {string} prefix
 * @property {string} suffix
 */

/**
 * @type {ReasoningTemplate[]}
 */
export const DEFAULT_REASONING_TEMPLATES = [
    { name: 'Think XML', prefix: '<thinking>', suffix: '</thinking>' },
    { name: 'Think Markdown', prefix: '**Thinking**\n\n', suffix: '\n\n**Answer**\n\n' },
    { name: 'DeepSeek R1', prefix: '<｜begin▁thinking｜>', suffix: '<｜end▁thinking｜>' },
    { name: 'Details', prefix: '<details>\n', suffix: '\n</details>\n\n' },
    { name: 'None', prefix: '', suffix: '' },
];

/**
 * Cari template berdasarkan nama (case-insensitive, trim).
 * @param {string} name
 * @returns {ReasoningTemplate|null}
 */
export function findReasoningTemplate(name) {
    const needle = String(name || '').trim().toLowerCase();
    if (!needle || needle === 'none') return null;
    return DEFAULT_REASONING_TEMPLATES.find((t) => t.name.toLowerCase() === needle) || null;
}

/**
 * Membungkus teks dengan template reasoning.
 * @param {string} text
 * @param {ReasoningTemplate} template
 * @returns {string}
 */
export function applyReasoning(text, template) {
    if (!template || !template.prefix) return text;
    return `${template.prefix}${text}${template.suffix}`;
}

/**
 * Memisahkan reasoning dari konten akhir (auto-parse).
 * Semantik kanonik: prefix HARUS di awal teks. Bila suffix tidak ditemukan,
 * SELURUH sisa teks dianggap reasoning dan content dikosongkan — thinking
 * tak-tertutup TIDAK PERNAH bocor ke balasan final.
 * @param {string} raw
 * @param {ReasoningTemplate} template
 * @returns {{reasoning: string, content: string}}
 */
export function parseReasoning(raw, template) {
    if (!raw) return { reasoning: '', content: '' };
    if (!template || !template.prefix || !raw.startsWith(template.prefix)) {
        return { reasoning: '', content: raw };
    }
    const body = raw.slice(template.prefix.length);
    const end = template.suffix ? body.indexOf(template.suffix) : -1;
    if (end === -1) {
        return { reasoning: body, content: '' };
    }
    const reasoning = body.slice(0, end);
    const content = body.slice(end + template.suffix.length).replace(/^\s*\n?/, '');
    return { reasoning, content };
}

/**
 * Hapus blok reasoning dari teks (untuk tampilan/streaming).
 * @param {string} raw
 * @param {ReasoningTemplate} template
 * @returns {string}
 */
export function stripReasoning(raw, template) {
    return parseReasoning(raw, template).content;
}

/**
 * Helper berbasis nama untuk klien (pengganti stripReasoningText lama di
 * composable): cari template berdasarkan nama, lalu strip dengan semantik
 * kanonik (tak-tertutup = disembunyikan total, tidak bocor).
 * @param {string} text
 * @param {string} templateName - mis. dari opts.reasoningName
 * @returns {string}
 */
export function stripReasoningText(text, templateName) {
    const template = findReasoningTemplate(templateName);
    if (!template) return text;
    return stripReasoning(text, template);
}

/**
 * Sisipkan reasoning ke turn assistant terakhir pada messages.
 * @param {import('./prompt-builder.js').ChatMessage[]} messages
 * @param {ReasoningTemplate} template
 * @returns {import('./prompt-builder.js').ChatMessage[]}
 */
export function applyReasoningToMessages(messages, template) {
    if (!template || !template.prefix) return messages;
    const copy = messages.map((m) => ({ ...m }));
    const lastAssistant = [...copy].reverse().find((m) => m.role === 'assistant');
    if (lastAssistant) {
        lastAssistant.content = applyReasoning(lastAssistant.content, template);
    }
    return copy;
}
