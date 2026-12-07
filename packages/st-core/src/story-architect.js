// =========================================================
// Story Architect - prompt per stage, parsing, salvaging, Story Bible.
// Memakai prompt engine (buildChatPrompt) + context manager.
// Lisensi turunan: AGPL-3.0.
// =========================================================

import { buildChatPrompt } from './prompt-builder.js'
import { countMessages, countText, resolveBudget } from './context-manager.js'
import { mergeCast, normalizeCast } from './story-cast.js'
import {
    STORY_STAGES,
    emptyStageData,
    normalizeBible,
    normalizeStageData,
} from './story-stages.js'

const SUGGESTION_SCHEMA = '{"suggestions":[{"title":"...","description":"...","why":"...","implications":"...","payload":{...}}]}'

const CHARACTER_SCHEMA = '{"characters":[{"id":"","name":"","role":"","status":"active","description":""}]}'
const RELATIONSHIP_SCHEMA = '{"relationships":[{"sourceId":"","targetId":"","type":"","history":"","status":"","emotionalDynamics":"","mutualFeelings":"","hiddenFeelings":"","sharedSecrets":"","conflicts":"","development":""}]}'
const FACTION_SCHEMA = '{"factions":[{"id":"","name":"","description":"","objectives":"","leadership":"","members":[""],"hierarchy":"","resources":"","alliances":[""],"rivalries":[""],"internalConflicts":""}]}'
const SCENE_SCHEMA = '{"scenes":[{"title":"","location":"","presentIds":[""],"absentIds":[""],"activeIds":[""],"events":"","context":"","entryConditions":"","exitConditions":""}]}'
const CAST_SCHEMA = '{"characters":[{"name":"","role":"","status":"active","description":""}],"relationships":[{"sourceId":"","targetId":"","type":"","status":"","mutualFeelings":"","hiddenFeelings":"","development":""}],"factions":[{"name":"","description":"","objectives":"","leadership":"","members":[""]}],"scenes":[{"title":"","location":"","presentIds":[""],"absentIds":[""],"events":""}]}'

const CAST_SCHEMAS = {
    character: CHARACTER_SCHEMA,
    relationship: RELATIONSHIP_SCHEMA,
    faction: FACTION_SCHEMA,
    scene: SCENE_SCHEMA,
    ensemble: CAST_SCHEMA,
}

const STAGE_SCHEMA = {
    description: '{"genre":"","subgenre":"","setting":"","timePeriod":"","atmosphere":"","narrativeStyle":"","concept":"","direction":""}',
    core: '{"premise":"","mainConflict":"","theme":"","narrativeDirection":"","stakes":"","dramaticQuestion":""}',
    beginning: '{"openingSituation":"","initialCircumstances":"","incitingIncident":"","firstEncounter":"","firstConflict":"","hook":""}',
    backstory: '{"world":{"history":"","society":"","politics":"","economy":"","technology":"","events":"","rules":""},"story":{"precedingEvents":"","relationships":"","pastConflicts":"","incidents":"","secrets":"","unresolved":"","circumstances":""}}',
    characters: CAST_SCHEMA,
    plot: '{"structure":"","mainArc":"","details":""}',
}

const BIBLE_SCHEMA = '{"bible":{"storyOverview":"","corePremise":"","worldLore":"","historicalBackground":"","characters":[{"name":"","role":"","status":"active","description":""}],"relationships":[{"sourceId":"","targetId":"","type":"","status":"","mutualFeelings":"","hiddenFeelings":"","development":""}],"factions":[{"id":"","name":"","description":"","objectives":"","leadership":"","members":[""]}],"scenes":[{"title":"","location":"","presentIds":[""],"absentIds":[""],"events":""}],"ensembleArcs":[""],"narrativeStructure":"","mainPlot":"","secondaryPlots":[""],"openingScenario":"","roleplayInstructions":""},"plot":{"title":"","description":"","setting":"","narrator":"","openingLine":"","episode":"","about":"","tags":[""],"category":"Story Chat","characters":[{"name":"","role":"","status":"active","description":""}]}}'

const REWRITE_SCHEMA = '{"description":"","about":"","episode":"","narrator":"","notes":""}'

