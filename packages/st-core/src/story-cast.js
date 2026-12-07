// =========================================================
// Story Cast - multi-character network: characters, relationships,
// factions, and scene participation. Tanpa dependensi.
// Lisensi turunan: AGPL-3.0.
// =========================================================

export const CAST_TABS = [
    { id: 'characters', label: 'Characters' },
    { id: 'relationships', label: 'Relationships' },
    { id: 'factions', label: 'Factions' },
    { id: 'scenes', label: 'Scenes' },
]

export const CHAR_FIELDS = ['name', 'role', 'status', 'description', 'avatar']

const LEGACY_CHAR_FIELDS = [
    ['Appearance', 'appearance'], ['Personality', 'personality'], ['Background', 'background'],
    ['Motivation', 'motivation'], ['Goals', 'goals'], ['Fears', 'fears'],
    ['Strengths', 'strengths'], ['Weaknesses', 'weaknesses'], ['Relationships', 'relationships'],
    ['Secrets', 'secrets'], ['Speech style', 'speechStyle'], ['Behavioral traits', 'behavioralTraits'],
    ['Current status', 'currentStatus'], ['Arc', 'arc'], ['Priorities', 'priorities'],
    ['Tendencies', 'tendencies'], ['Emotional state', 'emotionalState'],
    ['Current activities', 'currentActivities'], ['Long-term plans', 'longTermPlans'],
    ['Known facts', 'knownFacts'], ['Beliefs', 'beliefs'], ['Suspicions', 'suspicions'],
    ['Secrets known', 'secretsKnown'], ['Secrets unknown', 'secretsUnknown'], ['Sources', 'sources'],
]

export const RELATIONSHIP_FIELDS = [
    'type', 'history', 'status', 'emotionalDynamics', 'mutualFeelings',
    'hiddenFeelings', 'sharedSecrets', 'conflicts', 'development',
]

export const FACTION_FIELDS = [
    'description', 'objectives', 'hierarchy', 'resources', 'internalConflicts',
]

export const SCENE_FIELDS = [
    'title', 'location', 'events', 'context', 'entryConditions', 'exitConditions',
]

function str(value) {
    return String(value ?? '').trim()
}

