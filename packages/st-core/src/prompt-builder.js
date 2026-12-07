// =========================================================
// Prompt Builder — sumber tunggal perakitan prompt (framework-agnostic)
// Integrasi: macros, world info dinamis, instruct, reasoning, ringkasan.
// Tanpa dependensi. Lisensi turunan: AGPL-3.0.
// =========================================================

import { expandMacros } from './macros.js';
import { selectWorldInfo } from './world-info.js';
import { formatInstruct } from './instruct.js';
import { renderPromptManager, renderPromptManagerParts } from './prompt-manager.js';
import { countMessages, fitHistory, resolveBudget } from './context-manager.js';

const LANGUAGE_RULE = 'Write in the same language as the user\'s latest message. If the user writes Indonesian, write in Indonesian. Write plain, concrete prose; never output word chains, cryptic fragments, or untranslated filler.';

/**
 * @typedef {Object} CharacterCard
 * @property {string} [name]
 * @property {string} [description]
 * @property {string} [personality]
 * @property {string} [scenario]
 * @property {string} [firstMessage]
 * @property {string} [exampleDialogues]
 */

/**
 * @typedef {Object} WorldInfoEntry
 * @property {string} key
 * @property {string} content
 * @property {number} [order]
 * @property {'before'|'after'} [position]
 * @property {boolean} [constant]
 */

/**
 * @typedef {Object} ChatMessage
 * @property {'user'|'assistant'|'system'} role
 * @property {string} content
 * @property {string} [name]
 */

/**
 * @typedef {Object} PromptInput
 * @property {string} [systemPrompt]
 * @property {string} [personaDescription]
 * @property {string} [glossary]
 * @property {string} [historySummary]
 * @property {string} [repetitionHint]
 * @property {string} [openingDirective]
 * @property {string[]} [speakerNames] - Label pembicara yang diizinkan (multi-speaker)
 * @property {string} [styleRules] - Aturan "Roleplay Style" hasil buildStyleRules (opsional)
 * @property {string} [writingStyleRules] - Aturan "Writing Style" hasil buildWritingStyleRules (opsional)
 * @property {CharacterCard} [character]
 * @property {WorldInfoEntry[]} [worldInfo]
 * @property {string} [authorNote]
 * @property {ChatMessage[]} [chatHistory]
 * @property {number} [maxContext] - Batas jumlah pesan history (lama).
 * @property {number} [contextSize] - Context window model dalam token (0 = tanpa budget).
 * @property {number} [maxTokens] - Token yang dicadangkan untuk output.
 * @property {object} [macros] - Konteks untuk expandMacros ({char,user,...}).
 * @property {object} [worldInfoDynamic] - Opsi selectWorldInfo ({budget,maxDepth,matchWholeWords}).
 * @property {object} [instruct] - Config instruct (bila diisi, hasil.text diisi).
 * @property {object} [reasoning] - Template reasoning ({prefix,suffix,separator}).
 * @property {import('./prompt-manager.js').PromptBlock[]} [promptManager] - Urutan blok kustom.
 * @property {import('./world-info.js').WorldInfoState} [worldInfoState] - State sticky lintas pesan.
 */

/**
 * @typedef {Object} PromptResult
 * @property {ChatMessage[]} messages
 * @property {string} raw
 * @property {string} [text] - Teks instruct (bila config instruct diberikan).
 * @property {object|null} context - Usage + breakdown token per komponen.
 */

/**
 * Memperluas macro pada sebuah string.
 * @param {string} s
 * @param {object} macros
 * @returns {string}
 */
function ex(s, macros) {
    return macros ? expandMacros(s || '', macros) : (s || '');
}

function sectionTokens(section) {
    return countMessages(section.messages || []);
}

/**
 * Cap section yang bisa membengkak (world/scene/NPC) agar history chat tidak
 * terusir dari budget token.
 * @param {string} value
 * @param {number} maxChars
 * @returns {string}
 */
