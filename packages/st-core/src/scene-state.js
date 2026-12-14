// State scene: parsing blok <state> dari output model, penerapan update
// yang sudah ter-grounding, sampling dinamis, dan snapshot ringkas.
// Dipisah dari scene-director.js (tick dunia).

import { QUEST_STAGES, round2 } from './scene-utils.js';

export function ensureFactionBonds(world) {
    for (const faction of world.factions || []) {
        faction.alliances = resolveBondList(world, faction.alliances);
        faction.rivalries = resolveBondList(world, faction.rivalries);
        faction.relationships = { player: faction.relationships?.player || 'neutral' };
        for (const ally of faction.alliances) faction.relationships[ally.id] = 'ally';
        for (const rival of faction.rivalries) faction.relationships[rival.id] = 'rival';
    }
}

function resolveBondList(world, list) {
    const seen = new Set();
    const out = [];
    for (const entry of Array.isArray(list) ? list : []) {
        const raw = typeof entry === 'string' ? entry : entry?.name || entry?.id;
        const needle = String(raw || '').trim().toLowerCase();
        if (!needle) continue;
        const target = (world.factions || []).find((faction) =>
            String(faction.id || '').toLowerCase() === needle
            || String(faction.name || '').toLowerCase() === needle);
        const id = target?.id || String(raw || '').trim();
        if (!id || seen.has(id)) continue;
        seen.add(id);
        out.push({ id, name: target?.name || String(raw || '').trim() });
    }
    return out;
}

export function addMemory(npc, turn, summary) {
    if (!npc) return;
    const entry = { turn, summary: String(summary) };
    npc.memory = [...(Array.isArray(npc.memory) ? npc.memory : []), entry].slice(-8);
}

function findNpcByName(npcs, name) {
    const needle = String(name || '').toLowerCase();
    if (!needle) return null;
    return (npcs || []).find((npc) => String(npc.name || '').toLowerCase() === needle) || null;
}

export function stripStateBlock(text) {
    return String(text || '')
        .replace(/<state>[\s\S]*?<\/state>/gi, '')
        .replace(/<state>[\s\S]*$/i, '')
        .trim();
}

export function parseStateBlock(text, allowRawJson = false) {
    const source = String(text || '');
    const match = source.match(/<state>([\s\S]*?)<\/state>/i);
    if (!match && !allowRawJson) return null;
    let raw = match ? match[1].trim() : source.trim();
    if (!raw) return null;
    try {
        return JSON.parse(raw);
    } catch {
        const start = raw.indexOf('{');
        const end = raw.lastIndexOf('}');
        if (start >= 0 && end > start) {
            try { return JSON.parse(raw.slice(start, end + 1)); } catch { return null; }
        }
        return null;
    }
}

