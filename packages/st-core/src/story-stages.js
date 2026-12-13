// =========================================================
// Story Architect - metadata stage + bentuk data (dipakai server & UI).
// Tanpa dependensi. Lisensi turunan: AGPL-3.0.
// =========================================================

import { emptyCast, mergeCast, normalizeCast } from './story-cast.js'

export const STORY_STAGES = [
    { id: 'description', title: 'Story Description', subtitle: 'Genre, setting, mood, and overall direction', suggests: true },
    { id: 'core', title: 'Story Core', subtitle: 'Premise, conflict, theme, stakes, and dramatic question', suggests: true },
    { id: 'beginning', title: 'Beginning', subtitle: 'Opening situation, inciting incident, and first hook', suggests: true },
    { id: 'backstory', title: 'Backstory', subtitle: 'World background and events before the story', suggests: true },
    { id: 'characters', title: 'Characters', subtitle: 'Cast that serves the established narrative', suggests: true },
    { id: 'plot', title: 'Plot Setup', subtitle: 'Arcs, conflicts, turning points, and directions', suggests: true },
    { id: 'review', title: 'Consistency Review', subtitle: 'Check contradictions before finalizing', suggests: false },
    { id: 'bible', title: 'Story Bible', subtitle: 'Consolidated foundation for the roleplay', suggests: false },
]

export const SUGGESTION_STAGES = STORY_STAGES.filter((stage) => stage.suggests)

export const STAGE_IDS = STORY_STAGES.map((stage) => stage.id)

export const STAGE_FIELDS = {
    description: [
        { key: 'genre', label: 'Genre', type: 'text', placeholder: 'Dark fantasy, mystery, romance...' },
        { key: 'subgenre', label: 'Subgenre', type: 'text', placeholder: 'Detective noir, political intrigue...' },
        { key: 'setting', label: 'Setting', type: 'text', placeholder: 'Rainy harbor city...' },
        { key: 'timePeriod', label: 'Time period', type: 'text', placeholder: 'Late 19th century...' },
        { key: 'atmosphere', label: 'Atmosphere & mood', type: 'text', placeholder: 'Tense, melancholic, hopeful...' },
        { key: 'narrativeStyle', label: 'Narrative style', type: 'text', placeholder: 'First-person, cinematic, terse...' },
        { key: 'concept', label: 'Story concept', type: 'textarea', rows: 3, placeholder: 'The overall concept in 2-4 sentences.' },
        { key: 'direction', label: 'Storytelling direction', type: 'textarea', rows: 3, placeholder: 'What kind of experience should the story deliver?' },
    ],
    core: [
        { key: 'premise', label: 'Central premise', type: 'textarea', rows: 3, placeholder: 'What is the story fundamentally about?' },
        { key: 'mainConflict', label: 'Main conflict', type: 'textarea', rows: 2, placeholder: 'What force pushes against the protagonist?' },
        { key: 'theme', label: 'Core theme', type: 'text', placeholder: 'Loyalty vs truth...' },
        { key: 'narrativeDirection', label: 'Narrative direction', type: 'textarea', rows: 2, placeholder: 'Where the story is heading emotionally and dramatically.' },
        { key: 'stakes', label: 'Main stakes', type: 'textarea', rows: 2, placeholder: 'What is lost if the protagonist fails?' },
        { key: 'dramaticQuestion', label: 'Central dramatic question', type: 'text', placeholder: 'Can Arun expose the truth without destroying his family?' },
    ],
    beginning: [
        { key: 'openingSituation', label: 'Opening situation', type: 'textarea', rows: 3, placeholder: 'Where and how the story opens.' },
        { key: 'initialCircumstances', label: 'Initial circumstances', type: 'textarea', rows: 2, placeholder: 'The normal state before disruption.' },
        { key: 'incitingIncident', label: 'Inciting incident', type: 'textarea', rows: 2, placeholder: 'The event that breaks the normal state.' },
        { key: 'firstEncounter', label: 'Initial character encounter', type: 'textarea', rows: 2, placeholder: 'How key characters first meet or collide.' },
        { key: 'firstConflict', label: 'First conflict', type: 'textarea', rows: 2, placeholder: 'The first concrete conflict of the story.' },
        { key: 'hook', label: 'Opening narrative hook', type: 'textarea', rows: 2, placeholder: 'The question or image that pulls the audience in.' },
    ],
    backstory: [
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
    characters: [],
    plot: [
        { key: 'structure', label: 'Narrative structure', type: 'text', placeholder: 'Three-act, episodic, mystery loop...' },
        { key: 'mainArc', label: 'Main story arc', type: 'textarea', rows: 4, placeholder: 'The spine of the story from opening to resolution.' },
        { key: 'details', label: 'Plot details', type: 'textarea', rows: 10, placeholder: 'Tulis bebas: secondary arcs, major events, character arcs, conflicts, turning points, hooks, directions, ensemble/parallel storylines...' },
    ],
    review: [],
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

export function emptyStageData(id) {
    if (id === 'backstory') {
        return {
            world: { history: '', society: '', politics: '', economy: '', technology: '', events: '', rules: '' },
            story: { precedingEvents: '', relationships: '', pastConflicts: '', incidents: '', secrets: '', unresolved: '', circumstances: '' },
        }
    }
    if (id === 'characters') return emptyCast()
    if (id === 'plot') return { structure: '', mainArc: '', details: '' }
    const data = {}
    for (const field of STAGE_FIELDS[id] || []) {
        if (field.type === 'list') data[field.key] = []
        else data[field.key] = ''
    }
    return data
}

export function normalizeStageData(id, input) {
    const source = input && typeof input === 'object' ? input : {}
    if (id === 'characters') return normalizeCast(source)
    if (id === 'backstory') {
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
    if (id === 'plot') {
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
    const data = {}
    for (const field of STAGE_FIELDS[id] || []) {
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
    const a = normalizeStageData(id, base)
    const b = normalizeStageData(id, incoming)
    if (id === 'characters') return mergeCast(a, b)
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
    const description = ctx.description && typeof ctx.description === 'object' ? ctx.description : draft
    const core = ctx.core && typeof ctx.core === 'object' ? ctx.core : {}
    const beginning = ctx.beginning && typeof ctx.beginning === 'object' ? ctx.beginning : {}
    const castSource = ctx.cast && typeof ctx.cast === 'object'
        ? (Array.isArray(ctx.cast.characters) ? ctx.cast.characters : [])
        : []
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
 * @param {object} stagesData - { description, core, beginning, backstory, characters, plot }
 * @returns {any} bible ternormalisasi
 */
export function buildSyntheticBible(stagesData = {}) {
    const description = stagesData.description && typeof stagesData.description === 'object' ? stagesData.description : {}
    const core = stagesData.core && typeof stagesData.core === 'object' ? stagesData.core : {}
    const beginning = stagesData.beginning && typeof stagesData.beginning === 'object' ? stagesData.beginning : {}
    const backstory = stagesData.backstory && typeof stagesData.backstory === 'object' ? stagesData.backstory : { world: {}, story: {} }
    const cast = stagesData.characters && typeof stagesData.characters === 'object' ? stagesData.characters : {}
    const plotStage = stagesData.plot && typeof stagesData.plot === 'object' ? stagesData.plot : {}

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
