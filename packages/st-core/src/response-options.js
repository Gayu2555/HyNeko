// User Response Options — pisahkan saran balasan dari isi balasan.
// Model diminta mengakhiri balasan dengan tiga baris "> saran".
// Murni JS agar bisa diuji dan dipakai server/klien. Lisensi turunan: AGPL-3.0.

// ">" tunggal di awal baris; ">>" (blockquote bersarang) bukan saran.
const SUGGESTION_LINE = /^[ \t]*>(?!>)[ \t]?(.*?)[ \t]*$/;

/**
 * Pisahkan teks balasan menjadi isi dan daftar saran.
 * Baris saran harus diawali ">" dan berada di bagian akhir balasan.
 * Kutipan bersarang (">>") tidak dianggap saran.
 * @param {string} text
 * @returns {{body: string, options: string[]}}
 */
export function splitResponseOptions(text) {
    const source = String(text ?? '');
    if (!source.trim()) return { body: '', options: [] };

    const lines = source.split('\n');
    /** @type {number[]} */
    const optionIndexes = [];
    for (let index = lines.length - 1; index >= 0; index--) {
        const line = lines[index];
        if (!line.trim()) continue;
        const match = line.match(SUGGESTION_LINE);
        if (!match) break;
        optionIndexes.push(index);
    }

    if (!optionIndexes.length) return { body: source.trim(), options: [] };

    const optionIndexesReversed = optionIndexes.reverse();
    const optionSet = new Set(optionIndexesReversed);
    const options = optionIndexesReversed
        .map((index) => (lines[index].match(SUGGESTION_LINE) || [])[1] || '')
        .map((value) => value.trim())
        .filter(Boolean);

    // Body = semua baris selain baris saran, sehingga teks di sekitar saran
    // (mis. blockquote bersarang) tidak ikut terpotong.
    const body = lines.filter((_, index) => !optionSet.has(index)).join('\n').trim();
    return { body, options };
}

/**
 * Buat satu pesan user dari saran yang diklik.
 * @param {string} option
 * @returns {string}
 */
export function optionToUserMessage(option) {
    return String(option ?? '').replace(/^["'“”]+|["'“”]+$/g, '').trim();
}
