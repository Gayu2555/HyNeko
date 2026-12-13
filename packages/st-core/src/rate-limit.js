// Rate-limit in-memory untuk endpoint sensitif (login/register).
// Batas per jendela waktu tetap (fixed window) per (bucket, kunci).
// Brutforce login di-throttle berdasarkan IP + email; register berdasarkan IP saja.
// Murni JS agar bisa diuji node:test tanpa TypeScript/Nitro.

const buckets = new Map();

// Bersihkan jendela kedaluwarsa secara oportunistik agar Map tidak tumbuh tanpa batas.
const SWEEP_INTERVAL_MS = 60_000;
let lastSweep = Date.now();

function sweep(now) {
    if (now - lastSweep < SWEEP_INTERVAL_MS) return;
    lastSweep = now;
    for (const [key, bucket] of buckets) {
        if (bucket.resetAt <= now) buckets.delete(key);
    }
}

/**
 * Cek dan catat satu percobaan pada jendela sekarang.
 * @param {string} bucket
 * @param {string} key
 * @param {number} limit
 * @param {number} windowMs
 * @param {number} [now]
 * @returns {{allowed: boolean, remaining: number, retryAfterSeconds: number}}
 */
export function checkRateLimit(bucket, key, limit, windowMs, now = Date.now()) {
    if (limit <= 0) return { allowed: true, remaining: Number.POSITIVE_INFINITY, retryAfterSeconds: 0 };
    sweep(now);
    const mapKey = `${bucket}:${key}`;
    let entry = buckets.get(mapKey);
    if (!entry || entry.resetAt <= now) {
        entry = { count: 0, resetAt: now + windowMs };
        buckets.set(mapKey, entry);
    }
    entry.count++;
    if (entry.count > limit) {
        return {
            allowed: false,
            remaining: 0,
            retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
        };
    }
    return { allowed: true, remaining: limit - entry.count, retryAfterSeconds: 0 };
}

/** Reset hitungan (mis. setelah login berhasil) agar pengguna sah tidak terkunci. */
export function resetRateLimit(bucket, key) {
    buckets.delete(`${bucket}:${key}`);
}

/** Untuk unit test: kosongkan seluruh state. */
export function resetAllRateLimits() {
    buckets.clear();
    lastSweep = Date.now();
}

// Konfigurasi dari env agar deployment bisa menyesuaikan tanpa rebuild.
export const LOGIN_RATE_LIMIT = Number(process.env.YUME_LOGIN_RATE_LIMIT || 10);
export const LOGIN_RATE_WINDOW_MS = Number(process.env.YUME_LOGIN_RATE_WINDOW_MS || 15 * 60 * 1000);
export const REGISTER_RATE_LIMIT = Number(process.env.YUME_REGISTER_RATE_LIMIT || 5);
export const REGISTER_RATE_WINDOW_MS = Number(process.env.YUME_REGISTER_RATE_WINDOW_MS || 60 * 60 * 1000);
// Endpoint LLM mahal (generate/architect/pulse/…): per user, default longgar
// untuk pemakaian normal (chat aktif) tetapi menahan skrip abusive.
export const LLM_RATE_LIMIT = Number(process.env.YUME_LLM_RATE_LIMIT || 120);
export const LLM_RATE_WINDOW_MS = Number(process.env.YUME_LLM_RATE_WINDOW_MS || 60 * 1000);
