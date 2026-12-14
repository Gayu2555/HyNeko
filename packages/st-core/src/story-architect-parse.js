// Parsing + recovery output LLM untuk Story Architect.
// Memakai normalizer stage/cast dari story-stages.js & story-cast.js.
// Pemetaan bible→plot KANONIK ada di story-stages.js (buildPlotFromBible);
// derivePlot di bawah HANYA delegasi tipis ke sana.

import { mergeCast, normalizeCast } from './story-cast.js'
import { buildPlotFromBible, canonicalStageId } from './story-stages.js'
import {
    emptyStageData,
    normalizeBible,
    normalizeStageData,
} from './story-stages.js'
import { stageById } from './story-architect-prompt.js'

export function str(value) {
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
    const canonical = canonicalStageId(stage.id)
    if (suggestion?.payload && typeof suggestion.payload === 'object') return normalizeStageData(canonical, suggestion.payload)
    if (suggestion?.data && typeof suggestion.data === 'object') return normalizeStageData(canonical, suggestion.data)
    if (canonical === 'castplot') return normalizeStageData('castplot', suggestion)
    if (canonical === 'opening') {
        return normalizeStageData('opening', {
            ...suggestion,
            world: suggestion?.world,
            story: suggestion?.story,
        })
    }
    const base = emptyStageData(canonical)
    const picked = {}
    for (const key of Object.keys(base)) {
        if (suggestion?.[key] !== undefined) picked[key] = suggestion[key]
    }
    return normalizeStageData(canonical, picked)
}

function hasValue(value) {
    if (Array.isArray(value)) return value.some(hasValue)
    if (value && typeof value === 'object') return Object.values(value).some(hasValue)
    return str(value).length > 0
}

function normalizeSuggestion(stage, entry, index, substage = '') {
    const canonical = canonicalStageId(stage.id)
    const suggestion = entry && typeof entry === 'object' ? entry : {}
    const payload = payloadFromSuggestion(stage, suggestion)
    let kind = ''
    if (canonical === 'castplot') {
        const present = [
            payload.characters?.length ? 'character' : '',
            payload.relationships?.length ? 'relationship' : '',
            payload.factions?.length ? 'faction' : '',
            payload.scenes?.length ? 'scene' : '',
        ].filter(Boolean)
        kind = substage || (present.length > 1 ? 'ensemble' : present[0] || 'ensemble')
    }
    return {
        id: `${canonical}-${str(suggestion.id) || index}`,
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

/** Delegasi tipis: pemetaan kanonik bible→plot ada di story-stages.js. */
function derivePlot(bible, context = {}) {
    return buildPlotFromBible(bible, context)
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

export function parseArchitectOutput(text, { stage = 'premise', action = 'suggest', context = {}, substage = '' } = {}) {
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
                stage: ['premise', 'opening', 'castplot'].includes(canonicalStageId(issue?.stage)) ? canonicalStageId(issue?.stage) : 'castplot',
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
    const approvedSource = context.castplot && typeof context.castplot === 'object'
        ? context.castplot
        : (context.cast || { characters: context.characters || [] })
    const approved = normalizeCast(approvedSource)
    const modelCast = normalizeCast(bibleSource)
    const merged = mergeCast(approved, modelCast)
    bible.characters = merged.characters.filter((character) => character.name)
    bible.relationships = merged.relationships
    bible.factions = merged.factions
    bible.scenes = merged.scenes
    const plot = normalizePlot(data?.plot || data?.plotDraft || data?.plot_document, bible, context)
    return { bible, plot, recovered }
}
