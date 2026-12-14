// Scene Director — orkestrasi tick dunia (tipis).
// Grounding (cast/faksi/quest) di scene-grounding.js; kehadiran NPC di
// scene-presence.js; util murni di scene-utils.js; state/sampling/snapshot
// di scene-state.js. File ini mengekspor ulang API publiknya + tickWorld/
// directScene, agar impor lama tetap jalan.

import {
    GENERIC_LOCATIONS,
    QUEST_STAGES,
    hashString,
    mulberry32,
} from './scene-utils.js';
import { deriveWorld, ensureWorldSystems, findScenePlan, getCast, groundWorld } from './scene-grounding.js';
import { ensurePool, resolvePresence, updateWorld } from './scene-presence.js';

export { mentionsName } from './scene-utils.js';
export {
    stripStateBlock,
    parseStateBlock,
    trimNarration,
    applyStateUpdates,
    dynamicSampling,
    worldSnapshot,
} from './scene-state.js';

// Narasi deterministik tidak lagi mengarang event. Kalau model gagal, pulse
// mengembalikan narasi kosong dan client tidak menambahkan pesan apa pun.
// (composeNarration lama selalu '…' — dihapus sebagai kode mati.)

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
    // TURN vs PULSE: `turn` adalah giliran PEMAIN (naik hanya pada tick yang
    // dipicu balasan pemain, advanceTurn !== false). Tick latar pulse
    // menaikkan `pulseTurn` saja — kehadiran/memori NPC mengikuti giliran
    // pemain, bukan jumlah pulse yang lewat.
    const advanceTurn = input.advanceTurn !== false;
    if (advanceTurn) world.turn = (Number(world.turn) || 0) + 1;
    else world.pulseTurn = (Number(world.pulseTurn) || 0) + 1;
    const random = mulberry32(hashString(`${chatId}:${world.turn}:${world.pulseTurn || 0}:${world.location}:tick`));

    // Buang state karangan lama sebelum tick: dunia harus berakar pada plot.
    groundWorld(world, plot);
    ensureWorldSystems(world, plot, random);
    updateWorld(world, input.history);

    const npcs = ensurePool(input.npcs, plot, world, input.characterName, playerName, playerPersona);

    // Dulu: { events: [], narration: composeNarration() } selalu kosong.
    // Field itu dibuang dari return tickWorld; directScene tetap
    // mengembalikan narration: '' untuk kompatibilitas handler pulse.
    return { world, npcs };
}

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
        // Jalur generate pemain: advanceTurn default true. Pulse latar
        // mengirim advanceTurn:false agar turn pemain tidak naik.
        advanceTurn: input.advanceTurn !== false,
    });
    const world = tick.world;
    const npcs = tick.npcs;
    const cast = getCast(plot);
    const scenePlan = findScenePlan(cast, world.location);
    const castForPresence = cast;
    const kept = resolvePresence({
        chatId, intensity, world, npcs,
        cast: castForPresence,
        scenePlan,
        history: input.history,
    });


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
        showWorldSystems && world.factions.length ? `Factions: ${world.factions.map((f) => `${f.name} (${f.attitude}; power: ${typeof f.power === 'number' ? f.power : '?'}/5; goal: ${f.goal}; allies: ${(f.alliances || []).map((a) => a.name).join(', ') || 'none'}; rivals: ${(f.rivalries || []).map((r) => r.name).join(', ') || 'none'})`).join('; ')}` : '',
        showWorldSystems && world.timeline.length ? `Recent world events: ${world.timeline.slice(-3).map((e) => e.summary).join(' | ')}` : '',
        showWorldSystems && world.consequences.length ? `Consequences: ${world.consequences.join('; ')}` : '',
        'The scene is already in progress. Treat current positions and completed actions as established facts; do not replay them.',
        'Stay inside the established scene and cast. Do not invent new factions, quests, named characters, or conflicts. Only use entities listed in this world state or already established in the conversation.',
        'Facts in the Opening Facts block and in recent messages are locked: do not contradict them later (a pushed motor stays pushed quietly; a door described as not fully closed stays that way until the story moves it). Track simple references correctly (e.g. "dari jam 1an" after "baru pulang?" means she has just returned, not just left). Answer what was actually asked; never invent a question the other character did not ask, and never send a character toward a place the opening facts mark as hidden or off-limits.',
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
            factions: world.factions.map((f) => ({ name: f.name, goal: f.goal, attitude: f.attitude, power: typeof f.power === 'number' ? f.power : null, alliances: (f.alliances || []).map((a) => a.name), rivalries: (f.rivalries || []).map((r) => r.name) })),
            quest: activeQuest ? { title: activeQuest.title, stage: questStages[activeQuest.stage], stakes: activeQuest.stakes } : null,
            timeline: world.timeline.slice(-3).map((event) => event.summary),
            present: kept.map((npc) => ({ name: npc.name, role: npc.role, personality: npc.personality })),
        },
        worldText,
        sceneText,
        npcText,
        // Handler pulse membaca field ini sebagai fallback deterministik;
        // director tidak lagi mengarang narasi (selalu kosong).
        narration: '',
    };
}