const COMMON_RULES = [
    'You are a Narrative Architect collaborating with the user on a roleplay story.',
    'The user is the director: you propose, the user decides. Never overwrite approved content.',
    'Maintain consistency with the approved story context.',
    'If context.userPersona is present, treat it as the user\'s character sheet: use it to decide what fits them, but do not invent details beyond it.',
    'Write in the same language the user uses in their custom direction or approved context: Indonesian if the user writes Indonesian, otherwise plain English. Keep proper nouns as-is.',
    'Use plain, concrete, modern language. Avoid poetic imagery, metaphors, cryptic fragments, ellipses for drama, and cinematic transitions such as "fade to black", "cut to black", or "scene fades in".',
    'Write like a clear story design document, not a novel. No atmospheric prose and no camera directions.',
    'State concrete facts: who, what, where, why, and what changes. Keep sentences direct and readable.',
    'Return ONLY valid JSON. No markdown fences and no prose outside the JSON.',
    'Be concise so the JSON always finishes within the output budget.',
].join(' ')

export const ACTION_MAX_TOKENS = {
    suggest: 2600,
    custom: 2600,
    review: 3000,
    bible: 4200,
    rewrite: 3000,
}

function stageById(id) {
    return STORY_STAGES.find((stage) => stage.id === id) || STORY_STAGES[0]
}

function castRules(substage = 'ensemble') {
    if (substage === 'character') return ['Each suggestion payload must contain exactly ONE character with name, role, status, and ONE description field covering personality, background, motivation, goals, fears, secrets, speech style, and knowledge. Keep the description <= 120 words.']
    if (substage === 'relationship') return ['Each suggestion payload must contain exactly ONE directional relationship. sourceId/targetId must reference existing character names or ids. Never assume a relationship is mutual.']
    if (substage === 'faction') return ['Each suggestion payload must contain exactly ONE faction. leadership/members must reference existing characters.']
    if (substage === 'scene') return ['Each suggestion payload must contain exactly ONE scene blueprint. presentIds/absentIds/activeIds must reference existing characters.']
    return ['Each suggestion is one coherent ensemble option: 2-4 characters (name/role/status/one description), 3-6 relationships, 1-2 factions, 0-2 scenes. Use consistent character names/ids across every array.']
}

function schemaFor(stage, substage) {
    return stage.id === 'characters'
        ? CAST_SCHEMAS[substage] || CAST_SCHEMAS.ensemble
        : STAGE_SCHEMA[stage.id]
}

