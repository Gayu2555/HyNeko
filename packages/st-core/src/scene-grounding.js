// Grounding dunia: cast resmi (Story Bible/castNetwork) adalah satu-satunya
// sumber NPC/faksi/quest. Dipisah dari scene-director.js (tick + presence).

import { QUEST_STAGES, normalizeLocation } from './scene-utils.js';
import { ensureFactionBonds } from './scene-state.js';

export function getCast(plot) {
    const cast = plot?.castNetwork;
    if (cast && typeof cast === 'object' && ['characters', 'relationships', 'factions', 'scenes'].some((key) => Array.isArray(cast[key]) && cast[key].length)) return cast;
    const bible = plot?.storyBible;
    if (bible && typeof bible === 'object' && ['characters', 'relationships', 'factions', 'scenes'].some((key) => Array.isArray(bible[key]) && bible[key].length)) return bible;
    return null;
}

function foldLocationText(value) {
    return String(value || '')
        .toLowerCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
        .replace(/\s+/g, ' ');
}

export function findScenePlan(cast, location) {
    const loc = foldLocationText(normalizeLocation(location) || location);
    if (!loc) return null;
    const locTokens = new Set(loc.split(' ').filter((token) => token.length >= 3));
    if (!locTokens.size) return null;
    return (cast?.scenes || []).find((scene) => {
        const labels = [scene.location, scene.title]
            .map((value) => foldLocationText(value))
            .filter(Boolean);
        return labels.some((label) => {
            if (label === loc) return true;
            // Fuzzy aman berbasis token utuh, bukan substring bebas:
            // - semua token label ada di lokasi: label spesifik yang
            //   disebut di dalam setting panjang tetap cocok;
            // - semua token lokasi (>=2 token bermakna) ada di label:
            //   setting pendek yang menyebut lokasi secara utuh tetap
            //   cocok, tetapi satu kata generik ("rumah") tidak cukup
            //   untuk mengaktifkan label multi-kata yang spesifik.
            const labelTokens = label.split(' ').filter((token) => token.length >= 3);
            if (!labelTokens.length) return false;
            if (labelTokens.every((token) => locTokens.has(token))) return true;
            const locTokenList = [...locTokens];
            return locTokenList.length >= 2 && locTokenList.every((token) => labelTokens.includes(token));
        });
    }) || null;
}

export function seedCastFactions(world, cast, random) {
    const factions = Array.isArray(cast?.factions) ? cast.factions : [];
    const existing = new Set(world.factions.map((faction) => String(faction.name || '').toLowerCase()));
    for (let index = 0; index < factions.length; index++) {
        const faction = factions[index] || {};
        const name = String(faction.name || '').trim();
        if (!name || existing.has(name.toLowerCase())) continue;
        world.factions.push({
            id: faction.id || `cast-faction-${index + 1}`,
            castId: faction.id || '',
            name,
            goal: faction.objectives || faction.description || 'pursue its interests',
            method: faction.internalConflicts || faction.hierarchy || 'act in its own interest',
            attitude: 'neutral',
            power: 2 + Math.floor(random() * 2),
            lastMoveTurn: 0,
            alliances: faction.alliances || [],
            rivalries: faction.rivalries || [],
            relationships: { player: 'neutral' },
        });
        existing.add(name.toLowerCase());
    }
}

export function npcFromCast(character, world, cast, index) {
    const id = String(character?.id || `cast-${index + 1}`);
    const factions = Array.isArray(cast?.factions) ? cast.factions : [];
    const castFaction = factions.find((faction) => (faction.members || []).map(String).includes(id) || String(faction.leadership || '') === id);
    const worldFaction = world.factions.find((faction) => faction.castId === castFaction?.id || (faction.name && String(faction.name).toLowerCase() === String(castFaction?.name || '').toLowerCase()));
    const relationships = { player: 'stranger' };
    for (const relationship of cast?.relationships || []) {
        if (String(relationship.sourceId || '') !== id) continue;
        const target = (cast?.characters || []).find((entry) => String(entry.id) === String(relationship.targetId));
        const targetName = target?.name || relationship.targetId;
        if (!targetName) continue;
        relationships[targetName] = [relationship.type, relationship.status, relationship.hiddenFeelings ? `hidden: ${relationship.hiddenFeelings}` : ''].filter(Boolean).join('; ');
    }
    const description = String(character.description || character.personality || '').slice(0, 700);
    const knowledge = [character.knownFacts, character.beliefs, character.suspicions, character.secretsKnown]
        .filter(Boolean).join('; ') || 'only what they have personally learned; do not reveal profile secrets unless established';
    return {
        id,
        cast: true,
        name: String(character.name || `Cast ${index + 1}`),
        role: String(character.role || 'supporting'),
        personality: description,
        motivation: String(character.motivation || character.goals || 'their own goals'),
        goal: String(character.goals || character.motivation || 'pursue their own agenda'),
        secret: String(character.secrets || ''),
        knowledge,
        factionId: worldFaction?.id || '',
        relationships,
        location: 'nearby',
        status: 'offscreen',
        lastSeenTurn: 0,
        memory: [],
        entranceReason: '',
        speechStyle: String(character.speechStyle || ''),
        behavioralTraits: String(character.behavioralTraits || ''),
        currentStatus: String(character.status || character.currentStatus || ''),
        arc: String(character.arc || ''),
    };
}

