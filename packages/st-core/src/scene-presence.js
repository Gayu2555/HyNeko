// Kehadiran NPC: pool hanya dari cast resmi; hadir hanya bila direncanakan
// scene atau disebut di chat. Director intensity tinggi boleh mendatangkan
// satu NPC cast tiap tick ketiga. Dipisah dari scene-director.js.

import { getCast, npcFromCast, mergeCastNpc } from './scene-grounding.js';
import { addMemory } from './scene-state.js';
import { hashString, mulberry32, mentionsName, recentText } from './scene-utils.js';

export function ensurePool(npcs, plot, world, characterName = '', playerName = '', playerPersona = '') {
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

export function updateWorld(world, history) {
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

export function resolvePresence({ chatId, intensity, world, npcs, cast, scenePlan, history }) {
    const plannedPresent = new Set((scenePlan?.presentIds || []).map(String));
    const plannedAbsent = new Set((scenePlan?.absentIds || []).map(String));
    const recent = recentText(history, 8).toLowerCase();
    const recentWide = recentText(history, 16).toLowerCase();
    // NPC yang sudah hadir diberi jendela lebih lebar agar tidak "hilang"
    // hanya karena diam beberapa giliran.
    const isMentioned = (npc) => mentionsName(npc?.status === 'present' ? recentWide : recent, npc?.name);

    const byId = new Map(npcs.map((npc) => [String(npc.id), npc]));
    const byName = new Map(npcs.map((npc) => [String(npc.name || '').toLowerCase(), npc]));
    const plannedCount = [...plannedPresent].filter((id) => byId.has(id)).length;
    const mentionedIds = npcs.filter((npc) => isMentioned(npc)).map((npc) => String(npc.id));

    // Fallback grounded bila TIDAK ada scene plan yang cocok dengan lokasi
    // saat ini (plot tanpa scenes, atau setting tidak cocok label scene):
    // jangan biarkan cast resmi menghilang hanya karena plan tidak ketemu.
    // Union dari cast resmi terdaftar (ensurePool hanya memuat cast, bukan
    // karangan) yang (a) disebut di chat, (b) sudah pernah tercatat hadir
    // (status present dari tick sebelumnya), atau (c) dirujuk dari
    // presentIds world yang masih valid. Absent eksplisit tetap dihormati,
    // dan maxPresent tetap membatasi jumlah.
    const hasPlan = Boolean(scenePlan);
    const registeredCast = new Set(
        (cast?.characters || [])
            .map((character) => {
                const found = byId.get(String(character.id || ''))
                    || byName.get(String(character.name || '').toLowerCase());
                return found ? String(found.id) : '';
            })
            .filter(Boolean),
    );
    const worldPresent = new Set((world.presentIds || []).map(String));
    const fallbackIds = hasPlan ? [] : npcs
        .filter((npc) => registeredCast.has(String(npc.id))
            && (mentionedIds.includes(String(npc.id))
                || npc.status === 'present'
                || worldPresent.has(String(npc.id))))
        .map((npc) => String(npc.id));

    const fallbackCount = fallbackIds.filter((id) => !plannedAbsent.has(id)).length;
    const maxPresent = Math.max(1, Math.min(5, Math.max(plannedCount, fallbackCount, 1 + intensity)));

    // Kehadiran hanya berasal dari rencana scene, penyebutan di chat, atau
    // fallback grounded di atas. Status `present` lama tidak dianggap bukti
    // bila scene plan yang cocok ADA (perilaku lama dipertahankan).
    const priority = [
        ...plannedPresent,
        ...mentionedIds,
        ...fallbackIds,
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
    return kept;
}

