// SSRF guard + perbandingan token tahan-waktu (murni, tanpa dependensi server).
// Dipakai server/utils/security.ts; diuji langsung oleh node:test.
//
// - Hanya http/https; kredensial tertanam ditolak.
// - Hostname privat/loopback/link-local diblokir KECUALI masuk allowlist
//   env YUME_ALLOW_PRIVATE_UPSTREAM (mis. router lokal LM Studio).
// - Nama host seperti metadata.google.internal selalu diblokir.
// - ANTI-REBINDING (TOCTOU DNS ditutup): `assertSafeUpstreamUrlPinned`
//   me-resolve hostname SEKALI, menolak bila ADA SATU PUN hasil privat
//   (kecuali allowlist), lalu mengembalikan URL yang menunjuk ke IP hasil
//   resolusi itu sendiri + instruksi header Host/TLS servername asli.
//   Fetch yang memakai URL ter-pin tidak pernah me-resolve ulang, jadi
//   tidak ada jendela antara validasi dan koneksi untuk DNS rebinding.

import { createHash, timingSafeEqual } from 'node:crypto';
import net from 'node:net';

/** Perbandingan token tahan-waktu: hash dulu agar panjang tidak bocor lewat timing. */
export function timingSafeStringEqual(a, b) {
    const ha = createHash('sha256').update(String(a)).digest();
    const hb = createHash('sha256').update(String(b)).digest();
    return timingSafeEqual(ha, hb);
}

function privateAllowSet() {
    return new Set(
        String(process.env.YUME_ALLOW_PRIVATE_UPSTREAM || '')
            .split(',')
            .map((entry) => entry.trim().toLowerCase())
            .filter(Boolean),
    );
}

export function isPrivateHost(hostname) {
    const host = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
    if (!host) return true;
    if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal')) return true;
    if (host === 'metadata.google.internal') return true;
    const family = net.isIP(host);
    if (family === 4) {
        const [a, b] = host.split('.').map(Number);
        if (a === 10) return true;
        if (a === 127) return true;
        if (a === 169 && b === 254) return true;
        if (a === 192 && b === 168) return true;
        if (a === 172 && b >= 16 && b <= 31) return true;
        if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
        if (a === 0) return true;
        return false;
    }
    if (family === 6) {
        if (host === '::1' || host.startsWith('::')) return true;
        const first = host.split(':')[0];
        if (/^f[cd]/.test(first)) return true; // fc00::/7 unique-local
        if (/^fe[89ab]/.test(first)) return true; // fe80::/10 link-local
        return false;
    }
    return false;
}

export class SsrfError extends Error {
    constructor(message) {
        super(message);
        this.status = 400;
        this.name = 'SsrfError';
    }
}

/**
 * Validasi custom_url untuk fetch server: http/https saja, host privat
 * diblokir kecuali allowlist, kredensial tertanam ditolak.
 * @param {unknown} raw
 * @returns {string} URL ternormalisasi (tanpa trailing slash), '' bila kosong.
 */
export function assertSafeUpstreamUrl(raw) {
    let value = String(raw || '').trim();
    if (!value) return '';
    if (!/^https?:\/\//i.test(value)) value = `http://${value}`;
    let url;
    try { url = new URL(value); }
    catch { throw new SsrfError('custom_url tidak valid'); }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new SsrfError('custom_url harus http/https');
    const host = url.hostname.toLowerCase();
    if (isPrivateHost(host) && !privateAllowSet().has(host)) {
        throw new SsrfError('custom_url ke alamat privat/loopback tidak diizinkan (set YUME_ALLOW_PRIVATE_UPSTREAM bila router lokal)');
    }
    if (url.username || url.password) throw new SsrfError('custom_url tidak boleh berisi kredensial');
    return url.toString().replace(/\/+$/, '');
}

/**
 * Apakah hostname/IP ini diizinkan (privat hanya bila allowlist memuatnya)?
 * @param {string} hostname
 * @returns {boolean}
 */
function hostAllowed(hostname) {
    const host = String(hostname || '').toLowerCase();
    return !isPrivateHost(host) || privateAllowSet().has(host);
}

/**
 * Validasi + PIN resolusi DNS dalam satu langkah (anti-rebinding).
 *
 * @param {unknown} raw - custom_url dari pengguna.
 * @param {object} [options]
 * @param {(hostname: string) => Promise<{address: string, family: number}[]>} [options.lookup]
 *   Resolver injeksi untuk test; default memakai `dns.promises.lookup` sistem.
 * @returns {Promise<{url: string, hostHeader: string, serverName: string, pinnedIp: string, family: number, isHttps: boolean}>}
 *   `url` menunjuk ke IP ter-pin (bracket untuk IPv6); `hostHeader` dan
 *   `serverName` (TLS) adalah hostname asli, agar sertifikat & virtual-host
 *   tetap benar. Untuk IP literal, `pinnedIp` = IP itu sendiri (tanpa DNS).
 */
export async function assertSafeUpstreamUrlPinned(raw, options = {}) {
    // Validasi skema/host privat/kredensial dulu (string murni).
    const normalized = assertSafeUpstreamUrl(raw);
    if (!normalized) return { url: '', hostHeader: '', serverName: '', pinnedIp: '', family: 0, isHttps: false };

    const url = new URL(normalized);
    const hostname = url.hostname.toLowerCase();
    const isHttps = url.protocol === 'https:';
    const port = url.port ? Number(url.port) : (isHttps ? 443 : 80);

    // IP literal: tanpa DNS, sudah tervalidasi oleh assertSafeUpstreamUrl.
    const literalFamily = net.isIP(hostname);
    if (literalFamily) {
        return {
            url: normalized,
            hostHeader: url.host,
            serverName: hostname,
            pinnedIp: hostname,
            family: literalFamily,
            isHttps,
        };
    }

    const lookup = options.lookup || defaultLookup;
    let results;
    try {
        results = await lookup(hostname);
    } catch {
        throw new SsrfError(`custom_url tidak dapat di-resolve: ${hostname}`);
    }
    if (!Array.isArray(results) || results.length === 0) {
        throw new SsrfError(`custom_url tidak dapat di-resolve: ${hostname}`);
    }
    // Tolak bila ADA SATU PUN hasil privat (domain campuran = rebinding klasik).
    // Pengecualian allowlist berlaku untuk hostname ASLI maupun IP hasil
    // resolusi (operator bisa mendaftarkan keduanya).
    const allow = privateAllowSet();
    const hostnameAllowed = allow.has(hostname);
    for (const result of results) {
        if (!hostAllowed(result.address) && !hostnameAllowed) {
            throw new SsrfError(
                'custom_url me-resolve ke alamat privat/loopback (set YUME_ALLOW_PRIVATE_UPSTREAM bila router lokal)',
            );
        }
    }
    // Pilih hasil pertama; urutan resolver dipertahankan.
    const chosen = results[0];
    const pinned = new URL(url.toString());
    pinned.hostname = chosen.family === 6 ? `[${chosen.address}]` : chosen.address;
    if (!url.port && ((isHttps && port === 443) || (!isHttps && port === 80))) pinned.port = '';
    return {
        url: pinned.toString().replace(/\/+$/, ''),
        hostHeader: url.host,
        serverName: hostname,
        pinnedIp: chosen.address,
        family: chosen.family,
        isHttps,
    };
}

/** Resolver default: dns.promises.lookup untuk SEMUA alamat (v4+v6). */
async function defaultLookup(hostname) {
    const { lookup } = await import('node:dns/promises');
    return lookup(hostname, { all: true, verbatim: true });
}
