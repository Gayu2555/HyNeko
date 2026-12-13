// Instruct mode penuh — tanpa dependensi.
// Banyak preset + opsi wrapping (prefix/suffix per peran, nama, stop).
// Lisensi turunan: AGPL-3.0.

/**
 * @typedef {Object} InstructConfig
 * @property {string} [systemPrefix]
 * @property {string} [systemSuffix]
 * @property {string} [userPrefix]
 * @property {string} [userSuffix]
 * @property {string} [assistantPrefix]
 * @property {string} [assistantSuffix]
 * @property {string} [lastAssistantPrefix]
 * @property {string} [stopSequence]
 * @property {boolean} [includeNames] - Sertakan nama pengirim.
 * @property {boolean} [systemFallbackToUser] - Perlakukan system sebagai user bila tak ada prefix system.
 */

/**
 * @typedef {Object} ChatMessage
 * @property {'user'|'assistant'|'system'} role
 * @property {string} content
 * @property {string} [name]
 */

/**
 * Preset instruct umum.
 * @type {Record<string, InstructConfig>}
 */
export const INSTRUCT_PRESETS = {
    none: {},

    alpaca: {
        systemPrefix: '### Instruction:\n', systemSuffix: '\n\n',
        userPrefix: '### Instruction:\n', userSuffix: '\n\n### Response:\n',
        assistantSuffix: '\n\n', stopSequence: '\n\n',
    },

    vicuna: {
        systemSuffix: '\n\n',
        userPrefix: 'USER: ', userSuffix: '\n',
        assistantPrefix: 'ASSISTANT: ', assistantSuffix: '\n',
        stopSequence: '</s>',
    },

    llama3: {
        systemPrefix: '<|start_header_id|>system<|end_header_id|>\n\n', systemSuffix: '<|eot_id|>',
        userPrefix: '<|start_header_id|>user<|end_header_id|>\n\n', userSuffix: '<|eot_id|>',
        assistantPrefix: '<|start_header_id|>assistant<|end_header_id|>\n\n', assistantSuffix: '<|eot_id|>',
        lastAssistantPrefix: '<|start_header_id|>assistant<|end_header_id|>\n\n',
        stopSequence: '<|eot_id|>',
        // System punya header sendiri → jangan fallback ke USER.
        systemFallbackToUser: false,
    },

    chatml: {
        systemPrefix: '<|im_start|>system\n', systemSuffix: '<|im_end|>\n',
        userPrefix: '<|im_start|>user\n', userSuffix: '<|im_end|>\n',
        assistantPrefix: '<|im_start|>assistant\n', assistantSuffix: '<|im_end|>\n',
        lastAssistantPrefix: '<|im_start|>assistant\n',
        stopSequence: '<|im_end|>',
        systemFallbackToUser: false,
    },

    zephyr: {
        systemPrefix: '<|system|>\n', systemSuffix: '</s>\n',
        userPrefix: '<|user|>\n', userSuffix: '</s>\n',
        assistantPrefix: '<|assistant|>\n', assistantSuffix: '</s>\n',
        stopSequence: '</s>',
    },

    mistral: {
        systemPrefix: '[INST] ', systemSuffix: ' [/INST]',
        userPrefix: '[INST] ', userSuffix: ' [/INST]',
        assistantPrefix: '', assistantSuffix: '</s>',
        stopSequence: '</s>',
    },

    openchat: {
        systemPrefix: 'GPT4 Correct User: ', systemSuffix: '<|end_of_turn|>',
        userPrefix: 'GPT4 Correct User: ', userSuffix: '<|end_of_turn|>',
        assistantPrefix: 'GPT4 Correct Assistant: ', assistantSuffix: '<|end_of_turn|>',
        stopSequence: '<|end_of_turn|>',
    },

    orca: {
        systemPrefix: '### System:\n', systemSuffix: '\n\n',
        userPrefix: '### User:\n', userSuffix: '\n\n',
        assistantPrefix: '### Assistant:\n', assistantSuffix: '\n\n',
        stopSequence: '\n\n',
    },

    phind: {
        systemPrefix: '### System Prompt\n', systemSuffix: '\n\n',
        userPrefix: '### User Message\n', userSuffix: '\n\n',
        assistantPrefix: '### Assistant\n', assistantSuffix: '\n\n',
        stopSequence: '\n\n',
    },

    deepseek: {
        systemPrefix: '<｜begin▁of▁sentence｜>', systemSuffix: '',
        userPrefix: '<｜User｜>', userSuffix: '',
        assistantPrefix: '<｜Assistant｜>', assistantSuffix: '<｜end▁of▁sentence｜>',
        stopSequence: '<｜end▁of▁sentence｜>',
    },

    synatra: {
        systemPrefix: 'SYSTEM: ', systemSuffix: '\n',
        userPrefix: 'USER: ', userSuffix: '\n',
        assistantPrefix: 'ASSISTANT: ', assistantSuffix: '\n',
        stopSequence: '\n',
    },
};

/**
 * Format pesan menjadi satu teks instruct.
 * @param {ChatMessage[]} messages
 * @param {InstructConfig} config
 * @returns {string}
 */
export function formatInstruct(messages, config = {}) {
    const c = {
        systemPrefix: '', systemSuffix: '\n\n',
        userPrefix: '', userSuffix: '\n',
        assistantPrefix: '', assistantSuffix: '\n',
        lastAssistantPrefix: '', stopSequence: '',
        includeNames: false, systemFallbackToUser: true,
        ...config,
    };

    const withName = (prefix, m) => (c.includeNames && m.name ? `${prefix}${m.name}: ` : prefix);

    let out = '';
    messages.forEach((m, i) => {
        const isLast = i === messages.length - 1;
        if (m.role === 'system' && !c.systemFallbackToUser) {
            out += c.systemPrefix + m.content + c.systemSuffix;
        } else if (m.role === 'system' || m.role === 'user') {
            out += withName(c.userPrefix, m) + m.content + c.userSuffix;
        } else {
            const prefix = isLast && c.lastAssistantPrefix ? c.lastAssistantPrefix : withName(c.assistantPrefix, m);
            out += prefix + m.content + c.assistantSuffix;
        }
    });
    return out;
}