export function mergeCastNpc(existing, castNpc) {
    return {
        ...existing,
        ...castNpc,
        // Profil dari Story Bible adalah sumber kanonik. State lama hanya
        // mempertahankan memori, relasi, dan posisiscene.
        name: castNpc.name,
        role: castNpc.role,
        personality: castNpc.personality,
        motivation: castNpc.motivation,
        goal: castNpc.goal,
        secret: castNpc.secret,
        knowledge: castNpc.knowledge,
        factionId: castNpc.factionId || existing.factionId || '',
        relationships: { ...castNpc.relationships, ...(existing.relationships || {}) },
        memory: Array.isArray(existing.memory) ? existing.memory : castNpc.memory,
        status: existing.status || castNpc.status,
        location: existing.location || castNpc.location,
    };
}

export function normalizeQuest(quest, index) {
    const stages = Array.isArray(quest?.stages) && quest.stages.length
        ? quest.stages.map((stage) => String(stage)).filter(Boolean)
        : QUEST_STAGES;
    const stage = Math.max(0, Math.min(stages.length - 1, Number(quest?.stage) || 0));
    const status = ['active', 'completed', 'failed'].includes(quest?.status) ? quest.status : 'active';
    return {
        id: String(quest?.id || `quest-${index + 1}`),
        title: String(quest?.title || quest?.name || 'Untitled quest'),
        stages,
        stage,
        progress: Math.max(0, Number(quest?.progress) || 0),
        stakes: String(quest?.stakes || ''),
        factionId: String(quest?.factionId || ''),
        status,
    };
}

export function ensureWorldSystems(world, plot, random) {
    // Timeline dari director lama (event/faction/quest/npc) adalah karangan
    // otomatis versi lama. Tetap pertahankan event yang berasal dari model
    // ('model') DAN ringkasan quest yang ditulis applyStateUpdates
    // ('quest' — berasal dari progresi quest deklaratif, bukan karangan
    // bebas). Type lain (event/faction/npc legacy) dibuang.
    world.timeline = Array.isArray(world.timeline)
        ? world.timeline.filter((event) => event && (event.type === 'model' || event.type === 'quest'))
        : [];
    world.factions = Array.isArray(world.factions) ? world.factions : [];
    world.quests = Array.isArray(world.quests) ? world.quests : [];
    world.consequences = Array.isArray(world.consequences) ? world.consequences : [];
    world.flags = Array.isArray(world.flags) ? world.flags : [];

    const cast = getCast(plot);
    if (cast) {
        seedCastFactions(world, cast, random);
        const declared = new Set(
            (Array.isArray(cast.factions) ? cast.factions : [])
                .map((faction) => String(faction?.name || '').trim().toLowerCase())
                .filter(Boolean),
        );
        // Buang faksi yang tidak dideklarasikan di Story Bible.
        world.factions = world.factions.filter((faction) =>
            declared.has(String(faction?.name || '').trim().toLowerCase()));
    } else {
        world.factions = [];
    }
    ensureFactionBonds(world);

    const declaredQuests = Array.isArray(plot?.quests) ? plot.quests : [];
    // Quest hanya ada kalau plot mendeklarasikannya. Director tidak membuat
    // quest template sendiri.
    world.quests = declaredQuests.length ? declaredQuests.map(normalizeQuest) : [];
    if (!world.quests.length) world.consequences = [];
}

export function deriveWorld(plot) {
    const setting = normalizeLocation(plot?.setting) || normalizeLocation(plot?.location);
    const location = setting || 'the current scene';
    const conflict = String(plot?.conflict || '').trim().slice(0, 240);
    const mood = String(plot?.mood || '').trim() || 'neutral';
    const time = String(plot?.time || '').trim() || 'present';
    return {
        turn: 0,
        time,
        location,
        arc: String(plot?.title || plot?.description || 'the story'),
        conflict,
        mood,
        weather: String(plot?.weather || '').trim(),
        tension: 0,
        flags: [],
        consequences: [],
        presentIds: [],
        timeline: [],
        factions: [],
        quests: [],
    };
}

export function groundWorld(world, plot) {
    const explicitConflict = String(plot?.conflict || '').trim();
    const explicitMood = String(plot?.mood || '').trim();
    const explicitLocation = normalizeLocation(plot?.setting) || normalizeLocation(plot?.location);

    if (!explicitConflict) {
        world.conflict = '';
        world.tension = 0;
        world.timeline = Array.isArray(world.timeline)
            ? world.timeline.filter((event) => event && (event.type === 'model' || event.type === 'quest'))
            : [];
        world.consequences = [];
        world.quests = [];
        if (!getCast(plot)) world.factions = [];
    }
    if (!explicitMood) world.mood = 'neutral';
    if (explicitLocation) world.location = explicitLocation;
    world.arc = String(plot?.title || world.arc || 'the story');
    world.weather = String(plot?.weather || '').trim();
}
