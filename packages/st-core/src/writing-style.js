// Writing style — menerjemahkan pilihan "Writing style" editor plot menjadi
// aturan prompt. Murni JS agar bisa diuji. Lisensi turunan: AGPL-3.0.

/**
 * @typedef {Object} WritingStyle
 * @property {string} name
 * @property {string} desc - Deskripsi singkat untuk UI editor.
 * @property {string} rule - Instruksi positif untuk model.
 */

export const WRITING_STYLES = [
    {
        name: 'Balanced',
        desc: 'Dialogue and narration in even measure.',
        rule: 'Balance dialogue and narration in even measure. Reply in two to four short paragraphs.',
    },
    {
        name: 'Cinematic',
        desc: 'Longer scene-setting, slower pacing.',
        rule: 'Write cinematically: longer scene-setting, concrete sensory detail, and a slower pace. Reply in four to six paragraphs.',
    },
    {
        name: 'Concise',
        desc: 'Short replies that keep the story moving.',
        rule: 'Be concise: short replies of one to two paragraphs that keep the story moving and skip filler.',
    },
    {
        name: 'Poetic',
        desc: 'Figurative, mood-first language.',
        rule: 'Write in figurative, mood-first language with attention to rhythm and imagery, while staying clear about what happens.',
    },
];

const BY_NAME = new Map(WRITING_STYLES.map((style) => [style.name.toLowerCase(), style]));

/**
 * Normalisasi nama gaya. Mengembalikan null bila tidak dikenal.
 * @param {unknown} value
 * @returns {WritingStyle|null}
 */
export function resolveWritingStyle(value) {
    const key = String(value ?? '').trim().toLowerCase();
    if (!key) return null;
    return BY_NAME.get(key) || null;
}

/**
 * Bangun pesan system untuk gaya tulis. Kosong bila gaya tidak dikenal,
 * supaya plot lama tanpa gaya tidak mengubah prompt.
 * @param {unknown} value
 * @returns {string}
 */
export function buildWritingStyleRules(value) {
    const style = resolveWritingStyle(value);
    if (!style) return '';
    return `WRITING STYLE (required): ${style.rule}`;
}
