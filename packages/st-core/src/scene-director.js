// Scene Director — world tick yang berakar pada plot dan cast.
// NPC hanya berasal dari Story Bible dan nama yang benar-benar muncul di chat.

const GENERIC_LOCATIONS = new Set([
    'room', 'scene', 'dark', 'darkness', 'silence', 'crowd', 'shadows', 'shadow',
    'corner', 'distance', 'place', 'area', 'building', 'street', 'streets',
]);

const QUEST_STAGES = ['Investigate the disturbance', 'Choose a side', 'Confront the source', 'Deal with the consequences'];

function addMemory(npc, turn, summary) {
    if (!npc) return;
    const entry = { turn, summary: String(summary) };
    npc.memory = [...(Array.isArray(npc.memory) ? npc.memory : []), entry].slice(-8);
}

function getCast(plot) {
    const cast = plot?.castNetwork;
    if (cast && typeof cast === 'object' && ['characters', 'relationships', 'factions', 'scenes'].some((key) => Array.isArray(cast[key]) && cast[key].length)) return cast;
    const bible = plot?.storyBible;
    if (bible && typeof bible === 'object' && ['characters', 'relationships', 'factions', 'scenes'].some((key) => Array.isArray(bible[key]) && bible[key].length)) return bible;
    return null;
}

