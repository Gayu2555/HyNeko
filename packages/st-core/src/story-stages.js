// =========================================================
// Story Architect - metadata stage + bentuk data (dipakai server & UI).
// Tanpa dependensi. Lisensi turunan: AGPL-3.0.
// =========================================================

import { emptyCast, mergeCast, normalizeCast } from './story-cast.js'

// Wizard 4 stage (Opsi B): premise menggabungkan description+core,
// opening menggabungkan beginning+backstory, castplot menggabungkan
// characters+plot, bible adalah hasil akhir. Review konsistensi menjadi
// tombol opsional di stage bible (bukan stage terpisah). ID lama
// (description/core/beginning/backstory/characters/plot/review) tetap
// dikenali sebagai alias migrasi — lihat LEGACY_STAGE_ALIASES di file ini.
export const STORY_STAGES = [
    { id: 'premise', title: 'Ide & Premis', subtitle: 'Genre, setting, konsep, konflik, dan tema', suggests: true },
    { id: 'opening', title: 'Awal & Dunia', subtitle: 'Pembuka cerita dan latar dunia sebelum cerita dimulai', suggests: true },
    { id: 'castplot', title: 'Tokoh & Plot', subtitle: 'Karakter, relasi, faksi, scene, dan alur cerita', suggests: true },
    { id: 'bible', title: 'Story Bible', subtitle: 'Fondasi final untuk roleplay — simpan sebagai plot', suggests: false },
]

export const LEGACY_STAGE_ALIASES = {
    description: 'premise',
    core: 'premise',
    beginning: 'opening',
    backstory: 'opening',
    characters: 'castplot',
    plot: 'castplot',
    review: 'bible',
}

// ID stage lama → id baru; id baru diteruskan apa adanya.
export function canonicalStageId(id) {
    const key = String(id || '').trim();
    return LEGACY_STAGE_ALIASES[key] || key;
}

export const SUGGESTION_STAGES = STORY_STAGES.filter((stage) => stage.suggests)

export const STAGE_IDS = STORY_STAGES.map((stage) => stage.id)