function systemPrompt(action, stage, substage = 'ensemble') {
    if (action === 'rewrite') {
        return [
            COMMON_RULES,
            'Rewrite the supplied story fields in plain, concrete, modern language.',
            'Preserve every concrete fact: names, places, relationships, chronology, causes, and consequences.',
            'Remove poetic imagery, metaphors, cryptic fragments, ellipses used for drama, and cinematic transitions such as "fade to black".',
            'Do not add new plot events, characters, or lore. Do not shorten away important information.',
            'Return the same fields. about/episode may be up to 900 words each; narrator/description up to 120 words.',
            `Output schema: ${REWRITE_SCHEMA}`,
            'notes is one short sentence describing what changed.',
        ].join('\n')
    }
    if (action === 'review') {
        return [
            COMMON_RULES,
            'Act as a consistency reviewer. Do not rewrite the story.',
            'Find contradictions between stages, inconsistent character motivations, conflicting history, logic gaps, character knowledge inconsistencies, plot holes, and mismatches between the opening and the narrative direction.',
            'Output schema: {"summary":"...","issues":[{"severity":"low|medium|high","stage":"description|core|beginning|backstory|characters|plot","problem":"...","recommendation":"..."}]}',
            'Return at most 8 issues. If none, return {"summary":"No major issues found.","issues":[]}.',
        ].join('\n')
    }
    if (action === 'bible') {
        return [
            COMMON_RULES,
            'Compile a complete Story Bible from the approved story context.',
            `Output schema: ${BIBLE_SCHEMA}`,
            'storyOverview/corePremise/worldLore/historicalBackground/narrativeStructure/mainPlot/openingScenario/roleplayInstructions are strings.',
            'Keep each section <= 90 words. secondaryPlots/ensembleArcs max 4 items (<= 20 words each).',
            'Prefer the approved cast and relationships from the context. Add only missing links; never contradict approved personalities, knowledge boundaries, or directional relationships.',
            'characters max 12, relationships max 16, factions max 6, scenes max 6. Keep each character description <= 120 words; other fields <= 20 words.',
            'plot is the concrete plot document used by the app. Keep it concise and consistent with the bible.',
            'roleplayInstructions must tell the narrator how to run the story, including tone, pacing, boundaries, and how to use the whole cast autonomously. Write it as direct operational instructions, not prose poetry.',
        ].join('\n')
    }
    if (action === 'custom') {
        const schema = schemaFor(stage, substage)
        const rules = stage.id === 'characters' ? castRules(substage) : []
        return [
            COMMON_RULES,
            `Current stage: ${stage.title} (${stage.subtitle}). Focus: ${substage}.`,
            'The user supplied their own direction. Interpret it and produce the complete data.',
            'You may improve wording and fill gaps, but keep the user intent and do not add unrelated lore.',
            `Output schema: {"data":${schema},"notes":"..."}`,
            'notes is one short sentence explaining what you changed or assumed.',
            ...rules,
        ].join('\n')
    }
    const schema = schemaFor(stage, substage)
    const stageRules = []
    if (stage.id === 'characters') stageRules.push(...castRules(substage))
    if (stage.id === 'plot') stageRules.push('Keep structure/mainArc short; put secondary arcs, major events, character arcs, conflicts, turning points, hooks, directions, ensemble/parallel/converging points into one details field (<= 160 words).')
    if (stage.id === 'backstory') stageRules.push('Keep every field <= 30 words and do not invent unnecessary lore.')
    if (stage.id === 'description' || stage.id === 'core' || stage.id === 'beginning') stageRules.push('Keep every field <= 30 words.')
    return [
        COMMON_RULES,
        `Current stage: ${stage.title} (${stage.subtitle}). Focus: ${substage}.`,
        `Propose 3-4 distinct options. Each option must be meaningfully different from the others.`,
        `Output schema: ${SUGGESTION_SCHEMA}`,
        `payload must follow this stage schema exactly: ${schema}`,
        'Keep title <= 8 words, description <= 45 words, why <= 30 words, implications <= 30 words.',
        ...stageRules,
        'Do not copy the approved context verbatim. Only add details that serve this stage.',
    ].join('\n')
}

function taskText(action, stage, input, count, substage = 'ensemble') {
    if (action === 'rewrite') {
        return [
            'Rewrite these existing fields in plain language. Keep the language of the input.',
            input || '(no fields supplied)',
        ].join('\n')
    }
    if (action === 'review') return 'Review the approved story context for contradictions, knowledge leaks, and logical gaps.'
    if (action === 'bible') return 'Compile the final Story Bible and the concrete plot document.'
    if (action === 'custom') {
        return [
            `Stage: ${stage.title}. Focus: ${substage}.`,
            'User direction:',
            input || '(no custom direction given)',
            'Turn this into the complete data.',
        ].join('\n')
    }
    return [
        `Stage: ${stage.title}. Focus: ${substage}.`,
        `Propose ${count} options.`,
        input ? `Extra user direction: ${input}` : '',
    ].filter(Boolean).join('\n')
}

function prune(value) {
    if (Array.isArray(value)) {
        return value.map(prune).filter((item) => item !== undefined && item !== '')
    }
    if (value && typeof value === 'object') {
        const out = {}
        for (const [key, item] of Object.entries(value)) {
            const cleaned = prune(item)
            if (cleaned !== undefined && cleaned !== '' && !(Array.isArray(cleaned) && cleaned.length === 0)) out[key] = cleaned
        }
        return out
    }
    if (typeof value === 'string') return value.trim()
    return value
}

function clampTextToTokens(text, maxTokens) {
    if (!maxTokens || maxTokens <= 0) return text
    if (countText(text) <= maxTokens) return text
    let lo = 0
    let hi = text.length
    while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2)
        if (countText(text.slice(0, mid)) <= maxTokens) lo = mid
        else hi = mid - 1
    }
    return `${text.slice(0, lo)}\n...[context truncated to fit the model budget]`
}