export function trimNarration(text, maxChars = 600) {
    let value = String(text || '').replace(/\s+/g, ' ').trim();
    if (!value) return '';
    const sentences = value.match(/[^.!?…]+[.!?…]+["'”’]?/g);
    if (sentences?.length) value = sentences.slice(0, 4).join(' ').trim();
    if (value.length <= maxChars) return value;
    const cut = value.slice(0, maxChars);
    const at = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '), cut.lastIndexOf('… '));
    if (at > maxChars * 0.45) return cut.slice(0, at + 1).trim();
    return `${cut.replace(/\s+\S*$/, '').trim()}…`;
}

export function applyStateUpdates(world, npcs, updates) {
    if (!updates || typeof updates !== 'object') return { world, npcs, changed: false };
    let changed = false;
    const hasConflict = Boolean(String(world.conflict || '').trim());

    if (typeof updates.tension === 'number' && hasConflict) {
        world.tension = Math.max(0, Math.min(5, updates.tension));
        changed = true;
    }
    for (const key of ['location', 'time', 'weather', 'mood']) {
        if (typeof updates[key] === 'string' && updates[key].trim()) {
            world[key] = updates[key].trim();
            changed = true;
        }
    }

    if (hasConflict && Array.isArray(updates.timeline)) {
        for (const item of updates.timeline) {
            const summary = typeof item === 'string' ? item : item?.summary;
            if (!summary) continue;
            world.timeline.push({ turn: world.turn, type: 'model', summary: String(summary).slice(0, 240) });
            changed = true;
        }
    }
    if (hasConflict && Array.isArray(updates.consequences)) {
        for (const item of updates.consequences) {
            if (!item) continue;
            world.consequences.push(String(item).slice(0, 240));
            changed = true;
        }
    }
    if (Array.isArray(updates.flags)) {
        for (const item of updates.flags) {
            if (!item) continue;
            const flag = String(item).slice(0, 80);
            if (!world.flags.includes(flag)) world.flags.push(flag);
            changed = true;
        }
    }

    if (Array.isArray(updates.factions)) {
        for (const update of updates.factions) {
            const faction = (world.factions || []).find((entry) => String(entry.name).toLowerCase() === String(update?.name || '').toLowerCase());
            if (!faction) continue;
            if (typeof update.attitude === 'string' && update.attitude.trim()) faction.attitude = update.attitude.trim();
            if (typeof update.power === 'number') faction.power = Math.max(0, Math.min(5, update.power));
            if (typeof update.goal === 'string' && update.goal.trim()) faction.goal = update.goal.trim();
            if (Array.isArray(update.alliances)) faction.alliances = update.alliances;
            if (Array.isArray(update.rivalries)) faction.rivalries = update.rivalries;
            changed = true;
        }
    }

    if (Array.isArray(updates.quests)) {
        for (const update of updates.quests) {
            const quest = (world.quests || []).find((entry) =>
                (update?.id && entry.id === update.id) ||
                (update?.title && String(entry.title).toLowerCase() === String(update.title).toLowerCase()));
            if (!quest) continue;
            const stages = quest.stages || QUEST_STAGES;
            if (typeof update.stage === 'number') quest.stage = Math.max(0, Math.min(stages.length - 1, update.stage));
            if (typeof update.progress === 'number') quest.progress = Math.max(0, update.progress);
            if (typeof update.status === 'string' && ['active', 'completed', 'failed'].includes(update.status)) quest.status = update.status;
            if (typeof update.stakes === 'string' && update.stakes.trim()) quest.stakes = update.stakes.trim();
            if (typeof update.summary === 'string' && update.summary.trim()) {
                world.timeline.push({ turn: world.turn, type: 'quest', questId: quest.id, summary: String(update.summary).slice(0, 240) });
            }
            changed = true;
        }
    }

    if (Array.isArray(updates.relationships)) {
        for (const update of updates.relationships) {
            const npc = findNpcByName(npcs, update?.npc);
            if (!npc) continue;
            npc.relationships = npc.relationships || { player: npc.relationship || 'stranger' };
            const target = String(update.target || 'player');
            npc.relationships[target] = String(update.value || 'stranger');
            if (target.toLowerCase() === 'player' || target.toLowerCase() === 'user') {
                npc.relationship = String(update.value || 'stranger');
            }
            addMemory(npc, world.turn, `Relationship with ${target}: ${npc.relationships[target]}`);
            changed = true;
        }
    }

    if (Array.isArray(updates.npcs)) {
        for (const update of updates.npcs) {
            const npc = findNpcByName(npcs, update?.name);
            // Nama baru dari model tidak pernah menjadi NPC permanen. NPC
            // hanya boleh berasal dari cast resmi di Story Bible.
            if (!npc) continue;
            if (typeof update.status === 'string' && ['present', 'offscreen', 'gone'].includes(update.status)) npc.status = update.status;
            if (typeof update.location === 'string' && update.location.trim()) npc.location = update.location.trim();
            if (typeof update.memory === 'string' && update.memory.trim()) addMemory(npc, world.turn, update.memory.trim());
            if (typeof update.relationship === 'string' && update.relationship.trim()) {
                npc.relationship = update.relationship.trim();
                npc.relationships = npc.relationships || { player: npc.relationship };
                npc.relationships.player = npc.relationship;
            }
            changed = true;
        }
    }

    world.timeline = (world.timeline || []).slice(-16);
    world.consequences = (world.consequences || []).slice(-8);
    world.flags = (world.flags || []).slice(-24);
    world.presentIds = (npcs || []).filter((npc) => npc.status === 'present').map((npc) => npc.id);
    ensureFactionBonds(world);

    return { world, npcs, changed };
}

export const INSTRUCTIVE_TEMP_CEILING = 1.0;

export function dynamicSampling(world, base = {}) {
    const tension = Math.max(0, Math.min(5, Number(world?.tension) || 0));
    const hasConflict = Boolean(String(world?.conflict || '').trim());
    const mood = String(world?.mood || '').toLowerCase();
    const warm = /romance|cozy|warm|calm|slice|tenang|hangat|damai/.test(mood);
    const dark = /horror|dread|tense|dark|gelap|seram|tegang/.test(mood);
    const rawAnchor = Number.isFinite(Number(base.temperature)) ? Number(base.temperature) : 0.8;
    // Guardrail: temperature >1,0 pada model kecil/35B memicu word-salad
    // (kalimat menggantung, kata acak) untuk roleplay naratif. Jangkar user
    // di atas ceiling dijepit — bukan diturunkan paksa diam-diam: klien
    // menerima nilai efektif lewat X-Yume-Sampling, dan UI boleh memberi
    // tahu pengguna. Setting <=1,0 tidak diubah sama sekali.
    const anchor = Math.min(INSTRUCTIVE_TEMP_CEILING, rawAnchor);
    const clamped = rawAnchor > INSTRUCTIVE_TEMP_CEILING;
    // Geseran kecil saja: user setting tetap jangkar; bukan diturunkan paksa.
    const delta = (tension - 2) * 0.02 + (hasConflict ? 0.02 : -0.01) + (warm ? -0.02 : 0) + (dark ? 0.03 : 0);
    const temperature = Math.min(INSTRUCTIVE_TEMP_CEILING, Math.max(Math.max(0.1, anchor - 0.1), anchor + delta));
    const topP = Math.min(0.98, Math.max(0.85, (Number(base.topP) || 0.95) - tension * 0.008 + (warm ? 0.01 : 0)));
    const frequencyPenalty = Math.min(0.4, Math.max(0.05, (Number(base.frequencyPenalty) || 0.2) + (hasConflict ? 0.03 : -0.03)));
    const presencePenalty = Math.min(0.3, Math.max(0, (Number(base.presencePenalty) || 0) + (hasConflict ? 0.04 : 0)));
    let phase = 'calm';
    if (hasConflict) phase = tension >= 4 ? 'climax' : tension >= 2 ? 'rising' : 'uneasy';
    else if (tension >= 3) phase = 'tense calm';
    return {
        temperature: round2(temperature),
        topP: round2(topP),
        frequencyPenalty: round2(frequencyPenalty),
        presencePenalty: round2(presencePenalty),
        tension,
        phase,
        requestedTemperature: round2(rawAnchor),
        temperatureClamped: clamped,
    };
}

export function worldSnapshot(world, npcs) {
    const present = (npcs || []).filter((npc) => npc.status === 'present');
    const activeQuest = (world.quests || []).find((q) => q.status === 'active');
    const stages = activeQuest?.stages || QUEST_STAGES;
    const hasConflict = Boolean(String(world.conflict || '').trim());
    const beat = hasConflict
        ? world.tension >= 4
            ? 'the established conflict is close to breaking open'
            : world.tension >= 3
                ? 'the established conflict is rising'
                : 'the established conflict is present but quiet'
        : 'no external crisis is established';
    return {
        time: world.time,
        location: world.location,
        conflict: world.conflict,
        tension: world.tension,
        mood: world.mood,
        beat,
        factions: (world.factions || []).map((f) => ({ name: f.name, goal: f.goal, attitude: f.attitude, power: typeof f.power === 'number' ? f.power : null, alliances: (f.alliances || []).map((a) => a.name), rivalries: (f.rivalries || []).map((r) => r.name) })),
        quest: activeQuest ? { title: activeQuest.title, stage: stages[activeQuest.stage], stakes: activeQuest.stakes } : null,
        timeline: (world.timeline || []).slice(-3).map((event) => event.summary),
        present: present.map((npc) => ({ name: npc.name, role: npc.role, personality: npc.personality })),
    };
}