// Field per stage baru. Key lama dipertahankan di dalam data stage baru
// (premise memuat field description+core; opening memuat beginning+world/
// story; castplot memuat plot) agar buildSyntheticBible/buildPlotFromBible
// dan draft migrasi tetap bekerja tanpa pemetaan ulang besar.
export const STAGE_FIELDS = {
    premise: [
        { key: 'genre', label: 'Genre', type: 'text', placeholder: 'Dark fantasy, mystery, romance...' },
        { key: 'subgenre', label: 'Subgenre', type: 'text', placeholder: 'Detective noir, political intrigue...' },
        { key: 'setting', label: 'Setting', type: 'text', placeholder: 'Rainy harbor city...' },
        { key: 'timePeriod', label: 'Time period', type: 'text', placeholder: 'Late 19th century...' },
        { key: 'atmosphere', label: 'Atmosphere & mood', type: 'text', placeholder: 'Tense, melancholic, hopeful...' },
        { key: 'narrativeStyle', label: 'Narrative style', type: 'text', placeholder: 'First-person, cinematic, terse...' },
        { key: 'concept', label: 'Story concept', type: 'textarea', rows: 3, placeholder: 'The overall concept in 2-4 sentences.' },
        { key: 'direction', label: 'Storytelling direction', type: 'textarea', rows: 3, placeholder: 'What kind of experience should the story deliver?' },
        { key: 'premise', label: 'Central premise', type: 'textarea', rows: 3, placeholder: 'What is the story fundamentally about?' },
        { key: 'mainConflict', label: 'Main conflict', type: 'textarea', rows: 2, placeholder: 'What force pushes against the protagonist?' },
        { key: 'theme', label: 'Core theme', type: 'text', placeholder: 'Loyalty vs truth...' },
        { key: 'narrativeDirection', label: 'Narrative direction', type: 'textarea', rows: 2, placeholder: 'Where the story is heading emotionally and dramatically.' },
        { key: 'stakes', label: 'Main stakes', type: 'textarea', rows: 2, placeholder: 'What is lost if the protagonist fails?' },
        { key: 'dramaticQuestion', label: 'Central dramatic question', type: 'text', placeholder: 'Can Arun expose the truth without destroying his family?' },
    ],
    opening: [
        { key: 'openingSituation', label: 'Opening situation', type: 'textarea', rows: 3, placeholder: 'Where and how the story opens.' },
        { key: 'initialCircumstances', label: 'Initial circumstances', type: 'textarea', rows: 2, placeholder: 'The normal state before disruption.' },
        { key: 'incitingIncident', label: 'Inciting incident', type: 'textarea', rows: 2, placeholder: 'The event that breaks the normal state.' },
        { key: 'firstEncounter', label: 'Initial character encounter', type: 'textarea', rows: 2, placeholder: 'How key characters first meet or collide.' },
        { key: 'firstConflict', label: 'First conflict', type: 'textarea', rows: 2, placeholder: 'The first concrete conflict of the story.' },
        { key: 'hook', label: 'Opening narrative hook', type: 'textarea', rows: 2, placeholder: 'The question or image that pulls the audience in.' },
        { key: 'world.history', label: 'World history', type: 'textarea', rows: 3, group: 'World Background', placeholder: 'Founding myths, wars, eras...' },
        { key: 'world.society', label: 'Society & culture', type: 'textarea', rows: 2, group: 'World Background', placeholder: 'Classes, customs, beliefs...' },
        { key: 'world.politics', label: 'Political conditions', type: 'textarea', rows: 2, group: 'World Background', placeholder: 'Power structures and factions...' },
        { key: 'world.economy', label: 'Economic conditions', type: 'textarea', rows: 2, group: 'World Background', placeholder: 'Trade, scarcity, labor...' },
        { key: 'world.technology', label: 'Technology / magic', type: 'textarea', rows: 2, group: 'World Background', placeholder: 'Systems, limits, costs...' },
        { key: 'world.events', label: 'Important historical events', type: 'textarea', rows: 2, group: 'World Background', placeholder: 'Events that still shape the present.' },
        { key: 'world.rules', label: 'Existing world rules', type: 'textarea', rows: 2, group: 'World Background', placeholder: 'What is possible or forbidden.' },
        { key: 'story.precedingEvents', label: 'Events before the story', type: 'textarea', rows: 3, group: 'Story Background', placeholder: 'What happened just before page one.' },
        { key: 'story.relationships', label: 'Historical relationships', type: 'textarea', rows: 2, group: 'Story Background', placeholder: 'Old bonds, debts, rivalries.' },
        { key: 'story.pastConflicts', label: 'Previous conflicts', type: 'textarea', rows: 2, group: 'Story Background', placeholder: 'Wounds that never fully healed.' },
        { key: 'story.incidents', label: 'Important past incidents', type: 'textarea', rows: 2, group: 'Story Background', placeholder: 'Specific events characters remember.' },
        { key: 'story.secrets', label: 'Secrets', type: 'textarea', rows: 2, group: 'Story Background', placeholder: 'Hidden truths and who knows them.' },
        { key: 'story.unresolved', label: 'Unresolved events', type: 'textarea', rows: 2, group: 'Story Background', placeholder: 'Open threads that can return.' },
        { key: 'story.circumstances', label: 'Current circumstances', type: 'textarea', rows: 2, group: 'Story Background', placeholder: 'How the past created the present pressure.' },
    ],
    castplot: [],
    bible: [],
}

