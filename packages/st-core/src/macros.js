// Macros penuh — tanpa dependensi.
// Mendukung pemisah argumen :: atau :.
// Lisensi turunan: AGPL-3.0.

/**
 * @typedef {Object} MacroContext
 * @property {string} [char]
 * @property {string} [user]
 * @property {string} [charDescription]
 * @property {string} [persona]
 * @property {Record<string, string|number>} [vars] - Variabel yang dimutasi setvar/getvar.
 * @property {(name:string)=>string} [readFile] - Pembaca file opsional (browser: kosong).
 */

/**
 * Pisahkan argumen (mendukung :: dan :).
 * @param {string} arg
 * @returns {string[]}
 */
function splitArgs(arg) {
    if (!arg) return [];
    return arg.includes('::') ? arg.split('::') : arg.split(':');
}

/**
 * Ambil acak dari daftar.
 * @param {string[]} args
 * @returns {string}
 */
function pickRandom(args) {
    if (args.length === 0) return '';
    return args[Math.floor(Math.random() * args.length)];
}

/**
 * Roll dadu (d20, 2d6+3, atau angka).
 * @param {string} expr
 * @returns {number}
 */
function rollDice(expr) {
    const m = /^(\d*)d(\d+)([+-]\d+)?$/.exec((expr || '').trim());
    if (!m) {
        const n = Number(expr);
        return Number.isFinite(n) ? n : 0;
    }
    const count = Math.min(Number(m[1] || 1), 100);
    const sides = Number(m[2]);
    const mod = Number(m[3] || 0);
    let total = mod;
    for (let i = 0; i < count; i++) total += 1 + Math.floor(Math.random() * sides);
    return total;
}

/**
 * Proses satu macro.
 * @param {string} name
 * @param {string} arg
 * @param {MacroContext} ctx
 * @returns {string}
 */
function handleMacro(name, arg, ctx) {
    const vars = ctx.vars || (ctx.vars = {});
    const args = splitArgs(arg);

    switch (name) {
        case 'char': return ctx.char || 'Assistant';
        case 'character': return ctx.char || 'Assistant';
        case 'charname': return ctx.char || 'Assistant';
        case 'user': return ctx.user || 'User';
        case 'username': return ctx.user || 'User';
        case 'chardescription': return ctx.charDescription || '';
        case 'persona': return ctx.persona || '';
        case 'newline': return '\n';
        case 'space': return ' ';
        case 'noop': return '';
        case 'trim': return (arg || '').trim();
        case 'tolower': return (arg || '').toLowerCase();
        case 'toupper': return (arg || '').toUpperCase();
        case 'time': return new Date().toLocaleTimeString();
        case 'date': return new Date().toLocaleDateString();
        case 'datetime': return new Date().toLocaleString();
        case 'isotime': return new Date().toISOString();
        case 'weekday': return new Date().toLocaleDateString(undefined, { weekday: 'long' });
        case 'random': return args.length ? pickRandom(args) : String(Math.random());
        case 'pick': return pickRandom(args);
        case 'roll': return String(rollDice(arg || 'd20'));

        // Variabel
        case 'setvar': {
            if (args.length >= 2) vars[args[0]] = args.slice(1).join(arg.includes('::') ? '::' : ':');
            return '';
        }
        case 'getvar': return String(vars[args[0]] ?? '');
        case 'isvar': return args[0] in vars ? 'true' : 'false';
        case 'addvar': {
            const cur = Number(vars[args[0]] || 0);
            vars[args[0]] = cur + Number(args[1] || 0);
            return '';
        }
        case 'incvar': {
            vars[args[0]] = Number(vars[args[0]] || 0) + 1;
            return '';
        }
        case 'decvar': {
            vars[args[0]] = Number(vars[args[0]] || 0) - 1;
            return '';
        }

        // Lingkungan & file
        case 'env': {
            const p = /** @type {any} */ (globalThis).process;
            if (p?.env?.YUME_ALLOW_ENV_MACROS !== '1') return '';
            const name = args[0];
            const allow = String(p.env.YUME_ENV_MACRO_ALLOW || '')
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean);
            if (!name || !allow.includes(name)) return '';
            const value = p.env[name];
            return value === undefined ? '' : String(value);
        }
        case 'file': return ctx.readFile ? ctx.readFile(args[0] || '') : '';

        default: return `{{${name}${arg ? ':' + arg : ''}}}`;
    }
}

/**
 * Memperluas macro pada teks.
 * @param {string} text
 * @param {MacroContext} ctx
 * @returns {string}
 */
export function expandMacros(text, ctx = {}) {
    if (!text) return '';
    return text.replace(/\{\{([a-zA-Z0-9_]+)(?::+([^}]*))?\}\}/g, (full, name, arg) => {
        try {
            return handleMacro(name.toLowerCase(), arg || '', ctx);
        } catch {
            return full;
        }
    });
}

/**
 * Makro yang DIIZINKAN dari konten history (pesan user/assistant lama).
 * Hanya substitusi identitas + dadu — TIDAK ada mutasi vars, env, file,
 * waktu, atau random dari teks percakapan. Makro lain dibiarkan literal.
 * Ini menutup prompt-injection lewat history (`{{setvar}}` di pesan user
 * tidak lagi memengaruhi blok prompt sesudahnya).
 */
export const HISTORY_MACRO_ALLOWLIST = new Set([
    'char', 'character', 'charname',
    'user', 'username',
    'roll', 'random', 'pick',
]);

/**
 * Expand HANYA makro allowlist pada konten history.
 * @param {string} text
 * @param {MacroContext} ctx
 * @returns {string}
 */
export function expandHistoryContent(text, ctx = {}) {
    if (!text) return '';
    return text.replace(/\{\{([a-zA-Z0-9_]+)(?::+([^}]*))?\}\}/g, (full, name, arg) => {
        const key = name.toLowerCase();
        if (!HISTORY_MACRO_ALLOWLIST.has(key)) return full;
        try {
            return handleMacro(key, arg || '', ctx);
        } catch {
            return full;
        }
    });
}