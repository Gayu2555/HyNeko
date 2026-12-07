// Roleplay Style flags — menerjemahkan toggle editor plot menjadi aturan prompt.
// Murni JS agar bisa diuji dan dipakai server. Lisensi turunan: AGPL-3.0.

/**
 * @typedef {Object} StyleFlagDefinition
 * @property {string} key
 * @property {string} label
 * @property {string} rule - Instruksi positif saat flag aktif.
 */

/** @type {StyleFlagDefinition[]} */
export const ENVIRONMENT_FLAGS = [
    { key: 'date', label: 'Date', rule: 'State the in-story date when a scene starts or the day changes.' },
    { key: 'time', label: 'Time', rule: 'Track and mention the time of day as the scene moves on.' },
    { key: 'place', label: 'Place', rule: 'Name the current location clearly whenever the characters move.' },
    { key: 'weather', label: 'Weather', rule: 'Reflect the weather in the scene and in what characters notice.' },
    { key: 'scene', label: 'Scene', rule: 'Open new scenes with a short sensory description of the surroundings.' },
];

/** @type {StyleFlagDefinition[]} */
export const CHARACTER_FLAGS = [
    { key: 'mood', label: 'Mood', rule: 'Show each character\'s current mood through behaviour and tone, not by naming it.' },
    { key: 'condition', label: 'Condition', rule: 'Keep track of physical condition (tired, hurt, sick, drunk) and let it affect actions.' },
    { key: 'outfit', label: 'Outfit', rule: 'Keep track of what characters wear and mention it when it changes or matters.' },
    { key: 'position', label: 'Position', rule: 'Keep track of where characters stand or sit relative to each other.' },
    { key: 'goal', label: 'Goal', rule: 'Let each character act toward a concrete want within the scene.' },
    { key: 'relationship', label: 'Relationship', rule: 'Show how characters feel about each other through subtext and small gestures.' },
];

/** @type {StyleFlagDefinition[]} */
export const STYLE_FLAGS = [
    { key: 'userResponses', label: 'User Response Options', rule: 'End each reply with exactly three short suggested replies the user might say, each on its own line prefixed with "> ". Do not write the user\'s actual reply.' },
    ...ENVIRONMENT_FLAGS,
    ...CHARACTER_FLAGS,
];

const RULES_BY_KEY = new Map(STYLE_FLAGS.map((flag) => [flag.key, flag]));

/**
 * True bila flag dikenal dan aktif.
 * @param {unknown} flags
 * @param {string} key
 * @returns {boolean}
 */
export function isStyleFlagOn(flags, key) {
    return Boolean(flags && typeof flags === 'object' && RULES_BY_KEY.has(key) && flags[key] === true);
}

/**
 * Kunci flag yang aktif, dalam urutan kanonik.
 * @param {unknown} flags
 * @returns {string[]}
 */
export function activeStyleFlags(flags) {
    if (!flags || typeof flags !== 'object') return [];
    return STYLE_FLAGS.filter((flag) => flags[flag.key] === true).map((flag) => flag.key);
}

/**
 * Bangun pesan system untuk flag yang aktif.
 * Kosong bila tidak ada flag aktif, supaya prompt tunggal tidak berubah.
 * @param {unknown} flags
 * @returns {string}
 */
export function buildStyleRules(flags) {
    const active = activeStyleFlags(flags);
    if (!active.length) return '';
    const lines = active.map((key) => `- ${RULES_BY_KEY.get(key).rule}`);
    return [
        'ROLEPLAY STYLE (required):',
        'Apply every rule below consistently in each reply, without announcing or naming the rules:',
        ...lines,
    ].join('\n');
}
