// Prompt Manager — susun urutan blok prompt secara deklaratif.
// Tanpa dependensi. Lisensi turunan: AGPL-3.0.

import { expandHistoryContent, expandMacros } from './macros.js';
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

function renderBlockContent(block, placeholders, macros, skipMacroExpand = false) {
    let content = block.content || '';
    for (const [key, value] of Object.entries(placeholders)) {
        // Ganti via fungsi replacer: nilai tidak pernah ditafsirkan sebagai
        // pola khusus $ ($$, $&, $', $`) oleh String.replace.
        content = content.replace(new RegExp(`\\{\\{${key}\\}\\}`, 'g'), () => value);
    }
    // Pass estimasi (skipMacroExpand): JANGAN eksekusi makro sama sekali —
    // {{setvar}}/{{roll}}/{{random}} tidak boleh berjalan dua kali
    // (sekali untuk hitung token, sekali untuk kirim) dengan nilai berbeda.
    if (skipMacroExpand) return content.trim();
    // Expand makro SEKALI di sini (render akhir blok). Konteks placeholder
    // (managerCtx) harus MENTAH — jangan expand sebelum substitusi, agar
    // {{random}}/{{roll}}/{{setvar}} hanya dievaluasi satu kali.
    return expandMacros(content, macros).trim();
}

/**
 * Render blok menjadi section per blok (untuk breakdown token).
 * @param {PromptBlock[]} blocks
 * @param {PromptManagerContext} ctx
 * @param {object} [options]
 * @param {boolean} [options.skipMacroExpand] - true untuk pass estimasi budget (tanpa efek samping makro).
 * @returns {{id:string,name:string,role:string,messages:import('./prompt-builder.js').ChatMessage[]}[]}
 */
 export function renderPromptManagerParts(blocks, ctx = {}, options = {}) {
    const skipMacroExpand = options.skipMacroExpand === true;
    const chatBlock = blocks.find((block) => block.id === 'history');

    if (!chatBlock || chatBlock.enabled === false) {
        console.warn('[Prompt Manager] Chat block (history) is disabled. Enable it in settings.');
    }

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
            // Konten history hanya boleh makro allowlist (char/user/roll/…) —
            // tidak ada setvar/env/file dari teks percakapan.
            const messages = (ctx.chatHistory || []).map((m) => ({
                role: m.role,
                content: expandHistoryContent(m.content || '', macros),
                ...(m.name ? { name: m.name } : {}),
            }));
            sections.push({ id: block.id, name: block.name || block.id, role: 'chat', messages });
            continue;
        }

        const content = renderBlockContent(block, placeholders, macros, skipMacroExpand);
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