function shortenStrings(value, maxLen) {
    if (Array.isArray(value)) {
        for (let i = 0; i < value.length; i++) value[i] = shortenStrings(value[i], maxLen)
        return value
    }
    if (value && typeof value === 'object') {
        for (const key of Object.keys(value)) value[key] = shortenStrings(value[key], maxLen)
        return value
    }
    if (typeof value === 'string' && value.length > maxLen) return `${value.slice(0, maxLen)}...`
    return value
}

// Ringkas context secara terstruktur (bukan memotong JSON di tengah).
function compactCast(cast) {
    if (!cast || typeof cast !== 'object') return cast
    return {
        characters: (cast.characters || []).map((c) => ({
            id: c.id, name: c.name, role: c.role, status: c.status || c.currentStatus,
            description: c.description || c.personality,
        })),
        relationships: (cast.relationships || []).map((r) => ({
            sourceId: r.sourceId, targetId: r.targetId, type: r.type, status: r.status,
            mutualFeelings: r.mutualFeelings, hiddenFeelings: r.hiddenFeelings, conflicts: r.conflicts,
        })),
        factions: (cast.factions || []).map((f) => ({
            id: f.id, name: f.name, objectives: f.objectives,
            leadership: f.leadership, members: f.members,
        })),
        scenes: (cast.scenes || []).map((s) => ({
            id: s.id, title: s.title, location: s.location,
            presentIds: s.presentIds, absentIds: s.absentIds, events: s.events,
        })),
    }
}

function compactContext(context, maxTokens) {
    const full = prune(context) || {}
    if (!maxTokens || countText(JSON.stringify(full)) <= maxTokens) return { context: full, compacted: false }
    const work = JSON.parse(JSON.stringify(full))
    const fits = () => countText(JSON.stringify(work)) <= maxTokens
    const steps = [
        () => { if (work.cast) work.cast = compactCast(work.cast) },
        () => { if (work.plotSetup) for (const key of ['directions', 'hooks', 'turningPoints', 'conflicts', 'characterArcs', 'majorEvents', 'secondaryArcs', 'ensembleArcs', 'parallelStorylines', 'convergingPoints']) delete work.plotSetup[key] },
        () => { if (work.worldBackground) for (const key of ['politics', 'economy', 'technology', 'events']) delete work.worldBackground[key] },
        () => { if (work.plotSetup) work.plotSetup = { structure: work.plotSetup.structure, mainArc: work.plotSetup.mainArc } },
        () => { if (Array.isArray(work.characters)) work.characters = work.characters.map((c) => ({ name: c.name, role: c.role, status: c.status || c.currentStatus, description: c.description || c.personality })) },
        () => shortenStrings(work, 500),
        () => { if (work.storyBackstory) for (const key of ['pastConflicts', 'incidents', 'relationships', 'circumstances']) delete work.storyBackstory[key] },
        () => shortenStrings(work, 300),
        () => { if (work.cast) work.cast.characters = (work.cast.characters || []).slice(0, 20) },
        () => { if (Array.isArray(work.characters)) work.characters = work.characters.slice(0, 8).map((c) => ({ name: c.name, role: c.role })) },
        () => { delete work.worldBackground },
        () => shortenStrings(work, 160),
        () => { delete work.plotSetup },
        () => { if (Array.isArray(work.characters)) work.characters = work.characters.map((c) => ({ name: c.name })) },
        () => shortenStrings(work, 80),
    ]
    for (const step of steps) {
        step()
        if (fits()) return { context: work, compacted: true }
    }
    return {
        context: prune({
            description: work.description,
            core: work.core,
            beginning: work.beginning,
            characters: (work.characters || []).slice(0, 8),
            cast: work.cast ? compactCast(work.cast) : undefined,
        }) || {},
        compacted: true,
    }
}

/**
 * @param {{
 *  action?: 'suggest'|'custom'|'review'|'bible'|'rewrite',
 *  stage?: string,
 *  substage?: string,
 *  context?: object,
 *  input?: string,
 *  count?: number,
 *  contextSize?: number,
 *  maxTokens?: number,
 *  userName?: string,
 * }} input
 */
