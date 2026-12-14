// Prompt builder untuk Story Architect (per stage/action).
// Memakai skema dari story-architect-schemas.js + context manager.

import { buildChatPrompt } from './prompt-builder.js'
import { countMessages, countText, resolveBudget } from './context-manager.js'
import { STORY_STAGES, canonicalStageId } from './story-stages.js'
import {
    ACTION_MAX_TOKENS,
    BIBLE_SCHEMA,
    CAST_SCHEMAS,
    COMMON_RULES,
    REWRITE_SCHEMA,
    STAGE_SCHEMA,
    SUGGESTION_SCHEMA,
} from './story-architect-schemas.js'

export { ACTION_MAX_TOKENS } from './story-architect-schemas.js'

export function stageById(id) {
    const canonical = canonicalStageId(id)
    return STORY_STAGES.find((stage) => stage.id === canonical) || STORY_STAGES[0]
}

export function isCastStage(stageId) {
    return canonicalStageId(stageId) === 'castplot'
}

export function castRules(substage = 'ensemble') {
    if (substage === 'character') return ['Each suggestion payload must contain exactly ONE character with name, role, status, and ONE description field covering personality, background, motivation, goals, fears, secrets, speech style, and knowledge. Keep the description <= 120 words.']
    if (substage === 'relationship') return ['Each suggestion payload must contain exactly ONE directional relationship. sourceId/targetId must reference existing character names or ids. Never assume a relationship is mutual.']
    if (substage === 'faction') return ['Each suggestion payload must contain exactly ONE faction. leadership/members must reference existing characters.']
    if (substage === 'scene') return ['Each suggestion payload must contain exactly ONE scene blueprint. presentIds/absentIds/activeIds must reference existing characters.']
    return ['Each suggestion is one coherent ensemble option: 2-4 characters (name/role/status/one description), 3-6 relationships, 1-2 factions, 0-2 scenes. Use consistent character names/ids across every array.']
}

export function schemaFor(stage, substage) {
    if (isCastStage(stage.id)) {
        // Castplot ensemble memakai skema gabungan cast+plotSetup; falsi
        // substage fokus tetap memakai skema cast lama agar payload ramping.
        if (substage && substage !== 'ensemble') return CAST_SCHEMAS[substage] || CAST_SCHEMAS.ensemble
        return STAGE_SCHEMA.castplot
    }
    return STAGE_SCHEMA[stage.id]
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
            'Output schema: {"summary":"...","issues":[{"severity":"low|medium|high","stage":"premise|opening|castplot","problem":"...","recommendation":"..."}]}',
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
        const rules = isCastStage(stage.id) ? castRules(substage)
            : [
                ...(stage.id === 'opening' ? ['Keep every opening/world/story field <= 30 words; do not invent unnecessary lore.'] : []),
                ...(stage.id === 'premise' ? ['Keep every field <= 30 words.'] : []),
            ]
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
    if (isCastStage(stage.id)) {
        stageRules.push(...castRules(substage))
        stageRules.push('Also fill plotSetup: keep structure/mainArc short; put secondary arcs, major events, character arcs, conflicts, turning points, hooks, directions, ensemble/parallel/converging points into one details field (<= 160 words).')
    }
    if (stage.id === 'opening') stageRules.push('Keep every opening/world/story field <= 30 words and do not invent unnecessary lore.')
    if (stage.id === 'premise') stageRules.push('Keep every field <= 30 words.')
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

export function prune(value) {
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

export function clampTextToTokens(text, maxTokens) {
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

export function shortenStrings(value, maxLen) {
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

export function compactCast(cast) {
    if (!cast || typeof cast !== 'object') return cast
    const compact = {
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
    // Castplot membawa plotSetup bersama cast — pertahankan ringkasnya.
    if (cast.plotSetup && typeof cast.plotSetup === 'object') {
        compact.plotSetup = { structure: cast.plotSetup.structure, mainArc: cast.plotSetup.mainArc }
    }
    return compact
}

export function compactContext(context, maxTokens) {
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
            premise: work.premise,
            opening: work.opening,
            description: work.description,
            core: work.core,
            beginning: work.beginning,
            characters: (work.characters || []).slice(0, 8),
            cast: work.cast ? compactCast(work.cast) : undefined,
            castplot: work.castplot ? compactCast(work.castplot) : undefined,
        }) || {},
        compacted: true,
    }
}

export function buildArchitectPrompt(input = {}) {
    const {
        action = 'suggest',
        stage = 'premise',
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