function capText(value, maxChars) {
    const text = String(value || '').trim();
    if (!text || text.length <= maxChars) return text;
    const cut = text.slice(0, maxChars);
    const at = Math.max(cut.lastIndexOf('\n'), cut.lastIndexOf('. '), cut.lastIndexOf('; '));
    const body = at > maxChars * 0.45 ? cut.slice(0, at + 1) : cut.replace(/\s+\S*$/, '');
    return `${body}\n[section truncated to preserve chat history]`;
}

function sumBreakdown(entries) {
    const breakdown = {};
    for (const [key, value] of entries) {
        if (!value) continue;
        breakdown[key] = (breakdown[key] || 0) + value;
    }
    return breakdown;
}

/** Sisipkan aturan sebagai pesan system terakhir sebelum history. */
function insertBeforeHistory(messages, message) {
    if (!message) return messages;
    const index = messages.findIndex((entry) => entry.role !== 'system');
    const at = index === -1 ? messages.length : index;
    return [...messages.slice(0, at), message, ...messages.slice(at)];
}

/**
 * Merakit prompt dari input terstruktur.
 * @param {PromptInput} input
 * @returns {PromptResult}
 */
export function buildChatPrompt(input = {}) {
    const {
        systemPrompt = '',
        personaDescription = '',
        glossary = '',
        historySummary = '',
        repetitionHint = '',
        openingDirective = '',
        speakerNames = [],
        styleRules = '',
        writingStyleRules = '',
        character = {},
        worldInfo = [],
        authorNote = '',
        chatHistory = [],
        maxContext = 0,
        contextSize = 0,
        maxTokens = 512,
        macros = {},
        worldInfoDynamic = {},
        instruct = null,
        reasoning = null,
        promptManager = null,
        worldInfoState = undefined,
        worldStateText = '',
        sceneText = '',
        npcDossiers = '',
    } = input;

    const macroCtx = { char: character.name, ...macros };
    const resolved = resolveBudget({ contextSize, maxTokens });

    // Section dinamis dibatasi; dunia yang membengkak tidak boleh mengusir
    // history percakapan asli dari context window.
    const worldStateCapped = capText(worldStateText, 1800);
    const sceneCapped = capText(sceneText, 700);
    const npcDossiersCapped = capText(npcDossiers, 2200);

    // Teks untuk pemindaian world info dinamis.
    const lastUser = [...chatHistory].reverse().find((m) => m.role === 'user');
    const scanText = [lastUser?.content, character.description, character.scenario]
        .filter(Boolean).map((s) => ex(s, macroCtx)).join('\n');

    const wiOptions = { ...worldInfoDynamic };
    if (resolved.contextSize > 0 && wiOptions.budget === undefined) {
        // Port default SillyTavern: ~25% context untuk world info (budget WI = karakter).
        wiOptions.budget = Math.round(resolved.contextSize * 0.25 * 4);
    }
    const wi = selectWorldInfo(worldInfo, scanText, wiOptions, worldInfoState);

    const reasoningHint = reasoning && reasoning.prefix
        ? {
            role: 'system',
            content: `When you reason privately, wrap that reasoning between ${reasoning.prefix} and ${reasoning.suffix}. Put the final answer after the closing tag.`,
        }
        : null;
    const summaryMessage = String(historySummary || '').trim()
        ? {
            role: 'system',
            content: `Story so far (summary of earlier events; treat as established canon):\n${String(historySummary).trim()}`,
        }
        : null;
    const repetitionMessage = String(repetitionHint || '').trim()
        ? { role: 'system', content: String(repetitionHint).trim() }
        : null;
    const speakerList = Array.isArray(speakerNames)
        ? [...new Set(speakerNames.map((name) => String(name || '').trim()).filter(Boolean))]
        : [];
    const multiSpeaker = speakerList.length > 1;
    const speakerMessage = multiSpeaker
        ? {
            role: 'system',
            content: `SPEAKER FORMAT (required): begin every spoken or action turn with the speaker's name followed by a colon, using only these names: ${speakerList.join(', ')}. Example: ${speakerList[0]}: "..." *...*. Never write a turn for the player. Plain prose without a name label is allowed only for brief environment narration.`,
        }
        : null;
    const openingMessage = String(openingDirective || '').trim()
        ? {
            role: 'system',
            content: multiSpeaker
                ? `OPENING BEAT (required): start the reply as ${speakerList[0]}: begin with ${String(openingDirective).trim()}. Do not open by restating an action that is already complete.`
                : `OPENING BEAT (required): begin the reply with ${String(openingDirective).trim()}. Do not open by restating an action that is already complete.`,
        }
        : null;
    const styleMessage = String(styleRules || '').trim()
        ? { role: 'system', content: String(styleRules).trim() }
        : null;
    const writingStyleMessage = String(writingStyleRules || '').trim()
        ? { role: 'system', content: String(writingStyleRules).trim() }
        : null;

    const charParts = [];
    if (character.name) charParts.push(`Name: ${ex(character.name, macroCtx)}`);
    if (character.description) charParts.push(ex(character.description, macroCtx));
    if (character.personality) charParts.push(`Personality: ${ex(character.personality, macroCtx)}`);
    if (character.scenario) charParts.push(`Scenario: ${ex(character.scenario, macroCtx)}`);

    const historySource = maxContext > 0 ? chatHistory.slice(-maxContext) : chatHistory;

    const managerCtx = (history) => ({
        systemPrompt: ex(systemPrompt, macroCtx),
        persona: ex(personaDescription, macroCtx),
        glossary: ex(glossary, macroCtx),
        characterDescription: charParts.join('\n'),
        worldState: worldStateCapped,
        scene: sceneCapped,
        npcDossiers: npcDossiersCapped,
        memory: String(historySummary || '').trim(),
        exampleDialogue: ex(character.exampleDialogues, macroCtx),
        authorNote: ex(authorNote, macroCtx),
        worldInfoBefore: wi.before.map((e) => ex(e.content, macroCtx)),
        worldInfoAfter: wi.after.map((e) => ex(e.content, macroCtx)),
        chatHistory: history,
        macros: macroCtx,
    });

    const hasManager = Array.isArray(promptManager) && promptManager.length > 0;
    const managerHas = (id) => hasManager && promptManager.some((block) => block.id === id
        && block.enabled !== false
        && String(block.content || '').includes(`{{${id}}}`));
    const memoryBlock = hasManager ? promptManager.find((block) => block.id === 'memory') : null;
    const summaryCovered = managerHas('memory');
    const summaryDisabled = Boolean(memoryBlock && memoryBlock.enabled === false);
    const injectSummary = Boolean(summaryMessage) && !summaryCovered && !summaryDisabled;

    const buildBaseWithoutManager = () => {
        /** @type {{id:string,name:string,role:string,messages:ChatMessage[]}[]} */
        const sections = [];
        const push = (id, name, content) => {
            if (!content) return;
            sections.push({ id, name, role: 'system', messages: [{ role: 'system', content }] });
        };
        push('system', 'System', ex(systemPrompt, macroCtx));
        for (const e of wi.before) push('wi_before', 'World Info (before)', ex(e.content, macroCtx));
        push('persona', 'Persona', personaDescription ? `Persona: ${ex(personaDescription, macroCtx)}` : '');
        push('glossary', 'Glossary', glossary ? `Glossary (use these terms exactly and consistently; never invent synonyms):\n${ex(glossary, macroCtx)}` : '');
        if (charParts.length) push('character', 'Character', charParts.join('\n'));
        push('world', 'World State', worldStateCapped);
        push('scene', 'Scene', sceneCapped);
        push('npcs', 'NPCs', npcDossiersCapped);
        if (summaryMessage) push('memory', 'Story Memory', summaryMessage.content);
        push('example', 'Example Dialogue', character.exampleDialogues ? `Example dialogue:\n${ex(character.exampleDialogues, macroCtx)}` : '');
        push('author', "Author's Note", authorNote ? `Author's note: ${ex(authorNote, macroCtx)}` : '');
        return sections;
    };

    /** @type {{id:string,name:string,role:string,messages:ChatMessage[]}[]} */
    const baseSections = hasManager
        ? renderPromptManagerParts(promptManager, managerCtx([])).filter((section) => section.role !== 'chat')
        : buildBaseWithoutManager();

    /** @type {ChatMessage[]} */
    const base = baseSections.flatMap((section) => section.messages);
    base.push({ role: 'system', content: LANGUAGE_RULE });
    if (injectSummary) base.unshift(summaryMessage);
    if (repetitionMessage) base.unshift(repetitionMessage);
    if (openingMessage) base.unshift(openingMessage);
    if (reasoningHint) base.unshift(reasoningHint);

    const wiAfterMessages = !hasManager
        ? wi.after.map((e) => ({ role: 'system', content: ex(e.content, macroCtx) }))
        : [];
    const baseTokens = resolved.budget > 0
        ? countMessages(base) + countMessages(wiAfterMessages)
            + (speakerMessage ? countMessages([speakerMessage]) : 0)
            + (styleMessage ? countMessages([styleMessage]) : 0)
            + (writingStyleMessage ? countMessages([writingStyleMessage]) : 0)
        : 0;
    const fit = fitHistory(historySource, { budget: resolved.budget, baseTokens });

    /** @type {ChatMessage[]} */
    let messages;
    if (hasManager) {
        messages = renderPromptManager(promptManager, managerCtx(fit.messages));
        if (injectSummary) messages.unshift(summaryMessage);
        if (repetitionMessage) messages.unshift(repetitionMessage);
        if (openingMessage) messages.unshift(openingMessage);
        if (reasoningHint) messages.unshift(reasoningHint);
    } else {
        messages = [...base];
        for (const m of fit.messages) {
            messages.push({ role: m.role, content: ex(m.content, macroCtx), ...(m.name ? { name: m.name } : {}) });
        }
        for (const e of wi.after) messages.push({ role: 'system', content: ex(e.content, macroCtx) });
    }

    // Aturan style diletakkan sebelum aturan speaker agar format pembicara
    // tetap menjadi instruksi system terakhir yang dilihat model.
    messages = insertBeforeHistory(messages, writingStyleMessage);
    messages = insertBeforeHistory(messages, styleMessage);
    messages = insertBeforeHistory(messages, speakerMessage);

    const baseEntries = baseSections.map((section) => [section.id, sectionTokens(section)]);
    if (injectSummary) baseEntries.push(['memory', countMessages([summaryMessage])]);
    if (repetitionMessage) baseEntries.push(['repetition', countMessages([repetitionMessage])]);
    if (openingMessage) baseEntries.push(['opening', countMessages([openingMessage])]);
    if (speakerMessage) baseEntries.push(['speaker', countMessages([speakerMessage])]);
    if (styleMessage) baseEntries.push(['style', countMessages([styleMessage])]);
    if (writingStyleMessage) baseEntries.push(['writing_style', countMessages([writingStyleMessage])]);
    if (reasoningHint) baseEntries.push(['reasoning', countMessages([reasoningHint])]);
    if (wiAfterMessages.length) {
        baseEntries.push(['wi_after', countMessages(wiAfterMessages)]);
    }
    baseEntries.push(['history', fit.used]);
    const breakdown = sumBreakdown(baseEntries);
    const usedTokens = baseTokens + fit.used;
    const result = {
        messages,
        raw: messages.map((m) => `${m.role}: ${m.content}`).join('\n\n'),
        context: resolved.contextSize > 0 ? {
            contextSize: resolved.contextSize,
            maxTokens: resolved.maxTokens,
            budget: resolved.budget,
            baseTokens,
            historyTokens: fit.used,
            usedTokens,
            keptMessages: fit.messages.length,
            droppedMessages: fit.dropped,
            totalMessages: historySource.length,
            breakdown,
        } : null,
    };

    if (instruct) {
        result.text = formatInstruct(messages, instruct);
    }

    return result;
}
