// Anti-repetition guard — deteksi pembuka berulang dan variasi direktif.
// Murni JS agar dipakai server, client, dan unit test.

import { splitSpeakerLabel } from './chat-render.js';

const OPENING_DIRECTIVES = [
    'a line of dialogue spoken by a character',
    'a sensory detail from the environment (sound, smell, light, texture)',
    'an action from another character already present',
    'a physical sensation or small gesture from the viewpoint character',
    'a small object or background detail in the current room',
    'a direct answer to the user followed by one new action',
]

/** @param {string} text */
function normalizeWords(text) {
    return String(text || '')
        .toLowerCase()
        .replace(/[^a-z0-9\u00c0-\u024f\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function words(text) {
    return normalizeWords(text).split(' ').filter(Boolean);
}

/** Ambil kalimat pertama, maks 180 karakter. */
export function firstSentence(text) {
    const source = String(text || '').replace(/\s+/g, ' ').trim();
    if (!source) return '';
    const match = source.match(/^(.{20,180}?[.!?…])(\s|$)/);
    return (match ? match[1] : source.slice(0, 180)).trim();
}

/** Jaccard similarity pada kata. */
export function similarity(a, b) {
    const left = new Set(words(a).filter((word) => word.length > 2));
    const right = new Set(words(b).filter((word) => word.length > 2));
    if (!left.size || !right.size) return 0;
    let intersection = 0;
    for (const word of left) if (right.has(word)) intersection += 1;
    return intersection / (left.size + right.size - intersection);
}

/** Buang label pembicara di awal teks agar perbandingan tidak selalu
 *  menangkap "Dewi:" sebagai pembuka yang sama. */
function speakerBody(text, speakers) {
    return splitSpeakerLabel(text, speakers).body;
}

/** True bila dua pembuka terlalu mirip (parafrase dari gerakan yang sama). */
export function isNearDuplicate(a, b, speakers = []) {
    const first = firstSentence(speakerBody(a, speakers)).toLowerCase();
    const second = firstSentence(speakerBody(b, speakers)).toLowerCase();
    if (!first || !second) return false;
    if (first === second) return true;
    if (first.length >= 40 && second.includes(first.slice(0, 40))) return true;
    if (second.length >= 40 && first.includes(second.slice(0, 40))) return true;
    return similarity(first, second) >= 0.72;
}

/**
 * Bandingkan 5 kata pertama dengan balasan terakhir. Dipakai untuk reroll
 * setelah generasi, bukan untuk menakut-nakuti model di prompt.
 * @param {string} reply
 * @param {string[]} recentAssistant
 * @param {number} [n]
 */
export function hasRepeatedOpening(reply, recentAssistant, n = 5, speakers = []) {
    const candidate = words(firstSentence(speakerBody(reply, speakers))).slice(0, n).join(' ');
    if (!candidate || candidate.split(' ').length < 3) return false;
    return (recentAssistant || []).some((previous) => {
        const prior = words(firstSentence(speakerBody(previous, speakers))).slice(0, n).join(' ');
        if (!prior || prior.split(' ').length < 3) return false;
        return candidate === prior || similarity(candidate, prior) >= 0.8;
    });
}

/** Pilih direktif pembuka acak; `seed` opsional untuk test deterministik. */
export function pickOpeningDirective(seed = Math.random()) {
    const index = Math.floor(Math.max(0, Math.min(0.999999, seed)) * OPENING_DIRECTIVES.length);
    return OPENING_DIRECTIVES[index];
}

export { OPENING_DIRECTIVES };

/**
 * Buang/trim assistant message lama yang pembukanya nyaris sama dengan
 * balasan yang lebih baru. Sisa isi pesan dipertahankan; user selalu utuh.
 * @template {{role:string, content?:string, text?:string}} T
 * @param {T[]} messages
 * @param {(string|{name:string, aliases?:string[]})[]} [speakers]
 * @returns {T[]}
 */
export function dedupeHistory(messages, speakers = []) {
    const source = Array.isArray(messages) ? messages.map((message) => ({ ...message })) : [];
    /** @type {Map<string, string[]>} */
    const keptByName = new Map();
    const keep = new Array(source.length).fill(true);
    for (let index = source.length - 1; index >= 0; index--) {
        const message = source[index];
        const content = String(message?.content ?? message?.text ?? '');
        if (message?.role === 'user') continue;
        if (!content.trim()) {
            keep[index] = false;
            continue;
        }
        const speaker = String(message?.name || '');
        const kept = keptByName.get(speaker) || [];
        if (kept.some((earlier) => isNearDuplicate(content, earlier, speakers))) {
            const { prefix, body } = splitSpeakerLabel(content, speakers);
            const opening = firstSentence(body);
            const rest = body.replace(opening, '').trim();
            if (rest.length >= 30) {
                const next = `${prefix}${rest}`;
                if ('content' in message) message.content = next;
                else message.text = next;
            } else {
                keep[index] = false;
            }
            continue;
        }
        kept.push(content);
        keptByName.set(speaker, kept);
    }
    return source.filter((_, index) => keep[index]);
}

/**
 * Petunjuk positif tanpa mengutip pembuka lama. Kutipan lama justru
 * memperkuat pola yang ingin dihindari.
 * Hanya pesan terbaru yang dipindai: duplikat lama yang sudah tidak ada di
 * window percakapan tidak boleh mengunci guard selamanya.
 * @param {{role:string, content?:string, text?:string}[]} history
 * @param {number} [limit]
 * @param {number} [window]
 */
export function buildRepetitionHint(history, limit = 4, window = 16, speakers = []) {
    const source = Array.isArray(history) ? history.slice(-window) : [];
    const openings = [];
    const seenBySpeaker = new Map();
    let duplicate = false;
    for (let index = source.length - 1; index >= 0; index--) {
        const message = source[index];
        if (message?.role === 'user') continue;
        const content = String(message?.content ?? message?.text ?? '');
        if (!content.trim()) continue;
        const opening = firstSentence(speakerBody(content, speakers));
        if (!opening) continue;
        const speaker = String(message?.name || '');
        const seen = seenBySpeaker.get(speaker) || [];
        if (seen.some((existing) => isNearDuplicate(opening, existing))) {
            duplicate = true;
            continue;
        }
        seen.push(opening);
        seenBySpeaker.set(speaker, seen);
        if (openings.length < limit) openings.unshift(opening);
    }
    return {
        openings,
        // Guard hanya aktif jika benar-benar ada pembuka yang berulang,
        // bukan setiap kali ada balasan assistant.
        text: duplicate
            ? 'OPENING VARIATION: choose a different kind of beat from the last reply. Do not repeat or paraphrase actions that are already complete; advance the scene with one new concrete detail.'
            : '',
    };
}
