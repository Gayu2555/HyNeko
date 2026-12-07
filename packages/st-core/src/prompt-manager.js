// Prompt Manager — susun urutan blok prompt secara deklaratif.
// Tanpa dependensi. Lisensi turunan: AGPL-3.0.

import { expandMacros } from './macros.js';
import { DEFAULT_PROMPT_BLOCKS } from './prompt-blocks.js';

export { DEFAULT_PROMPT_BLOCKS };

/**
 * @typedef {Object} PromptBlock
 * @property {string} id
 * @property {string} name
 * @property {'system'|'user'|'assistant'|'chat'} role - 'chat' = sisipkan riwayat.
 * @property {string} [content] - Template dengan placeholder {{...}}.
 * @property {boolean} [enabled]
 */

/**
 * @typedef {Object} PromptManagerContext
 * @property {string} [systemPrompt]
 * @property {string} [persona]
 * @property {string} [glossary]
 * @property {string} [characterDescription]
 * @property {string} [worldState]
 * @property {string} [scene]
 * @property {string} [npcDossiers]
 * @property {string} [memory]
 * @property {string} [exampleDialogue]
 * @property {string} [authorNote]
 * @property {string[]} [worldInfoBefore]
 * @property {string[]} [worldInfoAfter]
 * @property {import('./prompt-builder.js').ChatMessage[]} [chatHistory]
 * @property {object} [macros]
 */

function renderBlockContent(block, placeholders, macros) {
    let content = block.content || '';
    for (const [key, value] of Object.entries(placeholders)) {
        content = content.replace(new RegExp(`\\{\\{${key}\\}\\}`, 'g'), value);
    }
    return expandMacros(content, macros).trim();
}

/**
 * Render blok menjadi section per blok (untuk breakdown token).
 * @param {PromptBlock[]} blocks
 * @param {PromptManagerContext} ctx
 * @returns {{id:string,name:string,role:string,messages:import('./prompt-builder.js').ChatMessage[]}[]}
 */
export function renderPromptManagerParts(blocks, ctx = {}) {
    const macros = ctx.macros || {};
    const sections = [];

    const placeholders = {
        systemPrompt: ctx.systemPrompt || '',
        persona: ctx.persona || '',
        glossary: ctx.glossary || '',
        characterDescription: ctx.characterDescription || '',
        worldState: ctx.worldState || '',
        scene: ctx.scene || '',
        npcDossiers: ctx.npcDossiers || '',
        memory: ctx.memory || '',
        exampleDialogue: ctx.exampleDialogue || '',
        authorNote: ctx.authorNote || '',
        worldInfoBefore: (ctx.worldInfoBefore || []).join('\n'),
        worldInfoAfter: (ctx.worldInfoAfter || []).join('\n'),
    };

    for (const block of blocks || []) {
        if (block.enabled === false) continue;

        if (block.role === 'chat') {
            const messages = (ctx.chatHistory || []).map((m) => ({
                role: m.role,
                content: expandMacros(m.content || '', macros),
                ...(m.name ? { name: m.name } : {}),
            }));
            sections.push({ id: block.id, name: block.name || block.id, role: 'chat', messages });
            continue;
        }

        const content = renderBlockContent(block, placeholders, macros);
        sections.push({
            id: block.id,
            name: block.name || block.id,
            role: block.role,
            messages: content ? [{ role: block.role, content }] : [],
        });
    }

    return sections;
}

/**
 * Render blok menjadi messages.
 * @param {PromptBlock[]} blocks
 * @param {PromptManagerContext} ctx
 * @returns {import('./prompt-builder.js').ChatMessage[]}
 */
export function renderPromptManager(blocks, ctx = {}) {
    return renderPromptManagerParts(blocks, ctx).flatMap((section) => section.messages);
}