function findScenePlan(cast, location) {
    const loc = String(location || '').trim().toLowerCase();
    if (!loc) return null;
    return (cast?.scenes || []).find((scene) => {
        const labels = [scene.location, scene.title]
            .map((value) => String(value || '').trim().toLowerCase())
            .filter(Boolean);
        return labels.some((label) => label === loc || loc.includes(label) || label.includes(loc));
    }) || null;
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

function ensureFactionBonds(world) {
    for (const faction of world.factions || []) {
        faction.alliances = resolveBondList(world, faction.alliances);
        faction.rivalries = resolveBondList(world, faction.rivalries);
        faction.relationships = { player: faction.relationships?.player || 'neutral' };
        for (const ally of faction.alliances) faction.relationships[ally.id] = 'ally';
        for (const rival of faction.rivalries) faction.relationships[rival.id] = 'rival';
    }
}

function seedCastFactions(world, cast, random) {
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

function npcFromCast(character, world, cast, index) {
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

function mergeCastNpc(existing, castNpc) {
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

function normalizeQuest(quest, index) {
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

function ensureWorldSystems(world, plot, random) {
    // Timeline dari director lama (event/faction/quest/npc) adalah karangan
    // otomatis. Hanya event yang berasal dari model/chat yang dipertahankan.
    world.timeline = Array.isArray(world.timeline)
        ? world.timeline.filter((event) => event && event.type === 'model')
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

// Narasi deterministik tidak lagi mengarang event. Kalau model gagal, pulse
// mengembalikan narasi kosong dan client tidak menambahkan pesan apa pun.
function composeNarration() {
    return '';
}

/**
 * Satu world tick: waktu, faksi, quest, memori NPC, dan narasi deterministik.
 * @param {object} input
 * @returns {{world: object, npcs: object[], events: string[], narration: string}}
 */
export function tickWorld(input = {}) {
    const chatId = String(input.chatId || 'default');
    const intensity = Math.max(0, Math.min(2, Number(input.intensity) || 1));
    const plot = input.plot || {};
    const world = { ...deriveWorld(plot), ...(input.worldState || {}) };
    const playerName = String(input.playerName || input.characterName || 'the player');
    const playerPersona = String(input.playerPersona || '').trim().slice(0, 500);
    world.player = { name: playerName, ...(playerPersona ? { persona: playerPersona } : {}) };
    if (plot?.setting && (!world.location || GENERIC_LOCATIONS.has(String(world.location).toLowerCase()))) {
        world.location = String(plot.setting).trim();
    }
    const random = mulberry32(hashString(`${chatId}:${world.turn}:${world.location}:tick`));

    // Buang state karangan lama sebelum tick: dunia harus berakar pada plot.
    groundWorld(world, plot);

    world.turn = (Number(world.turn) || 0) + 1;
    ensureWorldSystems(world, plot, random);
    updateWorld(world, input.history);

    const npcs = ensurePool(input.npcs, plot, world, input.characterName, playerName, playerPersona);
    const events = [];
    const narration = composeNarration();

    return { world, npcs, events, narration };
}

function hashString(value) {
    let hash = 2166136261;
    for (const ch of String(value || '')) {
        hash ^= ch.charCodeAt(0);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
}

function mulberry32(seed) {
    let state = seed >>> 0;
    return function random() {
        state = (state + 0x6D2B79F5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function normalizeLocation(value) {
    const location = String(value || '').trim().replace(/[.,;!?]+$/, '');
    if (location.length < 3) return '';
    if (GENERIC_LOCATIONS.has(location.toLowerCase())) return '';
    return location;
}

function deriveWorld(plot) {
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

/**
 * Buang state dunia yang tidak berasal dari plot. State lama bisa berisi NPC,
 * faksi, quest, atau timeline karangan director versi sebelumnya.
 * @param {any} world
 * @param {any} plot
 */
function groundWorld(world, plot) {
    const explicitConflict = String(plot?.conflict || '').trim();
    const explicitMood = String(plot?.mood || '').trim();
    const explicitLocation = normalizeLocation(plot?.setting) || normalizeLocation(plot?.location);

    if (!explicitConflict) {
        world.conflict = '';
        world.tension = 0;
        world.timeline = Array.isArray(world.timeline)
            ? world.timeline.filter((event) => event && event.type === 'model')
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

function ensurePool(npcs, plot, world, characterName = '', playerName = '', playerPersona = '') {
    const pool = Array.isArray(npcs) ? npcs : [];
    const cast = getCast(plot);
    const characters = Array.isArray(cast?.characters) ? cast.characters : [];

    // Tanpa cast resmi tidak ada NPC yang boleh dikarang. Dengan cast, hanya
    // karakter di Story Bible yang boleh masuk roster.
    if (!characters.length) return [];

    const excluded = new Set([characterName, playerName]
        .map((name) => String(name || '').trim().toLowerCase())
        .filter(Boolean));
    const persona = String(playerPersona || '').toLowerCase();
    const byId = new Map(pool.map((npc) => [String(npc.id || ''), npc]));
    const byName = new Map(pool.map((npc) => [String(npc.name || '').toLowerCase(), npc]));
    const merged = [];

    characters.forEach((character, index) => {
        const name = String(character?.name || '').trim();
        const lower = name.toLowerCase();
        // Karakter yang dimainkan user (nama utama, nama persona, atau nama
        // tokoh yang disebut di persona) tidak boleh jadi NPC.
        if (excluded.has(lower)) return;
        if (character?.playedByUser || String(character?.role || '').toLowerCase() === 'player') return;
        if (lower.length >= 3 && persona.includes(lower)) return;
        const castNpc = npcFromCast(character, world, cast, index);
        const existing = byId.get(castNpc.id) || byName.get(name.toLowerCase());
        if (existing) {
            Object.assign(existing, mergeCastNpc(existing, castNpc));
            merged.push(existing);
        } else {
            merged.push(castNpc);
        }
    });

    for (const npc of merged) {
        if (!npc.relationships) npc.relationships = { player: npc.relationship || 'stranger' };
    }

    return merged;
}

function recentText(history, limit = 4) {
    return (history || []).slice(-limit).map((message) => String(message?.content || '')).join('\n');
}

function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function mentionsName(text, fullName) {
    const full = String(fullName || '').trim().toLowerCase();
    if (!full) return false;
    const candidates = new Set([full]);
    const first = full.split(/\s+/)[0];
    if (first.length >= 3) candidates.add(first);
    return [...candidates].some((candidate) =>
        new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(candidate)}(?![\\p{L}\\p{N}])`, 'u').test(String(text || '')));
}

function updateWorld(world, history) {
    const lastUser = [...(history || [])].reverse().find((message) => message.role === 'user');
    const userText = String(lastUser?.content || '');

    if (/dawn|morning|pagi|subuh/i.test(userText)) world.time = 'morning';
    else if (/noon|afternoon|siang/i.test(userText)) world.time = 'afternoon';
    else if (/evening|sunset|sore|senja/i.test(userText)) world.time = 'evening';
    else if (/night|midnight|dark|malam/i.test(userText)) world.time = 'night';

    if (/attack|threat|blood|argue|fight|scream|danger|betray|gun|knife|run|serang|ancam|darah|teriak|bahaya|pistol|pisau|marah|bertengkar|bentak/i.test(userText)) {
        world.tension = Math.min(5, (world.tension || 0) + 1);
    } else {
        // Tanpa pemicu eksplisit, ketegangan meluruh — jangan karang konflik acak.
        world.tension = Math.max(0, (world.tension || 0) - 1);
    }
}

/**
 * Jalankan world tick + tentukan NPC yang hadir.
 * @param {object} input
 * @param {string} input.chatId
 * @param {object} [input.plot]
 * @param {object} [input.worldState]
 * @param {object[]} [input.npcs]
 * @param {object[]} [input.history]
 * @param {string} [input.characterName]
 * @param {string} [input.playerName]
 * @param {string} [input.playerPersona]
 * @param {number} [input.intensity=1]
 * @returns {{world: object, npcs: object[], compact: object, worldText: string, sceneText: string, npcText: string, narration: string}}
 */
export function directScene(input = {}) {
    const chatId = String(input.chatId || 'default');
    const intensity = Math.max(0, Math.min(2, Number(input.intensity) || 1));
    const plot = input.plot || {};
    const tick = tickWorld({
        chatId,
        plot,
        worldState: input.worldState,
        npcs: input.npcs,
        history: input.history,
        intensity,
        playerName: input.playerName,
        playerPersona: input.playerPersona,
        characterName: input.characterName,
    });
    const world = tick.world;
    const npcs = tick.npcs;
    const cast = getCast(plot);
    const scenePlan = findScenePlan(cast, world.location);
    const plannedPresent = new Set((scenePlan?.presentIds || []).map(String));
    const plannedAbsent = new Set((scenePlan?.absentIds || []).map(String));
    const recent = recentText(input.history, 8).toLowerCase();
    const recentWide = recentText(input.history, 16).toLowerCase();
    // NPC yang sudah hadir diberi jendela lebih lebar agar tidak "hilang"
    // hanya karena diam beberapa giliran.
    const isMentioned = (npc) => mentionsName(npc?.status === 'present' ? recentWide : recent, npc?.name);

    const byId = new Map(npcs.map((npc) => [String(npc.id), npc]));
    const plannedCount = [...plannedPresent].filter((id) => byId.has(id)).length;
    const maxPresent = Math.max(1, Math.min(5, Math.max(plannedCount, 1 + intensity)));

    // Kehadiran hanya berasal dari rencana scene atau nama yang benar-benar
    // disebut di chat. Status `present` lama tidak dianggap bukti.
    const priority = [
        ...plannedPresent,
        ...npcs.filter((npc) => isMentioned(npc)).map((npc) => String(npc.id)),
    ];

    const kept = [];
    const seen = new Set();
    for (const id of priority) {
        if (kept.length >= maxPresent) break;
        if (seen.has(id) || plannedAbsent.has(id)) continue;
        const npc = byId.get(id);
        if (!npc) continue;
        seen.add(id);
        kept.push(npc);
    }

    // Director intensity High (2) boleh mendatangkan satu NPC dari cast yang
    // belum disebut, tetapi hanya tiap tick ketiga agar tidak terasa acak.
    // NPC tetap berasal dari cast resmi, tidak pernah dikarang.
    if (intensity >= 2 && kept.length < maxPresent && world.turn % 3 === 0) {
        const eligible = npcs.filter((npc) =>
            !seen.has(String(npc.id)) && !plannedAbsent.has(String(npc.id)) && npc.status !== 'gone');
        if (eligible.length) {
            const random = mulberry32(hashString(`${chatId}:${world.turn}:${world.location}:spontaneous`));
            const npc = eligible[Math.floor(random() * eligible.length)];
            seen.add(String(npc.id));
            kept.push(npc);
            npc.status = 'present';
            npc.entranceReason = 'entered the scene on their own';
            addMemory(npc, world.turn, `Entered ${world.location} on their own`);
        }
    }


    for (const npc of npcs) {
        const present = kept.includes(npc);
        if (present) {
            if (npc.status !== 'present') {
                // Jangan karang alasan masuk yang dramatis. NPC sudah ada di
                // scene atau datang tanpa mengubah genre adegan. Catat lokasi
                // hanya saat pertama masuk, bukan setiap tick.
                npc.entranceReason = 'was already present in the scene';
                npc.introduced = true;
                addMemory(npc, world.turn, `Present at ${world.location}`);
            }
            npc.status = 'present';
            npc.location = world.location;
            npc.lastSeenTurn = world.turn;
        } else {
            npc.status = 'offscreen';
            if (npc.location !== 'nearby') npc.location = 'elsewhere';
        }
    }

    world.presentIds = kept.map((npc) => npc.id);

    const activeQuest = world.quests.find((q) => q.status === 'active');
    const questStages = activeQuest?.stages || QUEST_STAGES;
    const hasConflict = Boolean(String(world.conflict || '').trim());
    const showWorldSystems = hasConflict || Boolean(activeQuest);
    const beat = hasConflict
        ? world.tension >= 4
            ? 'the established conflict is close to breaking open'
            : world.tension >= 3
                ? 'the established conflict is rising'
                : 'the established conflict is present but quiet'
        : 'no external crisis is established; stay with the current conversation';

    const presentNames = kept.map((npc) => `${npc.name} (${npc.role})`).join(', ');

    const worldText = [
        `Time: ${world.time}`,
        `Location: ${world.location}`,
        `Arc: ${world.arc}`,
        world.weather ? `Weather: ${world.weather}` : '',
        hasConflict ? `Active conflict: ${world.conflict}` : '',
        hasConflict ? `Tension: ${world.tension}/5` : '',
        activeQuest ? `Active quest: ${activeQuest.title} — ${questStages[activeQuest.stage]} (stakes: ${activeQuest.stakes})` : '',
        showWorldSystems && world.factions.length ? `Factions: ${world.factions.map((f) => `${f.name} (${f.attitude}; goal: ${f.goal}; allies: ${(f.alliances || []).map((a) => a.name).join(', ') || 'none'}; rivals: ${(f.rivalries || []).map((r) => r.name).join(', ') || 'none'})`).join('; ')}` : '',
        showWorldSystems && world.timeline.length ? `Recent world events: ${world.timeline.slice(-3).map((e) => e.summary).join(' | ')}` : '',
        showWorldSystems && world.consequences.length ? `Consequences: ${world.consequences.join('; ')}` : '',
        'The scene is already in progress. Treat current positions and completed actions as established facts; do not replay them.',
        'Stay inside the established scene and cast. Do not invent new factions, quests, named characters, or conflicts. Only use entities listed in this world state or already established in the conversation.',
    ].filter(Boolean).join('\n');

    const sceneText = [
        `Mood: ${world.mood}`,
        `Beat: ${beat}`,
        `Present: ${presentNames || 'no one else is physically here'}`,
    ].join('\n');

    const npcText = kept.length
        ? [
            'The following NPCs are physically present. Do not list them or announce them as a roster. Reveal them through action, sensory detail, and dialogue. They have their own goals and may disagree, withhold, interrupt, or leave. Each NPC knows only what is listed in their Knowledge and Relationships; they must not know secrets they have never acquired.',
            ...kept.map((npc) => {
                const faction = world.factions.find((f) => f.id === npc.factionId);
                const bonds = Object.entries(npc.relationships || { player: npc.relationship || 'stranger' })
                    .map(([key, value]) => `${key}: ${value}`)
                    .join(', ');
                const memories = (npc.memory || [])
                    .slice(-2)
                    .map((memory) => (typeof memory === 'string' ? memory : `T${memory.turn}: ${memory.summary}`))
                    .join(' / ');
                const traits = [npc.speechStyle ? `speech: ${npc.speechStyle}` : '', npc.behavioralTraits ? `traits: ${npc.behavioralTraits}` : '', npc.currentStatus ? `status: ${npc.currentStatus}` : '', npc.arc ? `arc: ${npc.arc}` : ''].filter(Boolean).join('; ');
                return '- ' + [
                    `${npc.name}, ${npc.role}: ${npc.personality}.`,
                    npc.motivation ? `Motivation: ${npc.motivation}.` : '',
                    npc.secret ? `Hidden (never state outright; hint only if the scene earns it): ${npc.secret}.` : '',
                    npc.knowledge ? `Knowledge: ${npc.knowledge}.` : '',
                    `Faction: ${faction?.name || 'unaligned'}.`,
                    bonds ? `Relationships: ${bonds}.` : '',
                    traits ? `${traits}.` : '',
                    memories ? `Memory: ${memories}.` : '',
                    `Why present: ${npc.entranceReason || 'already here'}.`,
                ].filter(Boolean).join(' ');
            }),
            'NPCs not listed are not physically present in this scene.',
        ].join('\n')
        : 'No NPC is physically present right now. Do not invent or name any additional character; continue the scene with the characters already in the conversation.';

    return {
        world,
        npcs,
        compact: {
            time: world.time,
            location: world.location,
            conflict: world.conflict,
            tension: world.tension,
            mood: world.mood,
            beat,
            factions: world.factions.map((f) => ({ name: f.name, goal: f.goal, attitude: f.attitude, alliances: (f.alliances || []).map((a) => a.name), rivalries: (f.rivalries || []).map((r) => r.name) })),
            quest: activeQuest ? { title: activeQuest.title, stage: questStages[activeQuest.stage], stakes: activeQuest.stakes } : null,
            timeline: world.timeline.slice(-3).map((event) => event.summary),
            present: kept.map((npc) => ({ name: npc.name, role: npc.role, personality: npc.personality })),
        },
        worldText,
        sceneText,
        npcText,
        narration: tick.narration,
    };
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

/**
 * Parse blok state.
 * @param {string} text
 * @param {boolean} [allowRawJson=false] - true hanya untuk endpoint state-tracker
 *   yang memang diminta mengembalikan JSON murni. Narasi pulse tidak boleh
 *   menafsirkan seluruh teks sebagai JSON.
 */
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

/**
 * Narasi pulse harus pendek dan berakhir di kalimat utuh. Ini mencegah
 * word-salad/terpotong masuk ke chat.
 * @param {string} text
 * @param {number} [maxChars=600]
 * @returns {string}
 */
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

function round2(value) {
    return Math.round(value * 100) / 100;
}

/**
 * Sampling dinamis: suhu/top_p/penalty bergerak halus mengikuti fase cerita.
 * Nilai user tetap jadi jangkar; fungsi ini hanya memberi dorongan kecil,
 * bukan menurunkan temperature secara paksa.
 * @param {any} world
 * @param {{temperature?:number, topP?:number, frequencyPenalty?:number, presencePenalty?:number}} [base]
 */
export function dynamicSampling(world, base = {}) {
    const tension = Math.max(0, Math.min(5, Number(world?.tension) || 0));
    const hasConflict = Boolean(String(world?.conflict || '').trim());
    const mood = String(world?.mood || '').toLowerCase();
    const warm = /romance|cozy|warm|calm|slice|tenang|hangat|damai/.test(mood);
    const dark = /horror|dread|tense|dark|gelap|seram|tegang/.test(mood);
    const anchor = Number.isFinite(Number(base.temperature)) ? Number(base.temperature) : 0.8;
    // Geseran kecil saja: user setting tetap jangkar, bukan diturunkan paksa.
    const delta = (tension - 2) * 0.02 + (hasConflict ? 0.02 : -0.01) + (warm ? -0.02 : 0) + (dark ? 0.03 : 0);
    const temperature = Math.min(1.1, Math.max(Math.max(0.1, anchor - 0.1), anchor + delta));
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
        factions: (world.factions || []).map((f) => ({ name: f.name, goal: f.goal, attitude: f.attitude, alliances: (f.alliances || []).map((a) => a.name), rivalries: (f.rivalries || []).map((r) => r.name) })),
        quest: activeQuest ? { title: activeQuest.title, stage: stages[activeQuest.stage], stakes: activeQuest.stakes } : null,
        timeline: (world.timeline || []).slice(-3).map((event) => event.summary),
        present: present.map((npc) => ({ name: npc.name, role: npc.role, personality: npc.personality })),
    };
}
