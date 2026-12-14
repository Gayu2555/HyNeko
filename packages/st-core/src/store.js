// Document store — Postgres + Redis cache untuk st-core.
import { createHash, randomUUID } from 'node:crypto';
import { getPool, getRedis, isDbReady } from './db.js';
import { hashPassword, verifyPassword, generateSessionToken, normalizeEmail, normalizeUsername } from './auth.js';

const PREFIX = 'yume:doc:';
const TTL = 3600;

/** Umur sesi: 30 hari dalam milidetik. */
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Token sesi hanya disimpan sebagai hash SHA-256, tidak pernah mentah. */
function sessionTokenHash(token) {
    return createHash('sha256').update(String(token || '')).digest('hex');
}

/**
 * Cari pengguna berdasarkan email atau username (case-insensitive).
 * @param {{email?: string, username?: string}} query
 * @returns {Promise<any|null>}
 */
export async function findUser(query) {
    if (!isDbReady()) throw new Error('database belum siap');
    const pool = getPool();
    if (!pool) return null;
    const res = await pool.query(
        `SELECT id, email, username, password_hash, birth_date, created_at
         FROM users WHERE email = $1 OR username = $2 LIMIT 1`,
        [normalizeEmail(query.email), normalizeUsername(query.username)],
    );
    return res.rows[0] || null;
}

/**
 * Buat akun baru. Melempar error dengan .status untuk email/username yang sudah dipakai.
 * Akun PERTAMA otomatis mewarisi dokumen milik user 'default' (data sebelum login ada).
 * @param {{email: string, username: string, password: string, birthDate: string}} input
 * @returns {Promise<{user: any, inheritedDefault: boolean}>}
 */