export const BIBLE_FIELDS = [
    { key: 'storyOverview', label: '1. Story overview', type: 'textarea', rows: 3 },
    { key: 'corePremise', label: '2. Core premise', type: 'textarea', rows: 3 },
    { key: 'worldLore', label: '3. World lore', type: 'textarea', rows: 4 },
    { key: 'historicalBackground', label: '4. Historical background', type: 'textarea', rows: 4 },
    { key: 'narrativeStructure', label: '7. Narrative structure', type: 'textarea', rows: 3 },
    { key: 'mainPlot', label: '8. Main plot', type: 'textarea', rows: 4 },
    { key: 'secondaryPlots', label: '9. Secondary plots', type: 'list', rows: 4 },
    { key: 'ensembleArcs', label: '9b. Ensemble arcs', type: 'list', rows: 4 },
    { key: 'openingScenario', label: '10. Opening scenario', type: 'textarea', rows: 4 },
    { key: 'roleplayInstructions', label: '11. Roleplay instructions', type: 'textarea', rows: 4 },
]

const LEGACY_PLOT_LISTS = [
    ['Secondary arcs', 'secondaryArcs'], ['Major events', 'majorEvents'],
    ['Character arcs', 'characterArcs'], ['Conflicts', 'conflicts'],
    ['Turning points', 'turningPoints'], ['Hooks', 'hooks'],
    ['Directions', 'directions'], ['Ensemble arcs', 'ensembleArcs'],
    ['Parallel storylines', 'parallelStorylines'], ['Converging points', 'convergingPoints'],
]

function str(value) {
    return String(value ?? '').trim()
}

function asList(value) {
    if (Array.isArray(value)) {
        return value.map((item) => {
            if (typeof item === 'string') return item.trim()
            if (item && typeof item === 'object') {
                if (item.name && (item.arc || item.description)) return `${str(item.name)}: ${str(item.arc || item.description)}`
                return str(item.text || item.summary || item.title || item.name)
            }
            return ''
        }).filter(Boolean)
    }
    if (typeof value === 'string' && value.trim()) {
        return value.split(/\n+/).map((s) => s.trim()).filter(Boolean)
    }
    return []
}

function emptyOpeningWorldStory() {
    return {
        world: { history: '', society: '', politics: '', economy: '', technology: '', events: '', rules: '' },
        story: { precedingEvents: '', relationships: '', pastConflicts: '', incidents: '', secrets: '', unresolved: '', circumstances: '' },
    }
}

function emptyCastPlot() {
    // castplot menyimpan cast (normalizeCast) + field plot sebagai sub-objek
    // agar narasi plot tidak tercampur ke field cast. Bentuk kanonik:
    // { characters, relationships, factions, scenes, plotSetup: {...} }.
    return { ...emptyCast(), plotSetup: { structure: '', mainArc: '', details: '' } }
}

export function emptyStageData(id) {
    const canonical = canonicalStageId(id)
    if (canonical === 'opening') {
        const base = {}
        for (const field of STAGE_FIELDS.opening || []) {
            if (field.key.includes('.')) continue
            base[field.key] = field.type === 'list' ? [] : ''
        }
        return { ...base, ...emptyOpeningWorldStory() }
    }
    if (canonical === 'castplot') return emptyCastPlot()
    const data = {}
    for (const field of STAGE_FIELDS[canonical] || []) {
        if (field.type === 'list') data[field.key] = []
        else data[field.key] = ''
    }
    return data
}

function normalizeOpeningWorldStory(source) {
    const world = source.world && typeof source.world === 'object' ? source.world : {}
    const story = source.story && typeof source.story === 'object' ? source.story : {}
    return {
        world: {
            history: str(world.history), society: str(world.society), politics: str(world.politics),
            economy: str(world.economy), technology: str(world.technology), events: str(world.events), rules: str(world.rules),
        },
        story: {
            precedingEvents: str(story.precedingEvents), relationships: str(story.relationships),
            pastConflicts: str(story.pastConflicts), incidents: str(story.incidents),
            secrets: str(story.secrets), unresolved: str(story.unresolved), circumstances: str(story.circumstances),
        },
    }
}

function normalizePlotSetup(source) {
    const legacyDetails = LEGACY_PLOT_LISTS
        .map(([label, key]) => {
            const items = asList(source[key])
            return items.length ? `${label}: ${items.join('; ')}` : ''
        })
        .filter(Boolean)
        .join('\n')
    return {
        structure: str(source.structure),
        mainArc: str(source.mainArc),
        details: str(source.details) || legacyDetails,
    }
}

