// Reasoning penuh — tanpa dependensi.
// Template, auto-parse, strip, hidden blocks, effort.
// Lisensi turunan: AGPL-3.0.

/**
 * @typedef {Object} ReasoningTemplate
 * @property {string} name
 * @property {string} prefix
 * @property {string} suffix
 * @property {string} separator
 */

/**
 * @type {ReasoningTemplate[]}
 */
export const DEFAULT_REASONING_TEMPLATES = [
    { name: 'Think XML', prefix: '<thinking>', suffix: '</thinking>', separator: '\n' },
    { name: 'Think Markdown', prefix: '**Thinking**\n\n', suffix: '\n\n**Answer**\n\n', separator: '\n' },
    { name: 'DeepSeek R1', prefix: '<｜begin▁thinking｜>', suffix: '<｜end▁thinking｜>', separator: '\n' },
    { name: 'Details', prefix: '<details>\n', suffix: '\n</details>\n\n', separator: '\n' },
    { name: 'None', prefix: '', suffix: '', separator: '' },
];

/**
 * Peta usaha reasoning per model (opsional).
 * @type {Record<string,string>}
 */
export const REASONING_EFFORT_MAP = {
    'gpt-5': 'high',
    'o3': 'high',
    'o4-mini': 'medium',
    'deepseek-r1': 'high',
};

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
        // Suffix tak ditemukan: anggap seluruh body sebagai reasoning.
        return { reasoning: body, content: '' };
    }
    const reasoning = body.slice(0, end);
    const content = body.slice(end + template.suffix.length).replace(/^\s*\n?/, '');
    return { reasoning, content };
}

/**
 * Hapus blok reasoning dari teks (untuk tampilan).
 * @param {string} raw
 * @param {ReasoningTemplate} template
 * @returns {string}
 */
export function stripReasoning(raw, template) {
    return parseReasoning(raw, template).content;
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