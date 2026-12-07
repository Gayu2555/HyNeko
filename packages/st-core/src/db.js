// Lapisan DB untuk st-core — Postgres + Redis via env.
// Mendukung dua skema nama env: PG*/REDIS* dan SILLYTAVERN_DATABASE_*.
import pg from 'pg';
import redis from 'redis';

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS documents (
    user_handle  TEXT NOT NULL,
    type         TEXT NOT NULL,
    id           TEXT NOT NULL,
    data         JSONB NOT NULL,
    created_at   BIGINT NOT NULL,
    updated_at   BIGINT NOT NULL,
    PRIMARY KEY (user_handle, type, id)
);
CREATE INDEX IF NOT EXISTS idx_documents_user_type ON documents (user_handle, type);
`;

/** @type {import('pg').Pool | null} */
let pool = null;
/** @type {import('redis').ClientType | null} */
let redisClient = null;
let ready = false;

function env(...names) {
    for (const name of names) {
        const value = process.env[name];
        if (value !== undefined && value !== '') return value;
    }
    return undefined;
}

/**
 * Inisialisasi koneksi DB + pastikan skema ada.
 * @returns {Promise<boolean>}
 */
export async function initDb() {
    const databaseUrl = env('DATABASE_URL');
    const pgHost = env('PGHOST', 'SILLYTAVERN_DATABASE_POSTGRES_HOST');
    const redisUrl = env('REDIS_URL');
    const redisHost = env('REDIS_HOST', 'SILLYTAVERN_DATABASE_REDIS_HOST');

    if (databaseUrl || pgHost) {
        try {
            pool = new pg.Pool({
                connectionString: databaseUrl || undefined,
                host: env('PGHOST', 'SILLYTAVERN_DATABASE_POSTGRES_HOST') || '127.0.0.1',
                port: Number(env('PGPORT', 'SILLYTAVERN_DATABASE_POSTGRES_PORT') || 5432),
                database: env('PGDATABASE', 'SILLYTAVERN_DATABASE_POSTGRES_DATABASE') || 'sillytavern',
                user: env('PGUSER', 'SILLYTAVERN_DATABASE_POSTGRES_USER') || 'sillytavern',
                password: env('PGPASSWORD', 'SILLYTAVERN_DATABASE_POSTGRES_PASSWORD') || '',
                max: Number(env('PGMAXCONN', 'SILLYTAVERN_DATABASE_POSTGRES_MAXCONNECTIONS') || 10),
                connectionTimeoutMillis: Number(env('PGCONNECT_TIMEOUT', 'SILLYTAVERN_DATABASE_POSTGRES_CONNECTTIMEOUT') || 5000),
                ssl: String(env('PGSSL', 'SILLYTAVERN_DATABASE_POSTGRES_SSL') || '').toLowerCase() === 'true'
                    ? { rejectUnauthorized: false }
                    : undefined,
            });
            await pool.query('SELECT 1');
            await pool.query(SCHEMA_SQL);
            console.log('[db] PostgreSQL connected, schema ready');
        } catch (error) {
            console.error('[db] PostgreSQL gagal:', error.message);
            if (pool) await pool.end().catch(() => {});
            pool = null;
        }
    }

    if (redisUrl || redisHost) {
        try {
            redisClient = redis.createClient({
                url: redisUrl || undefined,
                socket: {
                    host: env('REDIS_HOST', 'SILLYTAVERN_DATABASE_REDIS_HOST') || '127.0.0.1',
                    port: Number(env('REDIS_PORT', 'SILLYTAVERN_DATABASE_REDIS_PORT') || 6379),
                    connectTimeout: Number(env('REDIS_CONNECT_TIMEOUT') || 5000),
                },
                password: env('REDIS_PASSWORD', 'SILLYTAVERN_DATABASE_REDIS_PASSWORD') || undefined,
                database: Number(env('REDIS_DB', 'SILLYTAVERN_DATABASE_REDIS_DB') || 0),
            });
            redisClient.on('error', (e) => console.error('[db] Redis error:', e.message));
            await redisClient.connect();
            console.log('[db] Redis connected');
        } catch (error) {
            console.error('[db] Redis gagal:', error.message);
            redisClient = null;
        }
    }

    ready = Boolean(pool);
    if (!ready) console.warn('[db] PostgreSQL belum siap; dokumen tidak dapat disimpan/dimuat');
    return ready;
}

/**
 * @returns {boolean} True bila PostgreSQL siap.
 */
export function isDbReady() {
    return ready;
}

/**
 * @returns {import('pg').Pool}
 */
export function getPool() {
    return pool;
}

/**
 * @returns {import('redis').ClientType | null}
 */
export function getRedis() {
    return redisClient;
}

/**
 * Tutup koneksi.
 * @returns {Promise<void>}
 */
export async function closeDb() {
    if (pool) await pool.end();
    if (redisClient) await redisClient.quit();
    pool = null;
    redisClient = null;
    ready = false;
}