export function normalizeStageData(id, input) {
    const canonical = canonicalStageId(id)
    const source = input && typeof input === 'object' ? input : {}
    if (canonical === 'castplot') {
        const cast = normalizeCast(source)
        const setupSource = source.plotSetup && typeof source.plotSetup === 'object'
            ? source.plotSetup
            : source
        return { ...cast, plotSetup: normalizePlotSetup(setupSource) }
    }
    if (canonical === 'opening') {
        const base = {}
        for (const field of STAGE_FIELDS.opening || []) {
            if (field.key.includes('.')) continue
            base[field.key] = field.type === 'list' ? asList(source[field.key]) : str(source[field.key])
        }
        return { ...base, ...normalizeOpeningWorldStory(source) }
    }
    const data = {}
    for (const field of STAGE_FIELDS[canonical] || []) {
        data[field.key] = field.type === 'list' ? asList(source[field.key]) : str(source[field.key])
    }
    return data
}

function mergeValue(base, incoming) {
    if (Array.isArray(base) || Array.isArray(incoming)) {
        const seen = new Set()
        const out = []
        for (const item of [...(Array.isArray(base) ? base : []), ...(Array.isArray(incoming) ? incoming : [])]) {
            const key = typeof item === 'string' ? item : JSON.stringify(item)
            if (!seen.has(key)) {
                seen.add(key)
                out.push(item)
            }
        }
        return out
    }
    if (base && typeof base === 'object' && incoming && typeof incoming === 'object') {
        const out = {}
        for (const key of new Set([...Object.keys(base), ...Object.keys(incoming)])) {
            out[key] = mergeValue(base[key], incoming[key])
        }
        return out
    }
    if (typeof base === 'string' && base.trim()) return base
    return incoming ?? base ?? ''
}

export function mergeStageData(id, base, incoming) {
    const canonical = canonicalStageId(id)
    const a = normalizeStageData(id, base)
    const b = normalizeStageData(id, incoming)
    if (canonical === 'castplot') {
        return { ...mergeCast(a, b), plotSetup: mergeValue(a.plotSetup, b.plotSetup) }
    }
    return mergeValue(a, b)
}

export function emptyBible() {
    const bible = {}
    for (const field of BIBLE_FIELDS) bible[field.key] = field.type === 'list' ? [] : ''
    bible.characters = []
    bible.relationships = []
    bible.factions = []
    bible.scenes = []
    return bible
}

/** @returns {any} */
export function normalizeBible(input) {
    const source = input && typeof input === 'object' ? input : {}
    const bible = emptyBible()
    for (const field of BIBLE_FIELDS) {
        bible[field.key] = field.type === 'list' ? asList(source[field.key]) : str(source[field.key])
    }
    const cast = normalizeCast(source)
    bible.characters = cast.characters.filter((character) => character.name)
    bible.relationships = cast.relationships
    bible.factions = cast.factions
    bible.scenes = cast.scenes
    bible.ensembleArcs = asList(source.ensembleArcs || source.ensemble_arcs)
    return bible
}

/**
 * Petakan field Story Bible ke field dokumen plot.
 * Story Bible adalah sumber kanonik untuk description/episode/about; draft plot
 * hanya dipakai sebagai fallback supaya edit lama tidak hilang saat Bible kosong.
 * @param {any} bibleInput
 * @param {any} draftInput
 */
export function plotFieldsFromBible(bibleInput, draftInput = {}) {
    return buildPlotFromBible(bibleInput, { draft: draftInput })
}