export function buildArchitectPrompt(input = {}) {
    const {
        action = 'suggest',
        stage = 'description',
        substage = 'ensemble',
        context = {},
        input: userInput = '',
        count = 3,
        contextSize = 0,
        maxTokens = ACTION_MAX_TOKENS[action] || 2600,
        userName = 'User',
    } = input

    const meta = stageById(stage)
    const system = systemPrompt(action, meta, substage)
    const resolved = resolveBudget({ contextSize, maxTokens })
    const task = taskText(action, meta, userInput, Math.min(Math.max(count, 2), 4), substage)

    const header = `TASK\n${task}`
    const systemTokens = countMessages([{ role: 'system', content: system }])
    const available = resolved.budget > 0
        ? Math.max(32, resolved.budget - systemTokens - 48)
        : 0
    const contextBudget = available > 0 ? Math.max(32, available - countText(header) - 16) : 0
    const compactedResult = contextBudget > 0
        ? compactContext(context, contextBudget)
        : { context: prune(context) || {}, compacted: false }
    const contextJson = JSON.stringify(compactedResult.context)
    const fullUser = `${header}\n\nAPPROVED STORY CONTEXT (JSON)\n${contextJson}`
    const userContent = available > 0 ? clampTextToTokens(fullUser, available) : fullUser

    const built = buildChatPrompt({
        systemPrompt: system,
        chatHistory: [{ role: 'user', content: userContent }],
        contextSize: 0,
        maxTokens,
        macros: { user: userName || 'User', char: '' },
    })

    const contextTokens = countText(userContent)
    return {
        messages: built.messages,
        usage: resolved.contextSize > 0 ? {
            contextSize: resolved.contextSize,
            maxTokens: resolved.maxTokens,
            budget: resolved.budget,
            baseTokens: systemTokens,
            contextTokens,
            usedTokens: systemTokens + contextTokens,
            keptMessages: 2,
            droppedMessages: 0,
            totalMessages: 2,
            compacted: compactedResult.compacted,
        } : null,
    }
}

function str(value) {
    return String(value ?? '').trim()
}

export function parseJsonLoose(text) {
    const source = str(text).replace(/```json/gi, '').replace(/```/g, '').trim()
    try {
        const parsed = JSON.parse(source)
        if (typeof parsed === 'string') {
            try { return JSON.parse(parsed) } catch { return parsed }
        }
        return parsed
    } catch { /* lanjut */ }
    const start = source.indexOf('{')
    const end = source.lastIndexOf('}')
    if (start >= 0 && end > start) {
        try { return JSON.parse(source.slice(start, end + 1)) } catch { /* lanjut */ }
    }
    return null
}

export function repairTruncatedJson(text) {
    const source = str(text).replace(/```json/gi, '').replace(/```/g, '')
    const start = source.indexOf('{')
    if (start < 0) return null
    let body = source.slice(start)
    let inString = false
    let escaped = false
    const stack = []

    for (let i = 0; i < body.length; i++) {
        const ch = body[i]
        if (inString) {
            if (escaped) escaped = false
            else if (ch === '\\') escaped = true
            else if (ch === '"') inString = false
            continue
        }
        if (ch === '"') inString = true
        else if (ch === '{' || ch === '[') stack.push(ch)
        else if (ch === '}' || ch === ']') {
            const top = stack[stack.length - 1]
            if ((ch === '}' && top === '{') || (ch === ']' && top === '[')) stack.pop()
        }
    }

    if (inString) body += '"'
    while (stack.length) body += stack.pop() === '{' ? '}' : ']'
    try { return JSON.parse(body) } catch { return null }
}

export function salvageArrayObjects(text, keys = []) {
    const source = str(text)
    const out = []
    for (const key of keys) {
        const keyIndex = source.indexOf(`"${key}"`)
        if (keyIndex < 0) continue
        const start = source.indexOf('[', keyIndex)
        if (start < 0) continue
        let depth = 0
        let inString = false
        let escaped = false
        let objStart = -1
        for (let i = start; i < source.length; i++) {
            const ch = source[i]
            if (inString) {
                if (escaped) escaped = false
                else if (ch === '\\') escaped = true
                else if (ch === '"') inString = false
                continue
            }
            if (ch === '"') inString = true
            else if (ch === '[' || ch === '{') {
                if (ch === '[' && depth === 0) {
                    depth = 1
                    continue
                }
                if (depth === 1 && ch === '{') objStart = i
                depth++
            } else if (ch === ']' || ch === '}') {
                if (ch === '}' && depth === 2 && objStart >= 0) {
                    const chunk = source.slice(objStart, i + 1)
                    try { out.push(JSON.parse(chunk)) } catch { /* skip */ }
                    objStart = -1
                }
                depth--
                if (depth <= 0) break
            }
        }
        if (out.length) return out
    }
    return out
}

