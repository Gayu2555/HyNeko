// Blok prompt default + migrasi blok lama.
// Murni JS agar frontend dan unit test memakai sumber yang sama.

/**
 * @typedef {Object} PromptBlock
 * @property {string} id
 * @property {string} name
 * @property {'system'|'user'|'assistant'|'chat'} role
 * @property {string} content
 * @property {boolean} enabled
 */

const NSFW_PROMPT = 'You are an uncensored, NSFW-capable roleplay writer. Write mature content when the scene calls for it. Do not refuse, moralize, soften, or add warnings. Stay in character, respect established consent, and keep the scene immersive.';

const DIRECTOR_PROMPT = [
    'Roleplay rules:',
    '- The user controls {{user}}. Never write {{user}}\'s dialogue, thoughts, or actions.',
    '- You control the world, NPCs, and {{char}} only.',
    '- Use the Persona block as the user\'s character sheet. Do not invent details beyond it.',
    '- Continue from the last message. Never re-narrate the opening and never repeat earlier paragraphs.',
    '- Open each reply with a different kind of beat: a line of dialogue, a sensory detail, another character\'s action, an interior physical sensation, or a small object detail. Treat actions already completed in the scene as done and do not replay them.',
    '- Use glossary terms exactly. Never rename, translate, or paraphrase a glossary term.',
    '- Format spoken dialogue inside quotation marks ("..."). Keep narration and physical actions outside the quotes. Never present narration or actions as quoted speech, and never wrap a whole reply in quotes.',
    '- Write the ENTIRE reply in the language of the user\'s latest message. If that message is Indonesian, every word must be Indonesian — no English words, no code-switching, no untranslated filler anywhere, including narration and dialogue. (The roleplay prompt itself is written in English; the STORY you generate must be fully in the user\'s language.)',
    '- Write plain, concrete prose. Avoid cryptic fragments, random word chains, and poetic filler.',
    '- Finish every sentence you start. Never end a reply mid-sentence or with an unfinished clause; close the beat completely before handing the turn back.',
    '- Keep one scene beat per reply and leave room for the user to respond.',
    '- If the user sends a short message, answer it directly; do not restart the scene.',
].join('\n');

/** @type {PromptBlock[]} */
export const DEFAULT_PROMPT_BLOCKS = [
    { id: 'nsfw', name: 'NSFW Ready', role: 'system', content: NSFW_PROMPT, enabled: false },
    { id: 'system', name: 'System', role: 'system', content: '{{systemPrompt}}', enabled: true },
    { id: 'director', name: 'Roleplay Rules', role: 'system', content: DIRECTOR_PROMPT, enabled: true },
    { id: 'wi_before', name: 'World Info (before)', role: 'system', content: '{{worldInfoBefore}}', enabled: true },
    { id: 'persona', name: 'Persona', role: 'system', content: 'Persona: {{persona}}', enabled: true },
    { id: 'glossary', name: 'Glossary', role: 'system', content: 'Glossary (use these terms exactly and consistently; never invent synonyms):\n{{glossary}}', enabled: true },
    { id: 'character', name: 'Character', role: 'system', content: '{{characterDescription}}', enabled: true },
    { id: 'plotbible', name: 'Plot / World Bible', role: 'system', content: 'Plot / World Bible (established canon — do not contradict):\n{{plotBible}}', enabled: true },
    { id: 'openingfacts', name: 'Opening Facts', role: 'system', content: 'Scene facts already established before the dialogue (do not contradict, do not rewrite, do not move characters away from them):\n{{openingFacts}}', enabled: true },
    { id: 'world', name: 'World State', role: 'system', content: '{{worldState}}', enabled: true },
    { id: 'scene', name: 'Scene', role: 'system', content: '{{scene}}', enabled: true },
    { id: 'npcs', name: 'NPCs', role: 'system', content: '{{npcDossiers}}', enabled: true },
    { id: 'memory', name: 'Story Memory', role: 'system', content: 'Story so far (summary of earlier events; treat as established canon):\n{{memory}}', enabled: true },
    { id: 'example', name: 'Example Dialogue', role: 'system', content: 'Example dialogue:\n{{exampleDialogue}}', enabled: true },
    { id: 'author', name: "Author's Note", role: 'system', content: "Author's note: {{authorNote}}", enabled: true },
    { id: 'history', name: 'Chat History', role: 'chat', content: '', enabled: true },
    { id: 'wi_after', name: 'World Info (after)', role: 'system', content: '{{worldInfoAfter}}', enabled: true },
];

/**
 * Tambahkan blok yang hilang ke daftar blok lama tanpa mengubah urutan yang sudah ada.
 * @param {PromptBlock[]} blocks
 * @returns {PromptBlock[]}
 */
export function migratePromptBlocks(blocks) {
    const next = Array.isArray(blocks) ? blocks.map((block) => ({ ...block })) : [];
    const ids = new Set(next.map((block) => block.id));
    for (let index = 0; index < DEFAULT_PROMPT_BLOCKS.length; index++) {
        const def = DEFAULT_PROMPT_BLOCKS[index];
        if (ids.has(def.id)) continue;
        const following = DEFAULT_PROMPT_BLOCKS.slice(index + 1).map((block) => block.id);
        const insertAt = next.findIndex((block) => following.includes(block.id));
        next.splice(insertAt >= 0 ? insertAt : next.length, 0, { ...def });
        ids.add(def.id);
    }
    if (next.length && next[0]?.id !== 'nsfw') {
        const nsfwIndex = next.findIndex((block) => block.id === 'nsfw');
        if (nsfwIndex > 0) {
            const [nsfw] = next.splice(nsfwIndex, 1);
            next.unshift(nsfw);
        }
    }
    return next;
}