/**
 * SATU-SATUNYA pemetaan bible → plot (kanonik st-core).
 * Dipakai server (derivePlot saat AI menyusun Bible) dan frontend
 * (plotFieldsFromBible saat menyimpan draft + fallback tanpa AI).
 * Mengembalikan field plot + characters dalam satu objek.
 *
 * Konteks diterima dalam dua bentuk agar kompatibel pemanggil lama:
 * - { draft }          → draft adalah dokumen plot saat ini (frontend sync)
 * - { description, core, beginning, cast|characters } → data stage terpisah (server architect)
 *
 * @param {any} bibleInput
 * @param {object} [context]
 * @returns {{title:string, description:string, setting:string, narrator:string,
 *            openingLine:string, episode:string, about:string, tags:string,
 *            category:string, characters:object[]}}
 */
export function buildPlotFromBible(bibleInput, context = {}) {
    const bible = bibleInput && typeof bibleInput === 'object' ? bibleInput : {}
    const ctx = context && typeof context === 'object' ? context : {}
    const draft = ctx.draft && typeof ctx.draft === 'object' ? ctx.draft : {}

    // Sumber data stage (bentuk architect) vs draft plot (bentuk frontend).
    // Bentuk baru (4 stage) didahulukan; bentuk lama (6 stage) tetap dibaca
    // agar draft lama, test lama, dan panggilan server lama tidak pecah.
    const premiseCtx = ctx.premise && typeof ctx.premise === 'object' ? ctx.premise : {}
    const openingCtx = ctx.opening && typeof ctx.opening === 'object' ? ctx.opening : {}
    const castplotCtx = ctx.castplot && typeof ctx.castplot === 'object' ? ctx.castplot : {}
    const hasPremiseField = Object.keys(premiseCtx).length > 0
    const hasOpeningField = Object.keys(openingCtx).length > 0
    const description = hasPremiseField
        ? premiseCtx
        : (ctx.description && typeof ctx.description === 'object' ? ctx.description : draft)
    const core = hasPremiseField
        ? premiseCtx
        : (ctx.core && typeof ctx.core === 'object' ? ctx.core : {})
    const beginning = hasOpeningField
        ? openingCtx
        : (ctx.beginning && typeof ctx.beginning === 'object' ? ctx.beginning : {})
    const castCtx = Object.keys(castplotCtx).length ? castplotCtx : (ctx.cast && typeof ctx.cast === 'object' ? ctx.cast : null)
    const castSource = castCtx && Array.isArray(castCtx.characters) ? castCtx.characters : []
    const stageCharacters = castSource.length
        ? castSource
        : Array.isArray(ctx.characters)
            ? ctx.characters
            : Array.isArray(ctx.characters?.characters)
                ? ctx.characters.characters
                : []

    const derivedAbout = [str(bible.worldLore), str(bible.historicalBackground), str(bible.corePremise || core.premise)]
        .filter(Boolean)
        .join('\n\n')
    const tagsSource = Array.isArray(draft.tags)
        ? draft.tags.join(', ')
        : str(draft.tags) || [str(description.genre), str(description.subgenre), str(description.atmosphere)].filter(Boolean).join(', ')

    const title = (
        str(draft.title)
        || str(bible.storyOverview).split(/[.!?]\s/)[0]
        || str(description.concept)
        || 'Untitled Story'
    ).trim().slice(0, 80)

    // Characters: konteks stage menang; bila kosong pakai cast dari bible;
    // bila tetap kosong pakai characters dari draft.
    const bibleCharacters = Array.isArray(bible.characters) ? bible.characters : []
    const draftCharacters = Array.isArray(draft.characters) ? draft.characters : []
    const characterSource = stageCharacters.length ? stageCharacters : (bibleCharacters.length ? bibleCharacters : draftCharacters)
    const characters = characterSource.map((c) => ({
        id: str(c.id),
        name: str(c.name),
        role: str(c.role),
        status: str(c.status || c.currentStatus || 'active'),
        description: str(c.description || c.personality).slice(0, 1200),
        ...(c.avatar ? { avatar: str(c.avatar) } : {}),
        ...(c.images !== undefined ? { images: Number(c.images) || 0 } : {}),
    })).filter((c) => c.name)

    return {
        title,
        description: (str(bible.corePremise) || str(core.premise) || str(description.concept) || str(draft.description)).slice(0, 600),
        setting: str(description.setting || draft.setting).slice(0, 300),
        narrator: str(description.narrativeStyle || draft.narrator).slice(0, 600),
        openingLine: str(beginning.hook || draft.openingLine).slice(0, 400),
        episode: (str(bible.openingScenario) || str(beginning.openingSituation) || str(draft.episode)).slice(0, 2400),
        about: (derivedAbout || str(draft.about)).slice(0, 2400),
        tags: tagsSource.slice(0, 200),
        category: ['Featured', 'Story Chat', 'Visual Novel'].includes(str(draft.category))
            ? str(draft.category)
            : 'Story Chat',
        characters,
    }
}

