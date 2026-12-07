// World Info engine penuh — tanpa dependensi.
// Fitur: constant, selective, position, order, depth, recursion,
// budget, sticky, cooldown, delay, probability, group scoring,
// match whole words, case sensitivity, scan depth.
// Lisensi turunan: AGPL-3.0.

/**
 * @typedef {Object} WorldInfoEntry
 * @property {string|string[]} [key] - Kata kunci pemicu.
 * @property {string|string[]} [keyword] - Alias kata kunci (format sourcebook).
 * @property {string|string[]} [keys] - Alias kata kunci.
 * @property {string} content
 * @property {string} [comment]
 * @property {boolean} [constant] - Selalu aktif.
 * @property {boolean} [selective] - Aktif hanya bila kunci cocok (default true bila ada key).
 * @property {number} [order] - Prioritas (kecil = lebih awal).
 * @property {'before'|'after'} [position]
 * @property {number} [depth] - Kedalaman maksimum untuk konten ini (opsional).
 * @property {number} [probability] - Peluang aktivasi 0-100 (default 100).
 * @property {number} [sticky] - Jumlah pesan tetap aktif setelah terpicu.
 * @property {number} [cooldown] - Jumlah pesan sebelum bisa terpicu lagi.
 * @property {number} [delay] - Jumlah pesan sebelum bisa aktif.
 * @property {boolean} [matchWholeWords]
 * @property {boolean} [caseSensitive]
 * @property {string} [group] - Nama grup untuk group scoring.
 * @property {number} [groupWeight]
 * @property {{start:number, end:number, content:string}[]} [timed] - Efek berwaktu (turn).
 */

/**
 * @typedef {Object} WorldInfoOptions
 * @property {number} [budget] - Batas karakter total (0 = tanpa batas).
 * @property {number} [maxDepth] - Kedalaman rekursi global (default 4).
 * @property {number} [scanDepth] - Jumlah pesan terakhir yang dipindai (default 4).
 * @property {boolean} [matchWholeWords]
 * @property {boolean} [caseSensitive]
 * @property {boolean} [useGroupScoring]
 * @property {number} [currentTurn] - Turn saat ini untuk timed effects.
 */

/**
 * @typedef {Object} WorldInfoState
 * @property {Map<string, {stickyRemaining:number, cooldownRemaining:number}>} active
 */

/**
 * Buat state baru.
 * @returns {WorldInfoState}
 */
export function createWorldInfoState() {
    return { active: new Map() };
}

/**
 * Cek apakah kunci cocok dengan teks.
 * @param {string} key
 * @param {string} text
 * @param {boolean} wholeWords
 * @param {boolean} caseSensitive
 * @returns {boolean}
 */