function payloadFromSuggestion(stage, suggestion) {
    if (suggestion?.payload && typeof suggestion.payload === 'object') return normalizeStageData(stage.id, suggestion.payload)
    if (suggestion?.data && typeof suggestion.data === 'object') return normalizeStageData(stage.id, suggestion.data)
    if (stage.id === 'characters') return normalizeStageData('characters', suggestion)
    if (stage.id === 'backstory') {
        return normalizeStageData('backstory', { world: suggestion?.world, story: suggestion?.story })
    }
    const base = emptyStageData(stage.id)
    const picked = {}
    for (const key of Object.keys(base)) {
        if (suggestion?.[key] !== undefined) picked[key] = suggestion[key]
    }
    return normalizeStageData(stage.id, picked)
}

function hasValue(value) {
    if (Array.isArray(value)) return value.some(hasValue)
    if (value && typeof value === 'object') return Object.values(value).some(hasValue)
    return str(value).length > 0
}

function normalizeSuggestion(stage, entry, index, substage = '') {
    const suggestion = entry && typeof entry === 'object' ? entry : {}
    const payload = payloadFromSuggestion(stage, suggestion)
    let kind = ''
    if (stage.id === 'characters') {
        const present = [
            payload.characters?.length ? 'character' : '',
            payload.relationships?.length ? 'relationship' : '',
            payload.factions?.length ? 'faction' : '',
            payload.scenes?.length ? 'scene' : '',
        ].filter(Boolean)
        kind = substage || (present.length > 1 ? 'ensemble' : present[0] || 'ensemble')
    }
    return {
        id: `${stage.id}-${str(suggestion.id) || index}`,
        title: str(suggestion.title || suggestion.name) || `${stage.title} option ${index + 1}`,
        description: str(suggestion.description || suggestion.summary || suggestion.logline),
        why: str(suggestion.why || suggestion.fit || suggestion.reason),
        implications: str(suggestion.implications || suggestion.impact || suggestion.tradeoffs),
        hasPayload: hasValue(payload),
        kind,
        payload,
    }
}

function severity(value) {
    const level = str(value).toLowerCase()
    return ['low', 'medium', 'high'].includes(level) ? level : 'medium'
}

function derivePlot(bible, context = {}) {
    const description = context.description || {}
    const core = context.core || {}
    const beginning = context.beginning || {}
    const cast = context.cast && typeof context.cast === 'object' ? context.cast : {}
    const characters = Array.isArray(cast.characters) ? cast.characters
        : Array.isArray(context.characters) ? context.characters
        : Array.isArray(context.characters?.characters) ? context.characters.characters : []

    return {
        title: str(bible.storyOverview).split(/[.!?]\s/)[0].slice(0, 60) || str(description.concept).slice(0, 60) || 'Untitled Story',
        description: str(core.premise || description.concept),
        setting: str(description.setting),
        narrator: str(description.narrativeStyle),
        openingLine: str(beginning.hook),
        episode: str(bible.openingScenario || beginning.openingSituation),
        about: [bible.worldLore, bible.historicalBackground, core.premise].filter(Boolean).join('\n\n'),
        tags: [description.genre, description.subgenre, description.atmosphere].filter(Boolean).join(', '),
        category: 'Story Chat',
        characters: characters.map((c) => ({
            id: str(c.id),
            name: str(c.name),
            role: str(c.role),
            status: str(c.status || c.currentStatus || 'active'),
            description: str(c.description || c.personality).slice(0, 1200),
        })).filter((c) => c.name),
    }
}

