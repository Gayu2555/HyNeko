// Utilitas murni untuk scene director: hashing deterministik, lokasi,
// dan pencocokan nama. Dipisah dari scene-director.js agar file inti
// tetap fokus pada tick dunia (grounding + kehadiran NPC).

export const GENERIC_LOCATIONS = new Set([
    'room', 'scene', 'dark', 'darkness', 'silence', 'crowd', 'shadows', 'shadow',
    'corner', 'distance', 'place', 'area', 'building', 'street', 'streets',
]);

export const QUEST_STAGES = ['Investigate the disturbance', 'Choose a side', 'Confront the source', 'Deal with the consequences'];

export function hashString(value) {
    let hash = 2166136261;
    for (const ch of String(value || '')) {
        hash ^= ch.charCodeAt(0);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
}

export function mulberry32(seed) {
    let state = seed >>> 0;
    return function random() {
        state = (state + 0x6D2B79F5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export function normalizeLocation(value) {
    const location = String(value || '').trim().replace(/[.,;!?]+$/, '');
    if (location.length < 3) return '';
    if (GENERIC_LOCATIONS.has(location.toLowerCase())) return '';
    return location;
}

export function recentText(history, limit = 4) {
    return (history || []).slice(-limit).map((message) => String(message?.content || '')).join('\n');
}

export function escapeRegExp(value) {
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

export function round2(value) {
    return Math.round(value * 100) / 100;
}
