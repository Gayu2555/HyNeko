// Sidecar backend Yume — tanpa dependensi (node:http).
// Sumber tunggal prompt: buildChatPrompt().
// Endpoint:
//   GET  /version
//   POST /api/prompt/generate  { prompt, model, custom_url, api_key, max_tokens, temperature }
//        -> buildChatPrompt(prompt) -> panggil upstream -> stream SSE
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { timingSafeEqual } from 'node:crypto';

import { buildChatPrompt } from './prompt-builder.js';
import { convertPrompt } from './prompt-converters.js';
import { buildUpstreamRequest, createStreamNormalizer, isOpenAICompatible } from './providers.js';
import { createWorldInfoState } from './world-info.js';
import { INSTRUCT_PRESETS } from './instruct.js';
import { DEFAULT_REASONING_TEMPLATES } from './reasoning.js';
import { initDb, isDbReady } from './db.js';
import { getDoc, saveDoc, deleteDoc, listDocs, listChatsMeta } from './store.js';
import { initObjectStore, isObjectStoreReady, putObject, getObject, deleteObject } from './object-store.js';

// State sticky world info per sesi chat.
const sessionStates = new Map();

const MAX_BODY_BYTES = Number(process.env.YUME_MAX_BODY_BYTES || 25 * 1024 * 1024);
const MAX_IMAGE_BYTES = Number(process.env.YUME_MAX_IMAGE_BYTES || 15 * 1024 * 1024);
const AUTH_TOKEN = process.env.YUME_TOKEN || '';
const ALLOW_REMOTE = process.env.YUME_ALLOW_REMOTE === '1';
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const DEFAULT_ORIGINS = [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://tauri.localhost',
    'https://tauri.localhost',
    'tauri://localhost',
];
const ALLOWED_ORIGINS = new Set(
    (process.env.YUME_ALLOWED_ORIGINS || DEFAULT_ORIGINS.join(','))
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
);
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif']);

/**
 * Ambil state world info untuk sesi.
 * @param {string} sessionId
 * @returns {import('./world-info.js').WorldInfoState}
 */
function getSessionState(sessionId) {
    const key = sessionId || '__default__';
    if (!sessionStates.has(key)) sessionStates.set(key, createWorldInfoState());
    return sessionStates.get(key);
}

/**
 * @param {http.ServerResponse} res
 * @param {number} status
 * @param {object} body
 */
function sendJson(res, status, body) {
    const data = JSON.stringify(body);
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.end(data);
}

/**
 * Header keamanan dasar.
 * @param {http.ServerResponse} res
 */
function securityHeaders(res) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
}

/**
 * CORS allowlist (bukan wildcard).
 * @param {http.IncomingMessage} req
 * @param {http.ServerResponse} res
 */
function originAllowed(origin) {
    if (!origin) return false;
    if (ALLOWED_ORIGINS.has(origin)) return true;
    try {
        const host = new URL(origin).hostname;
        return host === 'localhost' || host === '127.0.0.1' || host === '::1';
    } catch {
        return false;
    }
}

