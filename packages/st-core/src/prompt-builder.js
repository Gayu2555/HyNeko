// =========================================================
// Prompt Builder — sumber tunggal perakitan prompt (framework-agnostic)
// Integrasi: macros, world info dinamis, instruct, reasoning, ringkasan.
// Tanpa dependensi. Lisensi turunan: AGPL-3.0.
// =========================================================

import { expandMacros, expandHistoryContent } from './macros.js';
import { selectWorldInfo } from './world-info.js';
import { formatInstruct } from './instruct.js';
import { renderPromptManager, renderPromptManagerParts } from './prompt-manager.js';
import { countMessages, fitHistory, resolveBudget } from './context-manager.js';

const LANGUAGE_RULE = 'Write the ENTIRE reply in the same language as the user\'s latest message. If that message is Indonesian, write fully in Indonesian — narration, dialogue, and actions included; no English words or code-switching anywhere. Write plain, concrete, grammatically complete prose; never output word chains, cryptic fragments, untranslated filler, or a reply that ends mid-sentence.';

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
 * @property {object} [worldInfoDynamic] - Opsi selectWorldInfo ({budget,maxDepth,matchWholeWords,currentTurn,probabilitySeed}).
 * @property {string} [provider] - Nama provider (faktor koreksi tokenizer di fitHistory).
 * @property {object} [instruct] - Config instruct (prefix/suffix/stop per preset; hasil.stopSequence diisi bila aktif).
 * @property {object} [reasoning] - Template reasoning ({prefix,suffix}).
 * @property {import('./prompt-manager.js').PromptBlock[]} [promptManager] - Urutan blok kustom.
 * @property {import('./world-info.js').WorldInfoState} [worldInfoState] - State sticky lintas pesan.
 */