/**
 * Susun Story Bible sintetis dari data stage yang sudah disetujui user
 * (fallback tanpa AI). Kanonik st-core — frontend tidak lagi merakit
 * bible sendiri dari state.
 *
 * @param {object} stagesData - { premise, opening, castplot } (baru) atau
 *   { description, core, beginning, backstory, characters, plot } (lama)
 * @returns {any} bible ternormalisasi
 */
export function buildSyntheticBible(stagesData = {}) {
    // Bentuk baru (4 stage) didahulukan; bentuk lama tetap sebagai fallback.
    const premise = stagesData.premise && typeof stagesData.premise === 'object' ? stagesData.premise : {}
    const opening = stagesData.opening && typeof stagesData.opening === 'object' ? stagesData.opening : {}
    const castplot = stagesData.castplot && typeof stagesData.castplot === 'object' ? stagesData.castplot : {}
    const description = premise.concept !== undefined || premise.genre !== undefined
        ? premise
        : (stagesData.description && typeof stagesData.description === 'object' ? stagesData.description : {})
    const core = premise.premise !== undefined || premise.mainConflict !== undefined
        ? premise
        : (stagesData.core && typeof stagesData.core === 'object' ? stagesData.core : {})
    const beginning = opening.openingSituation !== undefined || opening.hook !== undefined
        ? opening
        : (stagesData.beginning && typeof stagesData.beginning === 'object' ? stagesData.beginning : {})
    const backstory = opening.world || opening.story
        ? opening
        : (stagesData.backstory && typeof stagesData.backstory === 'object' ? stagesData.backstory : { world: {}, story: {} })
    const cast = Object.keys(castplot).length
        ? castplot
        : (stagesData.characters && typeof stagesData.characters === 'object' ? stagesData.characters : {})
    const plotStage = castplot.plotSetup && typeof castplot.plotSetup === 'object'
        ? castplot.plotSetup
        : (stagesData.plot && typeof stagesData.plot === 'object' ? stagesData.plot : {})

    return normalizeBible({
        storyOverview: str(description.concept) || str(core.premise) || 'Ringkasan belum diisi.',
        corePremise: str(core.premise) || str(description.concept),
        worldLore: [backstory.world?.history, backstory.world?.society, backstory.world?.rules].filter(Boolean).join('\n\n'),
        historicalBackground: [backstory.story?.precedingEvents, backstory.story?.pastConflicts, backstory.story?.secrets].filter(Boolean).join('\n\n'),
        characters: Array.isArray(cast.characters) ? cast.characters : [],
        relationships: Array.isArray(cast.relationships) ? cast.relationships : [],
        factions: Array.isArray(cast.factions) ? cast.factions : [],
        scenes: Array.isArray(cast.scenes) ? cast.scenes : [],
        ensembleArcs: plotStage.details ? [str(plotStage.details).slice(0, 400)] : [],
        narrativeStructure: str(plotStage.structure),
        mainPlot: str(plotStage.mainArc),
        secondaryPlots: [],
        openingScenario: str(beginning.openingSituation) || str(beginning.hook),
        roleplayInstructions: 'Jalankan cerita sesuai konteks; setiap karakter hanya tahu informasi yang pernah ia peroleh, dan karakter off-screen tetap menjalankan agenda sendiri.',
    })
}
