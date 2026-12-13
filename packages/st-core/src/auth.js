// Logika akun: validasi email/username/tanggal lahir, umur 18+, dan hash password.
// Murni JS (crypto bawaan Node). Lisensi turunan: AGPL-3.0.

import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export const MIN_AGE_YEARS = 18;
/** Batas atas realistis umur manusia; mencegah tanggal lahir kacau seperti 1800-an. */
export const MAX_AGE_YEARS = 120;
export const EMAIL_MAX = 254;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 200;
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 24;

/** Aturan @username: huruf, angka, garis bawah, titik; tidak boleh mulai/berakhir titik. */
const USERNAME_RE = /^(?!.*\.\.)[A-Za-z0-9](?:[A-Za-z0-9_.]{1,22})[A-Za-z0-9]$/;

/**
 * Hasil validasi. Bila ok=true, field nilai dijamin ada (discriminated union),
 * sehingga pemanggil tidak perlu memeriksa undefined setelah memeriksa ok.
 * @typedef {{
 *   ok: true,
 *   email?: string,
 *   username?: string,
 *   birthDate?: string,
 *   password?: string,
 * } | {
 *   ok: false,
 *   error: string,
 * }} ValidationResult
 */

function fail(error) {
    return { ok: false, error };
}

/** Normalisasi email: trim + lowercase. */
export function normalizeEmail(value) {
    return String(value ?? '').trim().toLowerCase();
}

/** Normalkan @username: buang "@" di depan, trim, lowercase. */
export function normalizeUsername(value) {
    return String(value ?? '').trim().replace(/^@/, '').toLowerCase();
}

/**
 * Validasi email. Sengaja sederhana dan konservatif: satu "@", domain punya titik,
 * tanpa spasi. Tidak mengklaim mendukung seluruh RFC 5322.
 * @param {unknown} value
 * @returns {ValidationResult}
 */
export function validateEmail(value) {
    const email = normalizeEmail(value);
    if (!email) return fail('Email wajib diisi');
    if (email.length > EMAIL_MAX) return fail('Email terlalu panjang');
    if (/\s/.test(email)) return fail('Email tidak boleh mengandung spasi');
    const at = email.indexOf('@');
    if (at <= 0 || at !== email.lastIndexOf('@')) return fail('Format email tidak valid');
    const local = email.slice(0, at);
    const domain = email.slice(at + 1);
    if (local.length > 64) return fail('Format email tidak valid');
    if (!/^[A-Za-z0-9](?:[A-Za-z0-9._%+-]*[A-Za-z0-9])?$/.test(local)) return fail('Format email tidak valid');
    if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/.test(domain)) return fail('Format email tidak valid');
    return { ok: true, email };
}

/**
 * Validasi username @. Menerima dengan atau tanpa "@".
 * @param {unknown} value
 * @returns {ValidationResult}
 */
export function validateUsername(value) {
    const raw = String(value ?? '').trim();
    const username = normalizeUsername(raw);
    if (!raw) return fail('Username wajib diisi');
    if (username.length < USERNAME_MIN || username.length > USERNAME_MAX) {
        return fail(`Username harus ${USERNAME_MIN}-${USERNAME_MAX} karakter`);
    }
    if (!USERNAME_RE.test(username)) return fail('Username hanya boleh huruf, angka, titik, dan garis bawah');
    return { ok: true, username };
}

/**
 * Hitung umur penuh dalam tahun pada tanggal tertentu.
 * @param {Date} birth
 * @param {Date} on
 * @returns {number}
 */
export function ageInYears(birth, on) {
    let age = on.getFullYear() - birth.getFullYear();
    const monthDiff = on.getMonth() - birth.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && on.getDate() < birth.getDate())) age -= 1;
    return age;
}

/**
 * Parse "YYYY-MM-DD" secara ketat ke Date (jam 12:00 siang lokal agar aman dari DST).
 * Mengembalikan null bila format salah atau tanggal tidak nyata (mis. 30 Feb).
 * @param {unknown} value
 * @returns {Date|null}
 */
export function parseBirthDate(value) {
    const text = String(value ?? '').trim();
    const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(year, month - 1, day, 12, 0, 0, 0);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
    return date;
}

/**
 * Validasi tanggal lahir dan syarat umur minimum.
 * @param {unknown} value - "YYYY-MM-DD" dari input type=date.
 * @param {Date} [now=new Date()]
 * @returns {ValidationResult}
 */
export function validateBirthDate(value, now = new Date()) {
    const text = String(value ?? '').trim();
    if (!text) return fail('Tanggal lahir wajib diisi');
    const birth = parseBirthDate(text);
    if (!birth) return fail('Tanggal lahir tidak valid');
    if (birth > now) return fail('Tanggal lahir tidak boleh di masa depan');
    const age = ageInYears(birth, now);
    if (age < MIN_AGE_YEARS) return fail(`Kamu harus berusia minimal ${MIN_AGE_YEARS} tahun untuk mendaftar`);
    if (age > MAX_AGE_YEARS) return fail('Tanggal lahir tidak valid');
    return { ok: true, birthDate: text };
}

/**
 * Validasi kekuatan password. Tidak membatasi karakter; panjang adalah faktor utama.
 * @param {unknown} value
 * @returns {ValidationResult}
 */
export function validatePassword(value) {
    const password = String(value ?? '');
    if (!password) return fail('Password wajib diisi');
    if (password.length < PASSWORD_MIN) return fail(`Password minimal ${PASSWORD_MIN} karakter`);
    if (password.length > PASSWORD_MAX) return fail(`Password maksimal ${PASSWORD_MAX} karakter`);
    if (/\s/.test(password)) return fail('Password tidak boleh mengandung spasi');
    return { ok: true, password };
}

/**
 * Hash password dengan scrypt (N=16384, r=8, p=1) + salt acak.
 * Format: "scrypt$<saltHex>$<hashHex>".
 * @param {string} password
 * @returns {string}
 */
export function hashPassword(password) {
    const salt = randomBytes(16);
    const hash = scryptSync(String(password), salt, 64, { N: 16384, r: 8, p: 1 });
    return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

/**
 * Verifikasi password terhadap hash. Perbandingan waktu-konstan.
 * Selalu melakukan hashing agar durasi tidak membocorkan apakah formatnya salah.
 * @param {string} password
 * @param {string} stored
 * @returns {boolean}
 */
export function verifyPassword(password, stored) {
    const parts = String(stored ?? '').split('$');
    const validFormat = parts.length === 3 && parts[0] === 'scrypt' && parts[1].length > 0 && parts[2].length > 0;
    const salt = validFormat ? Buffer.from(parts[1], 'hex') : randomBytes(16);
    const expected = validFormat ? Buffer.from(parts[2], 'hex') : randomBytes(64);
    if (validFormat && (salt.length === 0 || expected.length === 0)) return false;
    const actual = scryptSync(String(password ?? ''), salt, expected.length || 64, { N: 16384, r: 8, p: 1 });
    return validFormat && actual.length === expected.length && timingSafeEqual(actual, expected);
}

/**
 * Token sesi acak (256 bit) yang aman untuk cookie.
 * @returns {string}
 */
export function generateSessionToken() {
    return randomBytes(32).toString('hex');
}