function slug(value) {
    return str(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

function list(value) {
    if (Array.isArray(value)) return value.map((item) => str(item)).filter(Boolean)
    if (typeof value === 'string' && value.trim()) {
        return value.split(/[\n,]+/).map((item) => item.trim()).filter(Boolean)
    }
    return []
}

export function emptyCast() {
    return { characters: [], relationships: [], factions: [], scenes: [] }
}

export function normalizeCharacter(input = {}, index = 0) {
    const source = input && typeof input === 'object' ? input : {}
    const name = str(source.name)
    const id = str(source.id) || (name ? `char-${slug(name)}` : `char-${index + 1}`)
    const legacyDescription = LEGACY_CHAR_FIELDS
        .map(([label, key]) => source[key] ? `${label}: ${str(source[key])}` : '')
        .filter(Boolean)
        .join('\n')
    return {
        id,
        name,
        role: str(source.role || source.narrativeRole),
        status: str(source.status || source.currentStatus || 'active'),
        description: str(source.description) || legacyDescription,
        avatar: str(source.avatar || source.image || source.photo),
    }
}

function normalizeRelationship(input, charMap, index) {
    let source = input
    if (typeof source === 'string') {
        const parts = source.split(/\s+-\s+/).map((part) => part.trim()).filter(Boolean)
        source = {
            sourceId: parts[0] || '',
            targetId: parts[1] || '',
            type: parts.slice(2).join(' - ') || parts[0] || '',
        }
    }
    const record = source && typeof source === 'object' ? source : {}
    const sourceId = resolveRef(record.sourceId || record.from || record.a, charMap)
    const targetId = resolveRef(record.targetId || record.to || record.b, charMap)
    const type = str(record.type || record.relationshipType || record.dynamic)
    return {
        id: str(record.id) || `rel-${sourceId || index}-${targetId || index}-${slug(type) || index}`,
        sourceId,
        targetId,
        type,
        history: str(record.history),
        status: str(record.status || record.currentStatus),
        emotionalDynamics: str(record.emotionalDynamics),
        mutualFeelings: str(record.mutualFeelings),
        hiddenFeelings: str(record.hiddenFeelings),
        sharedSecrets: str(record.sharedSecrets || record.secrets),
        conflicts: str(record.conflicts),
        development: str(record.development || record.arc),
    }
}

function normalizeFaction(input, charMap, index) {
    const record = input && typeof input === 'object' ? input : {}
    const name = str(record.name)
    return {
        id: str(record.id) || (name ? `faction-${slug(name)}` : `faction-${index + 1}`),
        name,
        description: str(record.description),
        objectives: str(record.objectives || record.goals),
        leadership: resolveRef(record.leadership || record.leader, charMap),
        members: resolveRefs(record.members || record.memberIds, charMap),
        hierarchy: str(record.hierarchy),
        resources: str(record.resources),
        alliances: list(record.alliances),
        rivalries: list(record.rivalries),
        internalConflicts: str(record.internalConflicts),
    }
}

function normalizeScene(input, charMap, index) {
    const record = input && typeof input === 'object' ? input : {}
    const title = str(record.title || record.name)
    const location = str(record.location)
    return {
        id: str(record.id) || `scene-${index + 1}`,
        title: title || location || `Scene ${index + 1}`,
        location,
        presentIds: resolveRefs(record.presentIds || record.present, charMap),
        absentIds: resolveRefs(record.absentIds || record.absent, charMap),
        activeIds: resolveRefs(record.activeIds || record.active, charMap),
        events: str(record.events || record.currentEvents),
        context: str(record.context || record.sceneContext),
        entryConditions: str(record.entryConditions),
        exitConditions: str(record.exitConditions),
    }
}

function buildCharMap(characters) {
    const byId = new Map()
    const byName = new Map()
    for (const character of characters) {
        byId.set(character.id, character.id)
        const key = character.name.toLowerCase()
        if (key && !byName.has(key)) byName.set(key, character.id)
    }
    return { byId, byName }
}

function resolveRef(value, charMap) {
    const raw = str(value)
    if (!raw) return ''
    if (charMap.byId.has(raw)) return raw
    return charMap.byName.get(raw.toLowerCase()) || raw
}

function resolveRefs(value, charMap) {
    return list(value).map((item) => resolveRef(item, charMap)).filter(Boolean)
}

function uniqueCharacters(rawCharacters) {
    const characters = []
    const used = new Set()
    rawCharacters.forEach((raw, index) => {
        const character = normalizeCharacter(raw, index)
        let id = character.id
        let suffix = 2
        while (used.has(id)) id = `${character.id}-${suffix++}`
        used.add(id)
        character.id = id
        characters.push(character)
    })
    return characters
}

export function normalizeCast(input) {
    const source = Array.isArray(input) ? { characters: input } : input && typeof input === 'object' ? input : {}
    const characters = uniqueCharacters(Array.isArray(source.characters) ? source.characters : [])
    const charMap = buildCharMap(characters)
    const relationships = (Array.isArray(source.relationships) ? source.relationships : [])
        .map((item, index) => normalizeRelationship(item, charMap, index))
        .filter((item) => item.sourceId || item.targetId || item.type)
    const factions = (Array.isArray(source.factions) ? source.factions : [])
        .map((item, index) => normalizeFaction(item, charMap, index))
        .filter((item) => item.name || item.description)
    const scenes = (Array.isArray(source.scenes) ? source.scenes : [])
        .map((item, index) => normalizeScene(item, charMap, index))
        .filter((item) => item.title || item.location || item.events)
    return { characters, relationships, factions, scenes }
}

function mergeRecord(base, incoming, keys) {
    const out = { ...base }
    for (const key of keys) {
        if (Array.isArray(base[key]) || Array.isArray(incoming[key])) {
            out[key] = [...new Set([...(base[key] || []), ...(incoming[key] || [])])]
        } else if (!str(base[key])) {
            out[key] = incoming[key]
        }
    }
    return out
}

function castKey(item) {
    return str(item.id) || str(item.name).toLowerCase()
}

function relationshipKey(rel) {
    return `${rel.sourceId}->${rel.targetId}:${str(rel.type).toLowerCase()}`
}

function factionKey(faction) {
    return str(faction.name).toLowerCase()
}

function sceneKey(scene) {
    return `${str(scene.title).toLowerCase()}|${str(scene.location).toLowerCase()}`
}

export function mergeCast(baseInput, incomingInput) {
    const base = normalizeCast(baseInput)
    const incoming = normalizeCast(incomingInput)
    const result = emptyCast()

    const charByKey = new Map()
    for (const character of base.characters) {
        const key = castKey(character)
        charByKey.set(key, character)
        if (character.name) charByKey.set(character.name.toLowerCase(), character)
    }
    for (const character of incoming.characters) {
        const key = castKey(character)
        const named = character.name ? charByKey.get(character.name.toLowerCase()) : null
        const existing = charByKey.get(key) || named
        if (existing) {
            Object.assign(existing, mergeRecord(existing, character, CHAR_FIELDS))
        } else {
            result.characters.push(character)
            charByKey.set(key, character)
            if (character.name) charByKey.set(character.name.toLowerCase(), character)
        }
    }
    result.characters = [...new Set([...base.characters, ...result.characters])]

    const relByKey = new Map()
    for (const relationship of base.relationships) {
        relByKey.set(relationship.id, relationship)
        relByKey.set(relationshipKey(relationship), relationship)
    }
    for (const relationship of incoming.relationships) {
        const existing = relByKey.get(relationship.id) || relByKey.get(relationshipKey(relationship))
        if (existing) {
            Object.assign(existing, mergeRecord(existing, relationship, ['type', 'history', 'status', 'emotionalDynamics', 'mutualFeelings', 'hiddenFeelings', 'sharedSecrets', 'conflicts', 'development']))
        } else {
            result.relationships.push(relationship)
            relByKey.set(relationship.id, relationship)
            relByKey.set(relationshipKey(relationship), relationship)
        }
    }
    result.relationships = [...base.relationships, ...result.relationships]

    const facByKey = new Map()
    for (const faction of base.factions) {
        facByKey.set(castKey(faction), faction)
        if (faction.name) facByKey.set(factionKey(faction), faction)
    }
    for (const faction of incoming.factions) {
        const existing = facByKey.get(castKey(faction)) || facByKey.get(factionKey(faction))
        if (existing) {
            Object.assign(existing, mergeRecord(existing, faction, ['name', 'description', 'objectives', 'leadership', 'members', 'hierarchy', 'resources', 'alliances', 'rivalries', 'internalConflicts']))
        } else {
            result.factions.push(faction)
            facByKey.set(castKey(faction), faction)
            if (faction.name) facByKey.set(factionKey(faction), faction)
        }
    }
    result.factions = [...base.factions, ...result.factions]

    const sceneByKey = new Map()
    for (const scene of base.scenes) {
        sceneByKey.set(castKey(scene), scene)
        sceneByKey.set(sceneKey(scene), scene)
    }
    for (const scene of incoming.scenes) {
        const existing = sceneByKey.get(castKey(scene)) || sceneByKey.get(sceneKey(scene))
        if (existing) {
            Object.assign(existing, mergeRecord(existing, scene, ['title', 'location', 'presentIds', 'absentIds', 'activeIds', 'events', 'context', 'entryConditions', 'exitConditions']))
        } else {
            result.scenes.push(scene)
            sceneByKey.set(castKey(scene), scene)
            sceneByKey.set(sceneKey(scene), scene)
        }
    }
    result.scenes = [...base.scenes, ...result.scenes]

    return result
}

/**
 * Hapus karakter dari cast dan bersihkan semua referensi turunannya.
 * Dipakai editor cast maupun Story Bible supaya tidak ada id menggantung.
 * @param {any} cast
 * @param {string} id
 */
export function removeCastCharacter(cast, id) {
    if (!cast || !id) return cast
    if (Array.isArray(cast.characters)) {
        const index = cast.characters.findIndex((character) => character.id === id)
        if (index >= 0) cast.characters.splice(index, 1)
    }
    if (Array.isArray(cast.relationships)) {
        cast.relationships = cast.relationships.filter((rel) => rel.sourceId !== id && rel.targetId !== id)
    }
    for (const faction of cast.factions || []) {
        if (Array.isArray(faction.members)) faction.members = faction.members.filter((member) => member !== id)
        if (faction.leadership === id) faction.leadership = ''
    }
    for (const scene of cast.scenes || []) {
        for (const key of ['presentIds', 'absentIds', 'activeIds']) {
            if (Array.isArray(scene[key])) scene[key] = scene[key].filter((member) => member !== id)
        }
    }
    return cast
}

export function characterById(cast, id) {
    return (cast?.characters || []).find((character) => character.id === id) || null
}
