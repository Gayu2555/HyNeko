import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { deleteDoc, getDoc, listDocs, saveDoc } from './store.js';

const SECRET_FILE = path.resolve(process.cwd(), '.yume-secret');
const PROVIDERS = new Set(['openai', 'openai-compatible', 'claude', 'anthropic-compatible', 'gemini', 'cohere', 'mistral', 'xai', 'openrouter', 'deepseek', 'router']);

function normalizeProvider(provider) {
    const value = String(provider || '').toLowerCase();
    if (value === 'anthropic') return 'claude';
    if (value === 'google') return 'gemini';
    if (!PROVIDERS.has(value)) throw new Error(`provider tidak didukung: ${value || '(kosong)'}`);
    return value;
}

function getSecret() {
    const fromEnv = process.env.YUME_SECRET;
    if (fromEnv && fromEnv.trim()) return fromEnv.trim();

    if (fs.existsSync(SECRET_FILE)) {
        const stored = fs.readFileSync(SECRET_FILE, 'utf8').trim();
        if (stored) return stored;
    }

    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SECRET_FILE, generated, { mode: 0o600 });
    return generated;
}

/**
 * Daftar secret untuk dekripsi, terbaru dulu.
 * YUME_PREVIOUS_SECRET (koma-terpisah bila banyak) mendukung rotasi aman:
 * key lama tetap terbaca, key baru ditulis dengan secret saat ini.
 */
function getPreviousSecrets() {
    const raw = String(process.env.YUME_PREVIOUS_SECRET || '');
    return raw.split(',').map((value) => value.trim()).filter(Boolean);
}

function deriveKeyLegacy(secret) {
    return crypto.createHash('sha256').update(secret).digest();
}

function deriveKeyScrypt(secret, salt) {
    // scrypt per-record: salt acak 16 byte disimpan di dokumen,
    // sehingga satu secret tidak langsung menjadi kunci AES tanpa KDF mahal.
    return crypto.scryptSync(secret, salt, 32, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
}

function encryptSecret(plain) {
    const iv = crypto.randomBytes(12);
    const salt = crypto.randomBytes(16);
    const key = deriveKeyScrypt(getSecret(), salt);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const ciphertext = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
    return {
        ciphertext: ciphertext.toString('base64'),
        iv: iv.toString('base64'),
        tag: cipher.getAuthTag().toString('base64'),
        salt: salt.toString('base64'),
        kdf: 'scrypt',
    };
}

function decryptWithKey(key, payload) {
    const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        key,
        Buffer.from(payload.iv, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(payload.tag, 'base64'));
    const plain = Buffer.concat([
        decipher.update(Buffer.from(payload.ciphertext, 'base64')),
        decipher.final(),
    ]);
    return plain.toString('utf8');
}

function decryptSecret(payload) {
    const errors = [];
    const candidates = [];
    if (payload.kdf === 'scrypt' && payload.salt) {
        const salt = Buffer.from(payload.salt, 'base64');
        for (const secret of [getSecret(), ...getPreviousSecrets()]) {
            candidates.push(() => decryptWithKey(deriveKeyScrypt(secret, salt), payload));
        }
    } else {
        // Format lama (sebelum scrypt): SHA-256 atas secret.
        for (const secret of [getSecret(), ...getPreviousSecrets()]) {
            candidates.push(() => decryptWithKey(deriveKeyLegacy(secret), payload));
        }
    }
    for (const attempt of candidates) {
        try { return attempt(); } catch (error) { errors.push(error); }
    }
    throw errors[errors.length - 1] || new Error('dekripsi gagal');
}

function hintFor(key) {
    const value = String(key);
    if (value.length <= 8) return '••••••••';
    return `${value.slice(0, 3)}…${value.slice(-4)}`;
}

export async function saveApiKey(user, provider, apiKey, label = '') {
    const key = String(apiKey || '').trim();
    if (!key) throw new Error('API key kosong');
    const providerId = normalizeProvider(provider);
    const encrypted = encryptSecret(key);
    const data = {
        ...encrypted,
        hint: hintFor(key),
        label: String(label || '').slice(0, 80),
        updatedAt: Date.now(),
    };
    await saveDoc(user || 'default', 'api_key', providerId, data);
    return { provider: providerId, hint: data.hint, label: data.label, updatedAt: data.updatedAt };
}

export async function getApiKey(user, provider) {
    const providerId = normalizeProvider(provider);
    const data = await getDoc(user || 'default', 'api_key', providerId);
    if (!data?.ciphertext || !data?.iv || !data?.tag) return '';
    try {
        return decryptSecret(data);
    } catch {
        return '';
    }
}

export async function listApiKeys(user) {
    const ids = await listDocs(user || 'default', 'api_key');
    const docs = await Promise.all(ids.map((id) => getDoc(user || 'default', 'api_key', id).catch(() => null)));
    return ids
        .map((id, index) => {
            const doc = docs[index];
            if (!doc?.hint) return null;
            return {
                provider: id,
                hint: doc.hint,
                label: doc.label || '',
                updatedAt: doc.updatedAt || 0,
            };
        })
        .filter(Boolean);
}

export async function deleteApiKey(user, provider) {
    const providerId = normalizeProvider(provider);
    await deleteDoc(user || 'default', 'api_key', providerId);
    return { provider: providerId };
}
