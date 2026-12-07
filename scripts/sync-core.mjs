// Sinkronisasi backend SillyTavern -> packages/st-core/vendor/sillytavern
// Menyalin src/, server.js, default/, dan package.json dari repo asli.
// Engine custom Yume TIDAK boleh tertimpa, jadi hasil sync dipisah ke vendor/.
// Sumber: D:\SillyTavern\SillyTavern (sesuaikan ORIGINAL bila berbeda).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const destCore = path.join(projectRoot, 'packages', 'st-core', 'vendor', 'sillytavern');

// Asal repo SillyTavern asli (naik 4 level dari yume-sillytavern).
const ORIGINAL = process.env.ST_ORIGINAL || path.resolve(projectRoot, '..', '..', 'SillyTavern');

function copyDir(src, dest) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
        const s = path.join(src, entry.name);
        const d = path.join(dest, entry.name);
        if (entry.isDirectory()) copyDir(s, d);
        else fs.copyFileSync(s, d);
    }
}

function main() {
    if (!fs.existsSync(ORIGINAL)) {
        console.error(`Repo asli tidak ditemukan: ${ORIGINAL}`);
        console.error('Set ST_ORIGINAL ke path SillyTavern asli.');
        process.exit(1);
    }

    console.log(`Sinkron dari: ${ORIGINAL}`);
    copyDir(path.join(ORIGINAL, 'src'), destCore);
    fs.copyFileSync(path.join(ORIGINAL, 'server.js'), path.join(destCore, 'server.js'));
    fs.copyFileSync(path.join(ORIGINAL, 'package.json'), path.join(destCore, 'package.json'));
    copyDir(path.join(ORIGINAL, 'default'), path.join(destCore, 'default'));

    console.log(`Selesai. Backend tersalin ke: ${destCore}`);
    console.log('Catatan: kode turunan tetap AGPL-3.0.');
}

main();