function normalizePlot(plot, bible, context = {}) {
    const source = plot && typeof plot === 'object' ? plot : derivePlot(bible, context)
    const allowed = ['Featured', 'Story Chat', 'Visual Novel']
    const category = allowed.includes(source.category) ? source.category : 'Story Chat'
    const tags = Array.isArray(source.tags)
        ? source.tags.map(str).filter(Boolean).join(', ')
        : str(source.tags)
    const chars = bible.characters?.length
        ? bible.characters
        : Array.isArray(source.characters) ? source.characters : []
    return {
        title: str(source.title || 'Untitled Story').slice(0, 80),
        description: str(source.description || bible.corePremise || bible.storyOverview).slice(0, 600),
        setting: str(source.setting).slice(0, 300),
        narrator: str(source.narrator).slice(0, 600),
        openingLine: str(source.openingLine).slice(0, 400),
        episode: str(source.episode || bible.openingScenario).slice(0, 2400),
        about: str(source.about || [bible.worldLore, bible.historicalBackground].filter(Boolean).join('\n\n')).slice(0, 2400),
        tags: tags.slice(0, 200),
        category,
        characters: chars.map((c) => ({
            id: str(c.id).slice(0, 80),
            name: str(c.name).slice(0, 60),
            role: str(c.role).slice(0, 80),
            status: str(c.status || c.currentStatus || 'active').slice(0, 80),
            description: str(c.description || c.personality || c.currentStatus).slice(0, 1200),
        })).filter((c) => c.name),
    }
}

export function parseArchitectOutput(text, { stage = 'description', action = 'suggest', context = {}, substage = '' } = {}) {
    const source = str(text)
    const meta = stageById(stage)
    let data = parseJsonLoose(source)
    let recovered = false
    if (!data) {
        data = repairTruncatedJson(source)
        recovered = Boolean(data)
    }

    if (action === 'suggest') {
        let list = Array.isArray(data?.suggestions) ? data.suggestions
            : Array.isArray(data?.options) ? data.options
            : Array.isArray(data) ? data
            : null
        if (!list) {
            list = salvageArrayObjects(source, ['suggestions', 'options', 'ideas'])
            recovered = recovered || list.length > 0
        }
        if (!list?.length) return null
        const suggestions = list
            .map((entry, index) => normalizeSuggestion(meta, entry, index, substage))
            .filter((s) => s.title || s.description)
            .slice(0, 4)
        if (!suggestions.length) return null
        return { suggestions, recovered }
    }

    if (action === 'custom') {
        if (!data || typeof data !== 'object') return null
        const payload = data.data || data.stage || data.result || data
        return {
            data: normalizeStageData(meta.id, payload),
            notes: str(data.notes || data.note),
            recovered,
        }
    }

    if (action === 'rewrite') {
        if (!data || typeof data !== 'object') return null
        const source = data.data && typeof data.data === 'object' ? data.data : data
        return {
            data: {
                description: str(source.description).slice(0, 600),
                about: str(source.about).slice(0, 6000),
                episode: str(source.episode).slice(0, 6000),
                narrator: str(source.narrator).slice(0, 1200),
            },
            notes: str(data.notes || data.note),
            recovered,
        }
    }

    if (action === 'review') {
        if (!data || typeof data !== 'object') return null
        const issues = (Array.isArray(data.issues) ? data.issues : Array.isArray(data.problems) ? data.problems : [])
            .map((issue) => ({
                severity: severity(issue?.severity),
                stage: ['description', 'core', 'beginning', 'backstory', 'characters', 'plot'].includes(issue?.stage) ? issue.stage : 'plot',
                problem: str(issue?.problem || issue?.issue || issue?.description),
                recommendation: str(issue?.recommendation || issue?.fix || issue?.suggestion),
            }))
            .filter((issue) => issue.problem || issue.recommendation)
            .slice(0, 8)
        return { summary: str(data.summary), issues, recovered }
    }

    const bibleSource = data?.bible || data?.storyBible || data?.story_bible || (data && typeof data === 'object' ? data : null)
    if (!bibleSource) return null
    const bible = normalizeBible(bibleSource)
    const approved = normalizeCast(context.cast || { characters: context.characters || [] })
    const modelCast = normalizeCast(bibleSource)
    const merged = mergeCast(approved, modelCast)
    bible.characters = merged.characters.filter((character) => character.name)
    bible.relationships = merged.relationships
    bible.factions = merged.factions
    bible.scenes = merged.scenes
    const plot = normalizePlot(data?.plot || data?.plotDraft || data?.plot_document, bible, context)
    return { bible, plot, recovered }
}