/**
 * @typedef {Object} PromptResult
 * @property {ChatMessage[]} messages
 * @property {string} raw
 * @property {object|null} context - Usage + breakdown token per komponen.
 * @property {string} stopSequence - Stop dari preset instruct ('' bila tidak ada).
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

    const at = Math.max(
        cut.lastIndexOf('\n'),
        cut.lastIndexOf('. '),
        cut.lastIndexOf('; '),
        cut.lastIndexOf('.'),
        cut.lastIndexOf('!'),
        cut.lastIndexOf('?')
    );

    if (at <= maxChars * 0.4) {
        const mid = Math.floor(cut.length * 0.4);
        const safeCut = cut.slice(0, mid);
        return `${safeCut}...\n[section truncated to preserve chat history]`;
    }

    const body = cut.slice(0, at + 1);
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
        plotBible = '',
        openingFacts = '',
    } = input;

    const macroCtx = { char: character.name, ...macros };
    const resolved = resolveBudget({ contextSize, maxTokens });

    // Section dinamis dibatasi; dunia yang membengkak tidak boleh mengusir
    // history percakapan asli dari context window. Pada context kecil, cap
    // bible/facts diperkecil adaptif agar base tidak menelan seluruh budget.
    const ctxSize = resolved.contextSize > 0 ? resolved.contextSize : 0;
    const bibleCap = ctxSize > 0 && ctxSize < 8192 ? 1200 : 2000;
    const factsCap = ctxSize > 0 && ctxSize < 8192 ? 800 : 1200;
    const worldStateCapped = capText(worldStateText, 1800);
    const sceneCapped = capText(sceneText, 1200);
    const npcDossiersCapped = capText(npcDossiers, 2200);
    // Plot/World Bible (about + storyBible prosa): cap terpisah agar tidak
    // mengusir history percakapan asli dari context window.
    const plotBibleCapped = capText(plotBible, bibleCap);
    // Fakta adegan pembuka (narasi episode/firstMessage asli, BUKAN pulse):
    // sudah terjadi sebelum dialog dimulai dan tidak boleh dikontradiksikan
    // baris per baris berikutnya.
    const openingFactsCapped = capText(openingFacts, factsCap);

    // Teks untuk pemindaian world info dinamis.
    const lastUser = [...chatHistory].reverse().find((m) => m.role === 'user');
    // Scan world-info: bagian dari PESAN USER hanya boleh makro allowlist
    // (char/user/roll) — {{setvar}} di pesan terakhir tidak boleh termutasi
    // ke vars bersama lalu memengaruhi blok system sesudahnya. Bagian
    // server/plot (kartu, scene, world, NPC) tetap expand penuh.
    const scanText = [
    expandHistoryContent(lastUser?.content || '', macroCtx),
    ex(character.description, macroCtx),
    ex(character.scenario, macroCtx),
    ex(plotBibleCapped, macroCtx),
    ex(openingFactsCapped, macroCtx),
    ex(sceneCapped, macroCtx),
    ex(worldStateText, macroCtx),
    ex(npcDossiers, macroCtx),
].filter(Boolean)
    .join('\n');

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

    // Varian MENTAH kartu karakter untuk konteks manager: render akan
    // meng-expand sekali. (charParts di atas hanya untuk jalur tanpa-manager.)
    const charPartsRaw = [];
    if (character.name) charPartsRaw.push(`Name: ${character.name}`);
    if (character.description) charPartsRaw.push(character.description);
    if (character.personality) charPartsRaw.push(`Personality: ${character.personality}`);
    if (character.scenario) charPartsRaw.push(`Scenario: ${character.scenario}`);

    const historySource = maxContext > 0 ? chatHistory.slice(-maxContext) : chatHistory;

    // Konteks placeholder MENTAH (tanpa expand): renderBlockContent akan
    // mensubstitusi placeholder lalu meng-expand makro SEKALI. Meng-expand
    // di sini juga akan membuat {{random}}/{{roll}}/{{setvar}} dievaluasi
    // dua kali dan memperbarui vars dua kali per request.
    const managerCtx = (history) => ({
        systemPrompt,
        persona: personaDescription,
        glossary,
        characterDescription: charPartsRaw.join('\n'),
        plotBible: plotBibleCapped,
        openingFacts: openingFactsCapped,
        worldState: worldStateCapped,
        scene: sceneCapped,
        npcDossiers: npcDossiersCapped,
        memory: String(historySummary || '').trim(),
        exampleDialogue: character.exampleDialogues || '',
        authorNote,
        worldInfoBefore: wi.before.map((e) => e.content),
        worldInfoAfter: wi.after.map((e) => e.content),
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
        push('plotbible', 'Plot / World Bible', plotBibleCapped);
        push('openingfacts', 'Opening Facts', openingFactsCapped);
        push('world', 'World State', worldStateCapped);
        push('scene', 'Scene', sceneCapped);
        push('npcs', 'NPCs', npcDossiersCapped);
        // CATATAN: TIDAK ada push('memory') di sini. Ringkasan disuntikkan
        // sekali lewat `injectSummary` (unshift ke depan base, baris ~302).
        // Dulu push ini menduplikasi summary (muncul dua kali di prompt).
        push('example', 'Example Dialogue', character.exampleDialogues ? `Example dialogue:\n${ex(character.exampleDialogues, macroCtx)}` : '');
        push('author', "Author's Note", authorNote ? `Author's note: ${ex(authorNote, macroCtx)}` : '');
        return sections;
    };

    /** @type {{id:string,name:string,role:string,messages:ChatMessage[]}[]} */
    // Pass budget jalur manager: estimasi dari teks placeholder-mentah
    // TANPA mengeksekusi makro (skipMacroExpand) — render final di bawah
    // yang meng-expand SEKALI. Tanpa ini {{setvar}}/{{roll}} berjalan dua
    // kali per request (hitung + kirim) dengan nilai berbeda.
    const baseSections = hasManager
        ? renderPromptManagerParts(promptManager, managerCtx([]), { skipMacroExpand: true }).filter((section) => section.role !== 'chat')
        : buildBaseWithoutManager();

    /** @type {ChatMessage[]} */
    const base = baseSections.flatMap((section) => section.messages);
    if (injectSummary) base.unshift(summaryMessage);
    if (repetitionMessage) base.unshift(repetitionMessage);
    if (openingMessage) base.unshift(openingMessage);
    if (reasoningHint) base.unshift(reasoningHint);
    // Pindahkan LANGUAGE_RULE ke awal (bukan akhir) agar tidak menimpa instruksi tengah
    base.unshift({ role: 'system', content: LANGUAGE_RULE });

    const wiAfterMessages = !hasManager
        ? wi.after.map((e) => ({ role: 'system', content: ex(e.content, macroCtx) }))
        : [];
    const baseTokens = resolved.budget > 0
        ? countMessages(base) + countMessages(wiAfterMessages)
            + (speakerMessage ? countMessages([speakerMessage]) : 0)
            + (styleMessage ? countMessages([styleMessage]) : 0)
            + (writingStyleMessage ? countMessages([writingStyleMessage]) : 0)
        : 0;
    // FIT SETELAH EXPAND: history di-expand dulu (dengan makro yang
    // diizinkan untuk konten user — lihat expandHistoryContent), baru
    // di-fit terhadap teks final. Estimasi token tidak pernah lagi
    // dihitung dari teks pra-expand yang bisa lebih panjang.
    const expandedHistory = historySource.map((m) => ({
        role: m.role,
        // Hanya makro allowlist (char/user/roll/random/pick) dari konten history.
        content: expandHistoryContent(m.content, macroCtx),
        ...(m.name ? { name: m.name } : {}),
    }));
    const fit = fitHistory(expandedHistory, {
        budget: resolved.budget,
        baseTokens,
        contextSize: resolved.contextSize,
        provider: input.provider,
    });

    /** @type {ChatMessage[]} */
    let messages;
    /** Peta konten final -> id section (untuk breakdown jalur manager). */
    const managerSectionByContent = new Map();
    if (hasManager) {
        // Pesan chat sudah final (terexpand + terfit); blok chat manager
        // meneruskannya apa adanya. Render final memakai parts agar
        // breakdown bisa mengklasifikasi per id blok asli (director, dst)
        // dari teks FINAL ter-expand — bukan pass estimasi yang mentah.
        const finalSections = renderPromptManagerParts(promptManager, managerCtx(fit.messages));
        for (const section of finalSections) {
            for (const m of section.messages) managerSectionByContent.set(m.content, section.id);
        }
        messages = finalSections.flatMap((section) => section.messages);
        if (injectSummary) messages.unshift(summaryMessage);
        if (repetitionMessage) messages.unshift(repetitionMessage);
        if (openingMessage) messages.unshift(openingMessage);
        if (reasoningHint) messages.unshift(reasoningHint);
        // LANGUAGE_RULE juga untuk jalur manager (dulu hanya masuk hitungan
        // baseTokens tanpa pernah terkirim). Di-unshift terakhir = paling awal.
        messages.unshift({ role: 'system', content: LANGUAGE_RULE });
    } else {
        messages = [...base];
        for (const m of fit.messages) {
            messages.push({ role: m.role, content: m.content, ...(m.name ? { name: m.name } : {}) });
        }
        for (const e of wi.after) messages.push({ role: 'system', content: ex(e.content, macroCtx) });
    }

    // Aturan style diletakkan sebelum aturan speaker agar format pembicara
    // tetap menjadi instruksi system terakhir yang dilihat model.
    messages = insertBeforeHistory(messages, writingStyleMessage);
    messages = insertBeforeHistory(messages, styleMessage);
    messages = insertBeforeHistory(messages, speakerMessage);

    // Mode instruct: preset yang dipilih user harus benar-benar dipakai.
    // Dulunya hasil formatInstruct hanya disimpan ke result.text dan
    // tidak pernah dikirim ke provider OpenAI-compatible. Kini pesan
    // diganti satu pesan user berisi teks instruct bila preset aktif,
    // sehingga perilaku sesuai pilihan UI di semua jalur.
    if (instruct && instruct.enabled !== false) {
        const text = formatInstruct(messages, instruct);
        if (text) {
            messages = [{ role: 'user', content: text }];
        }
    }
    // Stop sequence dari preset instruct: diekspos agar handler dapat
    // meneruskannya ke request upstream (sebelumnya metadata mati).
    const instructStop = (instruct && instruct.enabled !== false && instruct.stopSequence)
        ? String(instruct.stopSequence)
        : '';

    // Breakdown dihitung ulang dari pesan FINAL yang benar-benar terkirim
    // (setelah LANGUAGE_RULE, insertBeforeHistory, dan collapse instruct),
    // bukan dari perkiraan pra-perakitan. Komponen yang pesannya tidak ada
    // di hasil akhir (summary dobel lama, history disabled, teks pra-collapse)
    // tidak lagi terhitung.
    const historyContents = new Set(fit.messages.map((m) => m.content));
    const classify = (m) => {
        if (m === null || m === undefined) return null;
        if (m.content === LANGUAGE_RULE) return 'language';
        if (summaryMessage && m.content === summaryMessage.content) return 'memory';
        if (repetitionMessage && m.content === repetitionMessage.content) return 'repetition';
        if (openingMessage && m.content === openingMessage.content) return 'opening';
        if (reasoningHint && m.content === reasoningHint.content) return 'reasoning';
        if (speakerMessage && m.content === speakerMessage.content) return 'speaker';
        if (styleMessage && m.content === styleMessage.content) return 'style';
        if (writingStyleMessage && m.content === writingStyleMessage.content) return 'writing_style';
        // History: konten cocok salah satu pesan ter-fit (setelah expand di
        // jalur biasa, kontennya sudah ter-expand — cocokkan juga bentuk itu).
        const rawContent = m.content;
        if (hasManager) {
            // Pesan fit SUDAH ter-expand (fit-setelah-expand) dan blok chat
            // manager meneruskannya apa adanya — jadi cocokkan konten final
            // terhadap SELURUH pesan terfit (bukan hanya yang pertama per
            // role, yang membuat pesan kedua+ ber-role sama hilang ke 'other').
            if ((m.role === 'user' || m.role === 'assistant') && historyContents.has(rawContent)) return 'history';
            return null;
        }
        if (historyContents.has(rawContent)) return 'history';
        return null;
    };
    const breakdown = {};
    let finalTokens = 0;
    if (instruct && instruct.enabled !== false && messages.length === 1 && messages[0].role === 'user') {
        // Collapse instruct: satu pesan flattened adalah seluruh prompt.
        finalTokens = countMessages(messages);
        breakdown.instruct = finalTokens;
    } else {
        for (const m of messages) {
            const tokens = countMessages([m]);
            finalTokens += tokens;
            const label = classify(m);
            if (label) breakdown[label] = (breakdown[label] || 0) + tokens;
            else {
                // Sisa pesan: jalur manager memakai peta section dari render
                // FINAL; jalur tanpa-manager mencocokkan ke baseSections.
                const sectionId = hasManager
                    ? managerSectionByContent.get(m.content)
                    : baseSections.find((s) => s.messages.some((sm) => sm.content === m.content))?.id;
                const key = sectionId || 'other';
                breakdown[key] = (breakdown[key] || 0) + tokens;
            }
        }
    }
    // usedTokens = total token pesan final; baseTokens (pra-fit, untuk
    // budgeting) tetap dilaporkan apa adanya di field context.
    const usedTokens = finalTokens;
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
        // Stop sequence preset instruct ('' bila tidak ada preset aktif).
        stopSequence: instructStop,
    };

    return result;
}
