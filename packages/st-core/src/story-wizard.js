// =========================================================
// Story Wizard - prompt perakit untuk /story/auto.
// Memakai prompt engine (buildChatPrompt) + context manager
// supaya instruksi, budget token, dan format konsisten.
// Lisensi turunan: AGPL-3.0.
// =========================================================

import { buildChatPrompt } from './prompt-builder.js';

const IDEA_SYSTEM = [
    'You are a story architect for a plot-driven roleplay app.',
    'Return ONLY valid JSON, no prose, no markdown fences.',
    'Schema: {"ideas":[{"title":"...","logline":"...","tone":"...","setting":"...","hook":"...","characters":["Name"]}]}.',
    'Give 4 distinct ideas. Max title 80, logline 220, others short.',
    'Each idea must imply a world, a central conflict, and at least one faction or pressure group.',
    'Write in the same language as the story request: Indonesian if the request is Indonesian, otherwise plain English.',
    'Use plain, concrete, modern language. Avoid poetic imagery, metaphors, cryptic fragments, and cinematic transitions like "fade to black".',
    'Write like a clear story design document, not a novel.',
].join(' ');

const DRAFT_SYSTEM = [
    'You are a story architect. Return ONLY valid JSON, no prose, no markdown fences.',
    'Schema: {"title":"...","description":"...","setting":"...","about":"backstory, world and conflict","narrator":"private narrator setup","openingLine":"opening situation","episode":"opening scene with narration and dialogue","tags":["tag"],"category":"Featured|Story Chat|Visual Novel","characters":[{"name":"","role":"","personality":"","motivation":""}]}.',
    'Build a plot-driven story with a world, factions, conflict, and a strong hook.',
    'Keep every field consistent with the chosen idea and the extra direction.',
    'Write in the same language as the story request: Indonesian if the request is Indonesian, otherwise plain English.',
    'Use plain, concrete, modern language. Avoid poetic imagery, metaphors, cryptic fragments, and cinematic transitions like "fade to black".',
    'Write like a clear story design document, not a novel.',
].join(' ');

function ideaToText(idea) {
    if (!idea || typeof idea !== 'object') return '';
    const parts = [
        idea.title ? `Title: ${idea.title}` : '',
        idea.logline ? `Logline: ${idea.logline}` : '',
        idea.tone ? `Tone: ${idea.tone}` : '',
        idea.setting ? `Setting: ${idea.setting}` : '',
        idea.hook ? `Hook: ${idea.hook}` : '',
        Array.isArray(idea.characters) && idea.characters.length
            ? `Cast: ${idea.characters.map((c) => (typeof c === 'string' ? c : c?.name)).filter(Boolean).join(', ')}`
            : '',
    ].filter(Boolean);
    return parts.join('\n');
}

/**
 * @param {{
 *  stage?: 'ideas'|'draft',
 *  prompt?: string,
 *  idea?: object,
 *  direction?: string,
 *  contextSize?: number,
 *  maxTokens?: number,
 *  userName?: string,
 * }} input
 * @returns {{ messages: import('./prompt-builder.js').ChatMessage[], context: any }}
 */
export function buildStoryWizardPrompt(input = {}) {
    const {
        stage = 'ideas',
        prompt = '',
        idea = {},
        direction = '',
        contextSize = 0,
        maxTokens = stage === 'ideas' ? 700 : 1400,
        userName = 'User',
    } = input;

    const isIdeas = stage === 'ideas';

    const userContent = isIdeas
        ? `Story request (max 400 chars): ${String(prompt || '').trim()}`
        : [
            `Story request: ${String(prompt || '').trim()}`,
            ideaToText(idea) ? `Chosen idea:\n${ideaToText(idea)}` : '',
            direction ? `Extra direction: ${String(direction).trim()}` : '',
        ].filter(Boolean).join('\n\n');

    const built = buildChatPrompt({
        systemPrompt: isIdeas ? IDEA_SYSTEM : DRAFT_SYSTEM,
        chatHistory: [{ role: 'user', content: userContent }],
        contextSize,
        maxTokens,
        macros: { user: userName || 'User', char: '' },
    });

    return { messages: built.messages, context: built.context };
}

export { IDEA_SYSTEM, DRAFT_SYSTEM };