function applyCors(req, res) {
    const origin = req.headers.origin;
    if (originAllowed(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Yume-Token');
        res.setHeader('Access-Control-Max-Age', '600');
    }
}

/**
 * @param {http.IncomingMessage} req
 * @returns {boolean}
 */
function isLoopback(req) {
    return LOOPBACK.has(req.socket.remoteAddress || '');
}

/**
 * @param {http.IncomingMessage} req
 * @returns {boolean}
 */
function validToken(req) {
    if (!AUTH_TOKEN) return true;
    const provided = String(req.headers['x-yume-token'] || '');
    const a = Buffer.from(provided);
    const b = Buffer.from(AUTH_TOKEN);
    return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Membaca body JSON dari request dengan batas ukuran.
 * @param {http.IncomingMessage} req
 * @param {number} [maxBytes]
 * @returns {Promise<any>}
 */
function readBody(req, maxBytes = MAX_BODY_BYTES) {
    return new Promise((resolve, reject) => {
        let size = 0;
        let exceeded = false;
        const chunks = [];
        req.on('data', (chunk) => {
            if (exceeded) return;
            size += chunk.length;
            if (size > maxBytes) {
                exceeded = true;
                const error = new Error('payload terlalu besar');
                error.status = 413;
                reject(error);
                req.resume();
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => {
            if (exceeded) return;
            const raw = Buffer.concat(chunks).toString('utf8');
            try { resolve(raw ? JSON.parse(raw) : {}); }
            catch { resolve({}); }
        });
        req.on('error', reject);
    });
}

/**
 * @param {string} key
 * @returns {boolean}
 */
function validKey(key) {
    return typeof key === 'string'
        && key.length > 0
        && key.length <= 200
        && /^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(key)
        && !key.includes('..');
}

/**
 * Deteksi tipe gambar dari magic bytes.
 * @param {Buffer} buf
 * @returns {string|null}
 */
function sniffImage(buf) {
    if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
    if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
    if (buf.length >= 6 && buf.subarray(0, 4).toString('ascii') === 'GIF8') return 'image/gif';
    if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
    if (buf.length >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp' && /^avi[fs]$/.test(buf.subarray(8, 12).toString('ascii'))) return 'image/avif';
    return null;
}

/**
 * @param {string} data
 * @returns {Buffer}
 */
function decodeImage(data) {
    let raw = String(data || '');
    if (raw.startsWith('data:')) {
        const comma = raw.indexOf(',');
        if (comma >= 0) raw = raw.slice(comma + 1);
    }
    const buf = Buffer.from(raw, 'base64');
    if (!buf.length) throw Object.assign(new Error('data gambar kosong'), { status: 400 });
    if (buf.length > MAX_IMAGE_BYTES) throw Object.assign(new Error('gambar terlalu besar'), { status: 413 });
    return buf;
}

/**
 * @param {any} body
 * @returns {{buf: Buffer, contentType: string}}
 */
function validateUpload(body) {
    if (!validKey(body.key)) throw Object.assign(new Error('key tidak valid'), { status: 400 });
    const declared = String(body.contentType || '').toLowerCase() === 'image/jpg'
        ? 'image/jpeg'
        : String(body.contentType || '').toLowerCase();
    if (!IMAGE_TYPES.has(declared)) throw Object.assign(new Error('tipe file tidak diizinkan'), { status: 415 });
    const buf = decodeImage(body.data);
    if (sniffImage(buf) !== declared) throw Object.assign(new Error('isi file tidak cocok dengan tipe'), { status: 400 });
    return { buf, contentType: declared };
}

/**
 * Validasi URL upstream (hanya http/https).
 * @param {string} raw
 * @returns {string}
 */
function safeUrl(raw) {
    let value = String(raw || '').trim();
    if (!/^https?:\/\//i.test(value)) value = `http://${value}`;
    let url;
    try { url = new URL(value); }
    catch { throw new Error('custom_url tidak valid'); }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('custom_url harus http/https');
    return url.toString().replace(/\/+$/, '');
}

/**
 * Menangani generate (build prompt -> upstream -> stream).
 * @param {http.IncomingMessage} req
 * @param {http.ServerResponse} res
 */
async function handleGenerate(req, res) {
    const body = await readBody(req);
    const { prompt = {}, model = 'gpt-4o-mini', custom_url = 'http://127.0.0.1:1234/v1', api_key = '', max_tokens = 512, temperature = 0.8, context_size = 0, provider = 'openai', session_id = '', tools = null, instruct_name = '', reasoning_name = '' } = body;

    // Sumber tunggal untuk preset: frontend hanya mengirim nama.
    const resolvedInstruct = instruct_name && instruct_name !== 'none'
        ? (INSTRUCT_PRESETS[instruct_name] || null)
        : (prompt.instruct || null);
    const resolvedReasoning = reasoning_name && reasoning_name !== 'None'
        ? (DEFAULT_REASONING_TEMPLATES.find((t) => t.name === reasoning_name) || null)
        : (prompt.reasoning || null);

    // Sumber tunggal: rakit messages dari input terstruktur (state sticky per sesi).
    const built = buildChatPrompt({
        ...prompt,
        instruct: resolvedInstruct,
        reasoning: resolvedReasoning,
        contextSize: context_size,
        maxTokens: max_tokens,
        worldInfoState: getSessionState(session_id),
    });

    // Konversi hanya untuk provider native (claude/gemini/cohere).
    const convertProvider = provider === 'anthropic-compatible' ? 'claude' : provider;
    const converted = !isOpenAICompatible(provider)
        ? convertPrompt(convertProvider, built.messages, { useSystemPrompt: true, tools })
        : { messages: built.messages, ...(tools ? { tools } : {}) };

    let spec;
    try {
        spec = buildUpstreamRequest({
            provider,
            baseUrl: safeUrl(custom_url),
            apiKey: api_key,
            model,
            temperature,
            maxTokens: max_tokens,
            converted,
        });
    } catch (error) {
        sendJson(res, 400, { error: error.message });
        return;
    }

    let upstreamRes;
    try {
        upstreamRes = await fetch(spec.url, {
            method: 'POST',
            headers: spec.headers,
            body: JSON.stringify(spec.body),
        });
    } catch (error) {
        sendJson(res, 502, { error: `upstream tidak terjangkau: ${error.message}` });
        return;
    }

    if (!upstreamRes.ok || !upstreamRes.body) {
        const detail = await upstreamRes.text().catch(() => '');
        sendJson(res, upstreamRes.status || 502, {
            error: `upstream error ${upstreamRes.status}`,
            detail: detail.slice(0, 800),
        });
        return;
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    const reader = upstreamRes.body.getReader();
    const decoder = new TextDecoder();
    const normalizer = createStreamNormalizer(spec.kind);
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            const out = normalizer.push(decoder.decode(value, { stream: true }));
            if (out) res.write(out);
        }
        const tail = normalizer.flush();
        if (tail) res.write(tail);
    } catch (error) {
        console.error('stream error:', error.message);
    } finally {
        res.end();
    }
}

/**
 * Menjalankan sidecar backend.
 * @param {object} [options]
 * @param {number} [options.port=8000]
 * @param {string} [options.host='127.0.0.1']
 * @returns {Promise<http.Server>}
 */
export async function startBackend(options = {}) {
    const port = options.port || Number(process.env.YUME_PORT || 8000);
    const host = options.host || process.env.YUME_HOST || '127.0.0.1';

    const server = http.createServer(async (req, res) => {
        try {
            securityHeaders(res);
            applyCors(req, res);

            if (!ALLOW_REMOTE && !isLoopback(req)) {
                sendJson(res, 403, { error: 'akses remote ditolak' });
                return;
            }

            if (req.method === 'OPTIONS') {
                res.statusCode = 204;
                res.end();
                return;
            }

            if (!validToken(req)) {
                sendJson(res, 401, { error: 'token tidak valid' });
                return;
            }

            if (req.method === 'GET' && req.url === '/version') {
                sendJson(res, 200, {
                    pkgVersion: 'yume-rewrite',
                    source: 'st-core',
                    db: isDbReady(),
                    objectStore: isObjectStoreReady(),
                    auth: Boolean(AUTH_TOKEN),
                });
                return;
            }

            // --- Object storage (MinIO/S3) ---
            if (req.method === 'POST' && req.url === '/api/object/put') {
                if (!isObjectStoreReady()) {
                    sendJson(res, 503, { error: 'object storage belum siap (periksa env AWS_* / MinIO)' });
                    return;
                }
                const b = await readBody(req);
                const { buf, contentType } = validateUpload(b);
                await putObject(b.key, buf, contentType);
                sendJson(res, 200, { ok: true });
                return;
            }
            if (req.method === 'POST' && req.url === '/api/object/get') {
                if (!isObjectStoreReady()) {
                    sendJson(res, 503, { error: 'object storage belum siap (periksa env AWS_* / MinIO)' });
                    return;
                }
                const b = await readBody(req);
                if (!validKey(b.key)) {
                    sendJson(res, 400, { error: 'key tidak valid' });
                    return;
                }
                const obj = await getObject(b.key);
                sendJson(res, 200, obj ? { data: obj.toString('base64') } : {});
                return;
            }
            if (req.method === 'POST' && req.url === '/api/object/delete') {
                if (!isObjectStoreReady()) {
                    sendJson(res, 503, { error: 'object storage belum siap (periksa env AWS_* / MinIO)' });
                    return;
                }
                const b = await readBody(req);
                if (!validKey(b.key)) {
                    sendJson(res, 400, { error: 'key tidak valid' });
                    return;
                }
                await deleteObject(b.key);
                sendJson(res, 200, { ok: true });
                return;
            }

            // --- Persistensi (Postgres + Redis) ---
            if (req.method === 'POST' && req.url === '/api/doc/save') {
                if (!isDbReady()) {
                    sendJson(res, 503, { error: 'database belum siap (periksa env PostgreSQL)' });
                    return;
                }
                const b = await readBody(req);
                await saveDoc(b.user || 'default', b.type, b.id, b.data);
                sendJson(res, 200, { ok: true });
                return;
            }
            if (req.method === 'POST' && req.url === '/api/doc/load') {
                if (!isDbReady()) {
                    sendJson(res, 503, { error: 'database belum siap (periksa env PostgreSQL)' });
                    return;
                }
                const b = await readBody(req);
                const data = await getDoc(b.user || 'default', b.type, b.id);
                sendJson(res, 200, data ?? {});
                return;
            }
            if (req.method === 'POST' && req.url === '/api/doc/delete') {
                if (!isDbReady()) {
                    sendJson(res, 503, { error: 'database belum siap (periksa env PostgreSQL)' });
                    return;
                }
                const b = await readBody(req);
                await deleteDoc(b.user || 'default', b.type, b.id);
                sendJson(res, 200, { ok: true });
                return;
            }
            if (req.method === 'POST' && req.url === '/api/doc/list') {
                if (!isDbReady()) {
                    sendJson(res, 503, { error: 'database belum siap (periksa env PostgreSQL)' });
                    return;
                }
                const b = await readBody(req);
                const ids = await listDocs(b.user || 'default', b.type);
                sendJson(res, 200, ids);
                return;
            }

            if (req.method === 'POST' && req.url === '/api/doc/list-chats') {
                if (!isDbReady()) {
                    sendJson(res, 503, { error: 'database belum siap (periksa env PostgreSQL)' });
                    return;
                }
                const b = await readBody(req);
                const items = await listChatsMeta(b.user || 'default');
                sendJson(res, 200, items);
                return;
            }

            if (req.method === 'POST' && req.url === '/api/prompt/generate') {
                await handleGenerate(req, res);
                return;
            }

            sendJson(res, 404, { error: 'not found' });
        } catch (error) {
            console.error('request error:', error);
            if (!res.headersSent) sendJson(res, error.status || 500, { error: error.message });
            else res.end();
        }
    });

    await initDb();
    await initObjectStore();

    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
            server.removeListener('error', reject);
            resolve();
        });
    });

    if (!AUTH_TOKEN) {
        console.warn('[security] YUME_TOKEN kosong: autentikasi token nonaktif (bind loopback saja).');
    }
    if (ALLOW_REMOTE && !AUTH_TOKEN) {
        console.warn('[security] YUME_ALLOW_REMOTE aktif tanpa token — endpoint dapat diakses dari jaringan!');
    }
    console.log(`Yume sidecar listening on http://${host}:${port} (db=${isDbReady()}, objectStore=${isObjectStoreReady()}, auth=${AUTH_TOKEN ? 'token' : 'none'})`);
    return server;
}

// Jalankan langsung: node packages/st-core/src/server-sidecar.js
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    startBackend().catch((error) => {
        if (error?.code === 'EADDRINUSE') {
            const port = process.env.YUME_PORT || 8000;
            console.warn(`[sidecar] port ${port} sudah dipakai — backend lain sudah berjalan.`);
            console.warn('[sidecar] Tidak perlu start ulang; UI tetap terhubung ke instance yang ada.');
            process.exit(0);
        }
        console.error('sidecar gagal:', error);
        process.exit(1);
    });
}
