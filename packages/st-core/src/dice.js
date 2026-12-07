// Dice rolls — plugin dadu untuk chat.
// Pemain menulis /roll 1d20 atau /roll 2d6+3. Hasil dilempar deterministik
// dari seed agar bisa diuji, lalu diberitahu ke model sebagai fakta adegan.
// Murni JS. Lisensi turunan: AGPL-3.0.

const ROLL_SYNTAX = /^\/roll\s+(\d{1,2})d(\d{1,3})(?:\s*([+-])\s*(\d{1,3}))?\s*$/i;

/**
 * @typedef {Object} RollRequest
 * @property {number} count - Jumlah dadu (1..20).
 * @property {number} sides - Sisi dadu (2..1000).
 * @property {number} modifier - Penambah/pengurang.
 */

/**
 * @typedef {Object} RollResult
 * @property {RollRequest} request
 * @property {number[]} rolls
 * @property {number} total
 * @property {string} text - Kalimat hasil untuk pemain dan model.
 */

/**
 * Parsing perintah /roll. Mengembalikan null bila bukan perintah yang valid.
 * @param {string} message
 * @returns {RollRequest|null}
 */
export function parseRoll(message) {
    const text = String(message ?? '').trim();
    if (!text) return null;
    const match = text.match(ROLL_SYNTAX);
    if (!match) return null;
    const count = Number(match[1]);
    const sides = Number(match[2]);
    const modifier = match[3] ? (match[3] === '-' ? -1 : 1) * Number(match[4]) : 0;
    if (count < 1 || count > 20) return null;
    if (sides < 2 || sides > 1000) return null;
    return { count, sides, modifier };
}

/** PRNG deterministik (mulberry32) supaya hasil bisa diuji. */
function seededRandom(seed) {
    let state = (Number(seed) >>> 0) || 1;
    return () => {
        state = (state + 0x6D2B79F5) >>> 0;
        let value = state;
        value = Math.imul(value ^ (value >>> 15), value | 1);
        value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * True bila pesan berupa perintah dadu yang valid.
 * @param {string} message
 * @returns {boolean}
 */
export function isRollCommand(message) {
    return parseRoll(message) !== null;
}

/**
 * Lempar dadu.
 * @param {string} message - Pesan pemain, mis. "/roll 2d6+1".
 * @param {number} [seed] - Seed deterministik (default: waktu sekarang).
 * @returns {RollResult|null}
 */
export function rollDice(message, seed = Date.now()) {
    const request = parseRoll(message);
    if (!request) return null;
    const random = seededRandom(seed);
    const rolls = Array.from({ length: request.count }, () => 1 + Math.floor(random() * request.sides));
    const total = rolls.reduce((sum, value) => sum + value, 0) + request.modifier;
    const notation = `${request.count}d${request.sides}${request.modifier ? (request.modifier > 0 ? `+${request.modifier}` : request.modifier) : ''}`;
    const detail = rolls.length > 1 ? ` (${rolls.join(', ')})` : '';
    return {
        request,
        rolls,
        total,
        text: `[Dice roll ${notation}: ${total}${detail}]`,
    };
}
