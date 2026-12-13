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
 * @property {boolean} [matchWholeWords]
 * @property {boolean} [caseSensitive]
 * @property {boolean} [useGroupScoring]
 * @property {number} [currentTurn] - Turn saat ini untuk timed effects (handler mengisi dari panjang history).
 * @property {string} [probabilitySeed] - Seed sesi untuk probabilitas deterministik (default '').
 */

/**
 * @typedef {Object} WorldInfoState
 * @property {Map<string, {stickyRemaining:number, cooldownRemaining:number, delayRemaining:number, elapsed:number}>} active
 * @property {number} [turn] - Jumlah panggilan selectWorldInfo pada sesi ini (untuk timed/determinisme).
 */

/**
 * Buat state baru.
 * @returns {WorldInfoState}
 */
export function createWorldInfoState() {
    return { active: new Map(), turn: 0 };
}

/** FNV-1a 32-bit: hash stabil untuk probabilitas deterministik per sesi. */
function hashSeed(value) {
    let hash = 2166136261;
    for (const ch of String(value || '')) {
        hash ^= ch.charCodeAt(0);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
}

// =====================================================================
// Registry state per sesi: bounded (LRU + TTL) agar Map tidak tumbuh
// tanpa batas di proses lama. Ketukan terakhir memperbarui posisi LRU.
// =====================================================================

export const SESSION_STATES_LIMIT = Number(process.env.YUME_SESSION_STATES_LIMIT || 512);
export const SESSION_STATES_TTL_MS = Number(process.env.YUME_SESSION_STATES_TTL_MS || 30 * 60 * 1000);

/**
 * Registry Map dengan eviction LRU + TTL.
 * @param {object} [options]
 * @param {number} [options.limit]
 * @param {number} [options.ttlMs]
 * @param {() => number} [options.now] - jam injeksi untuk test.
 */
export function createSessionStates(options = {}) {
    const limit = Math.max(1, Number(options.limit) || SESSION_STATES_LIMIT);
    const ttlMs = Math.max(0, Number(options.ttlMs) || SESSION_STATES_TTL_MS);
    const nowFn = typeof options.now === 'function' ? options.now : () => Date.now();
    const entries = new Map(); // key -> { state, lastUsed }

    function sweep(now) {
        if (ttlMs <= 0) return;
        for (const [key, entry] of entries) {
            if (now - entry.lastUsed > ttlMs) entries.delete(key);
        }
    }

    /** Ambil (atau buat) state untuk key; memperbarui LRU. */
    function get(key) {
        const id = String(key || '__default__');
        const now = nowFn();
        sweep(now);
        const existing = entries.get(id);
        if (existing) {
            entries.delete(id);
            existing.lastUsed = now;
            entries.set(id, existing);
            return existing.state;
        }
        const state = createWorldInfoState();
        entries.set(id, { state, lastUsed: now });
        while (entries.size > limit) {
            const oldest = entries.keys().next().value;
            if (oldest === undefined) break;
            entries.delete(oldest);
        }
        return state;
    }

    return {
        get,
        size: () => entries.size,
        has: (key) => entries.has(String(key || '__default__')),
        delete: (key) => entries.delete(String(key || '__default__')),
        clear: () => entries.clear(),
        keys: () => [...entries.keys()],
    };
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
        currentTurn,
        probabilitySeed = '',
    } = options;

    const text = scanText || '';
    // Turn sesi: naik setiap panggilan. currentTurn eksplisit dari caller
    // (handler memakai panjang history) menang; selain itu pakai counter sesi.
    if (typeof state.turn !== 'number') state.turn = 0;
    const turn = Number.isFinite(Number(currentTurn)) && currentTurn !== undefined && currentTurn !== null
        ? Number(currentTurn)
        : state.turn;
    state.turn = turn + 1;

    const selected = new Map();
    // Kunci yang sudah ada SEBELUM panggilan ini: hanya entri inilah yang
    // di-tick di akhir panggilan (entri baru terpicu tidak dikurangi).
    const preTickKeys = new Set(state.active.keys());

    /**
     * @param {WorldInfoEntry} e
     * @param {boolean} isSticky
     * @param {number} [delayRemaining] - sisa delay saat aktivasi (0 bila delay sudah habis)
     */
    function activate(e, isSticky, delayRemaining = 0) {
        const firstKey = keysOf(e)[0] || e.comment || Math.random().toString(36).slice(2);
        selected.set(firstKey, e);
        const prev = state.active.get(firstKey);
        state.active.set(firstKey, {
            stickyRemaining: isSticky ? (e.sticky || 0) : (prev?.stickyRemaining || 0),
            cooldownRemaining: isSticky ? (e.cooldown || 0) : (prev?.cooldownRemaining || 0),
            delayRemaining,
            elapsed: prev?.elapsed || 0,
        });
    }

    // 2. Evaluasi tiap entri. CATATAN URUTAN: evaluasi DULU (sticky yang
    //    masih >0 aktif), tick pengurang di AKHIR panggilan — jadi
    //    sticky=1 bertahan tepat satu turn berikutnya (bukan mati seketika).
    for (const e of entries || []) {
        const firstKey = keysOf(e)[0];
        const st = firstKey ? state.active.get(firstKey) : undefined;

        // Constant selalu aktif (delay tidak berlaku untuk constant).
        if (e.constant) {
            activate(e, false, st?.delayRemaining || 0);
            continue;
        }

        // Sticky masih aktif.
        if (st && st.stickyRemaining > 0) {
            activate(e, false, st.delayRemaining || 0);
            continue;
        }

        // Cooldown: entri tidak bisa terpicu lagi sampai habis.
        if (st && st.cooldownRemaining > 0) continue;

        // Selective / key match.
        const isSelective = e.selective !== undefined ? e.selective : keysOf(e).length > 0;
        if (!isSelective) continue;

        const matched = keysOf(e).some((k) => keyMatches(k, text, e.matchWholeWords ?? matchWholeWords, e.caseSensitive ?? caseSensitive));
        if (!matched) continue;

        // Delay: penghitung per sesi. "Jumlah pesan sebelum bisa aktif":
        // setiap turn yang COCOK mengurangi sisa; entri aktif hanya bila
        // sisa SEBELUM pengurangan sudah 0 (delay=2 → aktif di turn cocok
        // ke-3). (Dulu gerbang statis: entri ber-delay tidak pernah muncul.)
        const delayTarget = Math.max(0, Number(e.delay) || 0);
        const prevDelay = st ? (st.delayRemaining ?? delayTarget) : delayTarget;
        if (prevDelay > 0) {
            if (firstKey) {
                state.active.set(firstKey, {
                    stickyRemaining: st?.stickyRemaining || 0,
                    cooldownRemaining: st?.cooldownRemaining || 0,
                    delayRemaining: prevDelay - 1,
                    elapsed: (st?.elapsed || 0) + 1,
                });
            }
            continue;
        }

        // Probability deterministik per sesi: hash(seed, firstKey, turn)
        // — hasil sama untuk sesi+turn yang sama, tanpa Math.random().
        const prob = e.probability === undefined ? 100 : e.probability;
        if (prob < 100) {
            const roll = hashSeed(`${probabilitySeed}|${firstKey}|${turn}`) % 100;
            if (roll >= prob) continue;
        }

        activate(e, true, 0);
    }

    // Tick di AKHIR panggilan (bukan awal seperti dulu): kurangi sticky/
    // cooldown dari entri yang terpicu pada turn-turn SEBELUMNYA.
    // Entri yang baru saja terpicu turn ini (kunci tidak ada di snapshot
    // preTickKeys) tidak dikurangi — nilainya penuh sampai turn berikutnya.
    for (const [key, st] of [...state.active.entries()]) {
        if (!preTickKeys.has(key)) continue;
        // delayRemaining TIDAK dikurangi di sini: ia hanya bergerak saat
        // turn yang cocok (jalur delay di evaluasi). Menguranginya di tick
        // akhir akan menghitung delay dua kali per turn.
        if (st.cooldownRemaining > 0) st.cooldownRemaining--;
        if (st.stickyRemaining > 0) st.stickyRemaining--;
        // Entri yang sedang menunggu delay (delayRemaining terdefinisi, dari
        // jalur delay turn ini) tidak boleh dihapus tick akhir.
        if (st.stickyRemaining <= 0 && st.cooldownRemaining <= 0 && st.delayRemaining === undefined) {
            state.active.delete(key);
        }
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
    //    Entri TANPA grup dikecualikan dari eliminasi (dulu semuanya masuk
    //    grup '__none__' sehingga hanya satu yang bertahan).
    let list = [...selected.values()];
    if (useGroupScoring) {
        const groups = new Map();
        const ungrouped = [];
        for (const e of list) {
            const g = e.group ? String(e.group) : '';
            if (!g) { ungrouped.push(e); continue; }
            const cur = groups.get(g);
            const weight = e.groupWeight ?? e.order ?? 0;
            if (!cur || weight > cur.weight) groups.set(g, { e, weight });
        }
        list = [...ungrouped, ...[...groups.values()].map((x) => x.e)];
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