export async function createUser(input) {
    if (!isDbReady()) throw new Error('database belum siap');
    const pool = getPool();
    if (!pool) throw new Error('database belum siap');
    const email = normalizeEmail(input.email);
    const username = normalizeUsername(input.username);
    const existing = await findUser({ email, username });
    if (existing) {
        const error = new Error(existing.email === email ? 'Email sudah terdaftar' : 'Username sudah dipakai');
        error.status = 409;
        throw error;
    }
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const count = await client.query('SELECT COUNT(*)::int AS n FROM users');
        const inherit = Number(count.rows[0]?.n) === 0;
        const id = randomUUID();
        const now = Date.now();
        await client.query(
            `INSERT INTO users (id, email, username, password_hash, birth_date, created_at)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [id, email, username, hashPassword(input.password), input.birthDate, now],
        );
        if (inherit) {
            // Pindahkan semua dokumen user 'default' ke akun pertama.
            await client.query(
                `UPDATE documents SET user_handle = $1 WHERE user_handle = 'default'`,
                [id],
            );
        }
        await client.query('COMMIT');
        const user = { id, email, username, birth_date: input.birthDate, created_at: now };
        return { user, inheritedDefault: inherit };
    } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
    } finally {
        client.release();
    }
}

/**
 * Login: verifikasi password, lalu buat sesi. Mengembalikan token mentah SEKALI
 * untuk dipasang di cookie HttpOnly; DB hanya menyimpan hash-nya.
 * @param {{email: string, password: string}} input
 * @returns {Promise<{user: any, token: string}|null>} null bila kredensial salah.
 */
export async function loginUser(input) {
    if (!isDbReady()) throw new Error('database belum siap');
    const user = await findUser({ email: input.email });
    // Selalu verifikasi (bahkan tanpa user) agar durasi tidak membocorkan ada/tidaknya email.
    const ok = verifyPassword(input.password, user ? user.password_hash : '');
    if (!user || !ok) return null;
    const pool = getPool();
    if (!pool) return null;
    const token = generateSessionToken();
    const now = Date.now();
    await pool.query(
        `INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES ($1, $2, $3, $4)`,
        [sessionTokenHash(token), user.id, now, now + SESSION_TTL_MS],
    );
    const { password_hash, ...safe } = user;
    return { user: safe, token };
}

/**
 * Ambil pengguna dari token sesi. Mengembalikan null bila tidak valid/kedaluwarsa.
 * @param {string} token
 * @returns {Promise<any|null>}
 */
export async function getUserBySession(token) {
    if (!isDbReady() || !token) return null;
    const pool = getPool();
    if (!pool) return null;
    const res = await pool.query(
        `SELECT u.id, u.email, u.username, u.birth_date, u.created_at, s.expires_at
         FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = $1`,
        [sessionTokenHash(token)],
    );
    const row = res.rows[0];
    if (!row) return null;
    if (Number(row.expires_at) <= Date.now()) {
        await pool.query('DELETE FROM sessions WHERE token_hash = $1', [sessionTokenHash(token)]).catch(() => {});
        return null;
    }
    delete row.expires_at;
    return row;
}

/**
 * Hapus sesi (logout).
 * @param {string} token
 */
export async function deleteSession(token) {
    if (!isDbReady() || !token) return;
    const pool = getPool();
    if (pool) await pool.query('DELETE FROM sessions WHERE token_hash = $1', [sessionTokenHash(token)]).catch(() => {});
}

/**
 * @param {string} user
 * @param {string} type
 * @param {string} id
 * @returns {string}
 */
function key(user, type, id) {
    return `${PREFIX}${user}:${type}:${id}`;
}

/**
 * Ambil dokumen.
 * @param {string} user
 * @param {string} type
 * @param {string} id
 * @returns {Promise<any|null>}
 */
export async function getDoc(user, type, id) {
    if (!isDbReady()) throw new Error('database belum siap');
    const k = key(user, type, id);
    try {
        const r = getRedis();
        if (r) {
            const hit = await r.get(k);
            if (hit) return JSON.parse(hit);
        }
    } catch { /* abaikan cache */ }

    const pool = getPool();
    if (!pool) return null;
    const res = await pool.query('SELECT data FROM documents WHERE user_handle=$1 AND type=$2 AND id=$3', [user, type, id]);
    if (!res.rows.length) return null;
    const data = res.rows[0].data;
    try {
        const r = getRedis();
        if (r) await r.set(k, JSON.stringify(data), { EX: TTL });
    } catch { /* abaikan */ }
    return data;
}

/**
 * Simpan dokumen.
 * @param {string} user
 * @param {string} type
 * @param {string} id
 * @param {any} data
 * @param {number} [expectedUpdatedAt] - Jika diisi, simpan hanya bila versi saat ini sama (optimistic locking).
 * @returns {Promise<{updatedAt:number}>}
 */
export async function saveDoc(user, type, id, data, expectedUpdatedAt) {
    if (!isDbReady()) throw new Error('database belum siap');
    const pool = getPool();
    if (!pool) return { updatedAt: 0 };
    const now = Date.now();
    if (expectedUpdatedAt !== undefined && expectedUpdatedAt !== null && Number.isFinite(Number(expectedUpdatedAt))) {
        const expected = Number(expectedUpdatedAt);
        const res = await pool.query(
            `UPDATE documents SET data=$4, updated_at=$5
             WHERE user_handle=$1 AND type=$2 AND id=$3 AND updated_at=$6`,
            [user, type, id, JSON.stringify(data), now, expected],
        );
        if (res.rowCount === 0) {
            const exists = await pool.query(
                'SELECT updated_at FROM documents WHERE user_handle=$1 AND type=$2 AND id=$3',
                [user, type, id],
            );
            if (exists.rows.length) {
                const error = new Error('dokumen sudah diubah di tempat lain; muat ulang sebelum menyimpan');
                error.status = 409;
                throw error;
            }
            await pool.query(
                `INSERT INTO documents (user_handle,type,id,data,created_at,updated_at)
                 VALUES ($1,$2,$3,$4,$5,$5)`,
                [user, type, id, JSON.stringify(data), now],
            );
        }
    } else {
        await pool.query(
            `INSERT INTO documents (user_handle,type,id,data,created_at,updated_at)
             VALUES ($1,$2,$3,$4,$5,$5)
             ON CONFLICT (user_handle,type,id) DO UPDATE SET data=EXCLUDED.data, updated_at=EXCLUDED.updated_at`,
            [user, type, id, JSON.stringify(data), now],
        );
    }
    try {
        const r = getRedis();
        if (r) await r.del(key(user, type, id));
    } catch { /* abaikan */ }
    return { updatedAt: now };
}

/**
 * Ambil dokumen + versi (updated_at).
 * @param {string} user
 * @param {string} type
 * @param {string} id
 * @returns {Promise<{data:any, updatedAt:number}|null>}
 */
export async function getDocWithMeta(user, type, id) {
    if (!isDbReady()) throw new Error('database belum siap');
    const pool = getPool();
    if (!pool) return null;
    const res = await pool.query(
        'SELECT data, updated_at FROM documents WHERE user_handle=$1 AND type=$2 AND id=$3',
        [user, type, id],
    );
    if (!res.rows.length) return null;
    return { data: res.rows[0].data, updatedAt: Number(res.rows[0].updated_at) || 0 };
}

/**
 * Hapus dokumen.
 * @param {string} user
 * @param {string} type
 * @param {string} id
 * @returns {Promise<void>}
 */
export async function deleteDoc(user, type, id) {
    if (!isDbReady()) throw new Error('database belum siap');
    const pool = getPool();
    if (pool) await pool.query('DELETE FROM documents WHERE user_handle=$1 AND type=$2 AND id=$3', [user, type, id]);
    try {
        const r = getRedis();
        if (r) await r.del(key(user, type, id));
    } catch { /* abaikan */ }
}

/**
 * Daftar id dokumen.
 * @param {string} user
 * @param {string} type
 * @returns {Promise<string[]>}
 */
export async function listDocs(user, type) {
    if (!isDbReady()) throw new Error('database belum siap');
    const pool = getPool();
    if (!pool) return [];
    const res = await pool.query('SELECT id FROM documents WHERE user_handle=$1 AND type=$2 ORDER BY id', [user, type]);
    return res.rows.map((r) => r.id);
}

/**
 * Daftar seluruh dokumen satu type beserta data + updated_at + status like
 * dalam SATU query (anti N+1). Menggantikan pola list → load per-id →
 * load dokumen like di klien.
 * @param {string} user
 * @param {string} type
 * @returns {Promise<{id:string, data:any, updatedAt:number, liked:boolean}[]>}
 */
export async function listData(user, type) {
    if (!isDbReady()) throw new Error('database belum siap');
    const pool = getPool();
    if (!pool) return [];
    const res = await pool.query(
        `SELECT d.id, d.data, d.updated_at,
                COALESCE(l.data->>'liked', 'false') = 'true' AS liked
         FROM documents d
         LEFT JOIN documents l
           ON l.user_handle = d.user_handle AND l.type = 'like' AND l.id = d.id
         WHERE d.user_handle = $1 AND d.type = $2
         ORDER BY d.updated_at DESC, d.id`,
        [user, type],
    );
    return res.rows.map((r) => ({
        id: r.id,
        data: r.data,
        updatedAt: Number(r.updated_at) || 0,
        liked: r.liked === true,
    }));
}

/**
 * Like disimpan di dokumen terpisah (type 'like', id = id plot/story)
 * sehingga menyimpan like TIDAK PERNAH menulis ulang dokumen plot.
 * Ini mencegah like menimpa suntingan plot yang belum disimpan.
 * @param {string} user
 * @param {string} plotId
 * @returns {Promise<boolean>}
 */
export async function getLiked(user, plotId) {
    const doc = await getDoc(user, 'like', plotId);
    return doc?.liked === true;
}

/**
 * Toggle like untuk sebuah plot/story.
 * @param {string} user
 * @param {string} plotId
 * @returns {Promise<{liked: boolean}>}
 */
export async function toggleLike(user, plotId) {
    const liked = !(await getLiked(user, plotId));
    await saveDoc(user, 'like', plotId, { liked });
    return { liked };
}

/**
 * Like disimpan sebagai dokumen terpisah (lihat toggleLike).
 * `plotDoc.likes` adalah angka warisan dari sebelum like dipisah; angka itu
 * dipakai apa adanya sebagai dasar, dan like terpisah ditambahkan sekali.
 * @param {any} plotDoc
 * @param {boolean} liked
 * @returns {number}
 */
export function countLikes(plotDoc, liked) {
    const legacy = Math.max(0, Number(plotDoc?.likes) || 0);
    return legacy + (liked ? 1 : 0);
}

/**
 * Dokumen turunan yang harus ikut terhapus saat induknya dihapus.
 * Chat memakai id yang sama dengan plot/story-nya.
 * @param {string} type
 * @returns {string[]}
 */
export function relatedDocTypes(type) {
    if (type === 'plot' || type === 'story') {
        return ['chat', 'chat_meta', 'world_state', 'npcs', 'snapshot', 'bookmark', 'like'];
    }
    if (type === 'chat') {
        return ['chat_meta', 'world_state', 'npcs', 'snapshot', 'bookmark'];
    }
    return [];
}

export function prettifyChatTitle(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    // Sudah terbaca (mengandung spasi): pakai apa adanya.
    if (/\s/.test(raw)) return raw;
    // Slug lama "pintu-yang-tidak-tertutup-rapat-mxde7y6n": pisah strip
    // suffix acak 6-8 char di akhir, ganti '-' dengan spasi, kapitalisasi
    // kata pertama. Bukan judul asli — hanya fallback tampilan terakhir.
    const withoutSuffix = raw.replace(/-[a-z0-9]{6,8}$/i, '');
    const words = withoutSuffix.split('-').map((word) => word.trim()).filter(Boolean);
    if (!words.length) return raw;
    const sentence = words.join(' ');
    return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

function chatPreviewText(messages) {
    if (!Array.isArray(messages)) return '';
    for (let index = messages.length - 1; index >= 0; index -= 1) {
        const message = messages[index];
        const text = String(message?.text || message?.content || '').replace(/\s+/g, ' ').trim();
        if (!text) continue;
        if (message?.role === 'user') return text;
        if (message?.role === 'character' || message?.role === 'assistant' || message?.role === 'narration') return text;
    }
    return '';
}

/**
 * Daftar chat + judul + cover/avatar plot induk + cuplikan pesan terakhir.
 * Satu query utama; preview diambil dari dokumen chat itu sendiri (tanpa
 * N+1 fetch terpisah di klien). Hanya chat yang masih punya plot/story
 * induk yang ditampilkan.
 * @param {string} user
 * @returns {Promise<{id: string, title: string, preview: string, coverClass: string, coverImage: string, avatar: string}[]>}
 */
export async function listChatsMeta(user) {
    if (!isDbReady()) throw new Error('database belum siap');
    const pool = getPool();
    if (!pool) return [];
    const res = await pool.query(
        `SELECT c.id, c.data AS chatData,
                COALESCE(NULLIF(m.data->>'title', ''), NULLIF(p.data->>'title', ''), NULLIF(p.data->>'name', ''), c.id) AS title,
                COALESCE(p.data->>'cover', '') AS coverClass,
                COALESCE(p.data->>'coverImage', '') AS coverImage,
                COALESCE(p.data->>'character'->>'avatar', (p.data->'characters'->0)->>'avatar', '') AS avatar
         FROM documents c
         LEFT JOIN documents m
           ON m.user_handle = c.user_handle AND m.type = 'chat_meta' AND m.id = c.id
         LEFT JOIN documents p
           ON p.user_handle = c.user_handle AND p.id = c.id AND p.type IN ('plot', 'story')
         WHERE c.user_handle = $1 AND c.type = 'chat'
           AND p.id IS NOT NULL
         ORDER BY c.updated_at DESC, c.id`,
        [user],
    );
    return res.rows.map((r) => ({
        id: r.id,
        title: prettifyChatTitle(r.title || r.id),
        preview: chatPreviewText(r.chatData),
        coverClass: String(r.coverClass || '').trim(),
        coverImage: String(r.coverImage || '').trim(),
        avatar: String(r.avatar || '').trim(),
    }));
}

/**
 * Id chat yang tidak punya plot/story induk (sisa plot yang sudah dihapus).
 * @param {string} user
 * @returns {Promise<string[]>}
 */
export async function listChatsWithoutPlot(user) {
    if (!isDbReady()) throw new Error('database belum siap');
    const pool = getPool();
    if (!pool) return [];
    const res = await pool.query(
        `SELECT c.id FROM documents c
         WHERE c.user_handle = $1 AND c.type = 'chat'
           AND NOT EXISTS (
             SELECT 1 FROM documents p
             WHERE p.user_handle = c.user_handle AND p.id = c.id
               AND p.type IN ('plot', 'story')
           )`,
        [user],
    );
    return res.rows.map((r) => r.id);
}

/**
 * Hapus chat tanpa plot beserta metadata/world state-nya. Digunakan manual oleh
 * tombol "Bersihkan data sisa"; tidak otomatis saat listing.
 * @param {string} user
 * @returns {Promise<number>}
 */
export async function deleteChatsWithoutPlot(user) {
    const ids = await listChatsWithoutPlot(user);
    for (const id of ids) {
        for (const related of relatedDocTypes('chat')) {
            await deleteDoc(user, related, id).catch(() => {});
        }
        await deleteDoc(user, 'chat', id).catch(() => {});
    }
    return ids.length;
}