function keyMatches(key, text, wholeWords, caseSensitive) {
    if (!key) return false;
    const k = caseSensitive ? key : key.toLowerCase();
    const t = caseSensitive ? text : text.toLowerCase();
    if (!wholeWords) return t.includes(k);
    const escaped = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}\\b`).test(t);
}

/**
 * Kumpulkan kunci dari entri.
 * @param {WorldInfoEntry} e
 * @returns {string[]}
 */
function keysOf(e) {
    const raw = e.key ?? e.keyword ?? e.keys;
    if (Array.isArray(raw)) return raw.filter(Boolean);
    return raw ? [raw] : [];
}

/**
 * Pilih entri world info yang relevan (engine penuh).
 * @param {WorldInfoEntry[]} entries
 * @param {string} scanText - Teks yang dipindai (gabungan pesan terakhir).
 * @param {WorldInfoOptions} [options]
 * @param {WorldInfoState} [state] - State sticky/cooldown (opsional, akan dimutasi).
 * @returns {{before: WorldInfoEntry[], after: WorldInfoEntry[]}}
 */
export function selectWorldInfo(entries, scanText, options = {}, state = createWorldInfoState()) {
    const {
        budget = 0,
        maxDepth = 4,
        matchWholeWords = false,
        caseSensitive = false,
        useGroupScoring = false,
        currentTurn = 0,
    } = options;

    const text = scanText || '';

    // 1. Perbarui state sticky/cooldown.
    for (const [key, st] of state.active) {
        if (st.cooldownRemaining > 0) st.cooldownRemaining--;
        if (st.stickyRemaining > 0) st.stickyRemaining--;
        if (st.stickyRemaining <= 0 && st.cooldownRemaining <= 0) {
            state.active.delete(key);
        }
    }

    const selected = new Map();

    /** @param {WorldInfoEntry} e */
    function activate(e, isSticky) {
        const firstKey = keysOf(e)[0] || e.comment || Math.random().toString(36).slice(2);
        selected.set(firstKey, e);
        if (isSticky) {
            state.active.set(firstKey, {
                stickyRemaining: e.sticky || 0,
                cooldownRemaining: e.cooldown || 0,
            });
        }
    }

    // 2. Evaluasi tiap entri.
    for (const e of entries || []) {
        const st = state.active.get(keysOf(e)[0]);

        // Constant selalu aktif.
        if (e.constant) {
            activate(e, false);
            continue;
        }

        // Sticky masih aktif.
        if (st && st.stickyRemaining > 0) {
            activate(e, false);
            continue;
        }

        // Cooldown / delay.
        if (st && st.cooldownRemaining > 0) continue;
        if (e.delay && e.delay > 0) continue;

        // Selective / key match.
        const isSelective = e.selective !== undefined ? e.selective : keysOf(e).length > 0;
        if (!isSelective) continue;

        const matched = keysOf(e).some((k) => keyMatches(k, text, e.matchWholeWords ?? matchWholeWords, e.caseSensitive ?? caseSensitive));
        if (!matched) continue;

        // Probability.
        const prob = e.probability === undefined ? 100 : e.probability;
        if (prob < 100 && Math.random() * 100 >= prob) continue;

        activate(e, true);
    }

    // 3. Rekursi: cari kunci lain di dalam konten terpilih.
    let queue = [...selected.values()];
    let depth = 0;
    while (queue.length > 0 && depth < maxDepth) {
        const next = [];
        for (const current of queue) {
            const currentDepth = current.depth === undefined ? maxDepth : current.depth;
            if (depth >= currentDepth) continue;
            for (const e of entries || []) {
                const firstKey = keysOf(e)[0];
                if (!firstKey || selected.has(firstKey)) continue;
                if (e.constant) continue;
                const hit = keysOf(e).some((k) => keyMatches(k, current.content, e.matchWholeWords ?? matchWholeWords, e.caseSensitive ?? caseSensitive));
                if (hit) {
                    activate(e, false);
                    next.push(e);
                }
            }
        }
        queue = next;
        depth++;
    }

    // 4. Group scoring (opsional): pilih skor tertinggi per grup.
    let list = [...selected.values()];
    if (useGroupScoring) {
        const groups = new Map();
        for (const e of list) {
            const g = e.group || '__none__';
            const cur = groups.get(g);
            const weight = e.groupWeight || e.order || 0;
            if (!cur || weight > cur.weight) groups.set(g, { e, weight });
        }
        list = [...groups.values()].map((x) => x.e);
    }

    // 5. Timed effects: tambahkan konten bila currentTurn dalam rentang.
    const timedEntries = [];
    for (const e of entries || []) {
        if (!Array.isArray(e.timed)) continue;
        for (const t of e.timed) {
            if (currentTurn >= t.start && currentTurn <= t.end) {
                timedEntries.push({ key: `timed:${t.start}-${t.end}`, content: t.content, order: e.order || 0, position: e.position || 'before' });
            }
        }
    }
    list = list.concat(timedEntries);

    // 6. Urutkan + budget.
    list.sort((a, b) => (a.order || 0) - (b.order || 0));
    if (budget > 0) {
        let used = 0;
        list = list.filter((e) => {
            used += e.content.length;
            return used <= budget;
        });
    }

    return {
        before: list.filter((e) => (e.position || 'before') === 'before'),
        after: list.filter((e) => (e.position || 'before') === 'after'),
    };
}