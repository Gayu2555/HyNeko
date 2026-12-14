import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deleteDoc, getDoc, listDocs, saveDoc } from './store.js';
// Satu normalisasi provider kanonik (alias + validasi) — tidak ada peta kedua.
import { normalizeProviderKey } from './providers.js';

// Secret file diikat ke root aplikasi, BUKAN process.cwd(): cwd berubah
// tergantung cara server diluncurkan (nuxt dev / hasil build / Tauri), dan
// secret berbeda diam-diam membuat semua BYOK tersimpan tidak terbaca (401
// "missing authorization" dari upstream, padahal key benar).
// Resolusi: cari .yume-secret yang SUDAH ADA di (1) ancestor folder modul
// sampai root aplikasi (folder berisi package.json), (2) cwd dan ancestor-nya.
// Bila tidak ada di mana pun, tulis ke root aplikasi. Tanpa ini, server yang
// dijalankan dari cwd lain (atau dari build .output) membaca file kosong di
// tempat salah dan membuat secret baru — BYOK lama langsung yatim.
function ancestorDirs(startDir, maxLevels = 8) {
    const dirs = [];
    let dir = startDir;
    for (let i = 0; i < maxLevels; i += 1) {
        dirs.push(dir);
        const parent = path.dirname(dir);
        if (parent === dir) break;
        dir = parent;
    }
    return dirs;
}

function appRootDir() {
    const moduleDir = path.dirname(fileURLToPath(import.meta.url));
    for (const dir of ancestorDirs(moduleDir)) {
        if (fs.existsSync(path.join(dir, 'package.json'))) return dir;
    }
    return process.cwd();
}

function resolveSecretFile() {
    if (process.env.YUME_SECRET_FILE) return path.resolve(process.env.YUME_SECRET_FILE);
    const moduleDir = path.dirname(fileURLToPath(import.meta.url));
    const candidates = [
        ...ancestorDirs(moduleDir).map((dir) => path.join(dir, '.yume-secret')),
        path.join(process.cwd(), '.yume-secret'),
        ...ancestorDirs(process.cwd()).map((dir) => path.join(dir, '.yume-secret')),
    ];
    for (const candidate of candidates) {
        if (fs.existsSync(candidate)) return candidate;
    }
    return path.join(appRootDir(), '.yume-secret');
}

const SECRET_FILE = resolveSecretFile();

function normalizeProvider(provider) {
    return normalizeProviderKey(provider);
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
    if (!data?.ciphertext || !data?.iv || !data?.tag) {
        console.warn(`[api-keys] key ${providerId} tidak ditemukan untuk user ${user || 'default'} (belum disimpan / user berbeda)`);
        return '';
    }
    try {
        return decryptSecret(data);
    } catch (error) {
        // JANGAN kembalikan key; cukup alasan kegagalan agar operator tahu
        // ini secret mismatch, bukan "key salah" di sisi pengguna.
        console.error(`[api-keys] dekripsi key ${providerId} untuk user ${user || 'default'} gagal: ${error?.message || error} (secret mismatch? cek YUME_SECRET/YUME_PREVIOUS_SECRET dan cwd server)`);
        return '';
    }
}

function isDecryptable(data) {
    if (!data?.ciphertext || !data?.iv || !data?.tag) return false;
    try {
        decryptSecret(data);
        return true;
    } catch {
        return false;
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
                // UI memakai ini agar tidak menampilkan hijau untuk key yang
                // ciphertext-nya tidak bisa didekripsi secret saat ini.
                decryptable: isDecryptable(doc),
            };
        })
        .filter(Boolean);
}

export async function deleteApiKey(user, provider) {
    const providerId = normalizeProvider(provider);
    await deleteDoc(user || 'default', 'api_key', providerId);
    return { provider: providerId };
}
