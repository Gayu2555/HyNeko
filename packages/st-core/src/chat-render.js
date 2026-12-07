// Parser segmen chat — narasi, dialog, aksi, dan teks user.
// Murni JS agar bisa diuji tanpa build Nuxt. Lisensi turunan: AGPL-3.0.

/**
 * @typedef {'action'|'speech'|'text'} ChatSegmentKind
 * @typedef {{kind: ChatSegmentKind, text: string}} ChatSegment
 * @typedef {{text: string, bold?: boolean, italic?: boolean, strike?: boolean, code?: boolean}} InlineToken
 */

function stripOuterEmphasis(text) {
    const trimmed = String(text || '').trim();
    if ((trimmed.startsWith('*') && trimmed.endsWith('*')) || (trimmed.startsWith('_') && trimmed.endsWith('_'))) {
        return trimmed.slice(1, -1).trim();
    }
    return trimmed;
}

function stripOuterQuotes(text) {
    return String(text || '').trim().replace(/^["“]+|["”]+$/g, '').trim();
}

function isEmphasis(part) {
    return /^(\*[^*\n]+\*|_[^_\n]+_)$/.test(part);
}

function isSpeech(part) {
    return /^("[^"\n]+"|“[^”\n]+”)$/.test(part);
}

/**
 * Pecah satu blok teks menjadi aksi/dialog/teks.
 * @param {string} text
 * @param {ChatSegmentKind} baseKind
 * @returns {ChatSegment[]}
 */
export function splitInlineSegments(text, baseKind = 'text') {
    const source = String(text || '').trim();
    if (!source) return [];
    if (isEmphasis(source)) return [{ kind: 'action', text: stripOuterEmphasis(source) }];
    if (isSpeech(source)) return [{ kind: 'speech', text: stripOuterQuotes(source) }];

    const parts = source.split(/(\*[^*\n]+\*|_[^_\n]+_|"[^"\n]+"|“[^”\n]+”)/g)
        .filter((part) => part !== '');
    const segments = [];
    for (const part of parts) {
        if (isEmphasis(part)) {
            const value = stripOuterEmphasis(part);
            if (value) segments.push({ kind: 'action', text: value });
        } else if (isSpeech(part)) {
            const value = stripOuterQuotes(part);
            if (value) segments.push({ kind: 'speech', text: value });
        } else {
            const value = part.trim();
            if (value) segments.push({ kind: baseKind, text: value });
        }
    }
    return segments;
}

/**
 * Inline markdown dasar: bold, italic, strike, code. Tanpa v-html.
 * @param {string} text
 * @returns {InlineToken[]}
 */
export function parseInlineMarkdown(text) {
    const source = String(text || '');
    const regex = /(\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|`[^`]+`|\*[^*\n]+\*|_[^_\n]+_)/g;
    const tokens = [];
    let lastIndex = 0;
    let match;
    while ((match = regex.exec(source))) {
        if (match.index > lastIndex) tokens.push({ text: source.slice(lastIndex, match.index) });
        const value = match[0];
        if (value.startsWith('**') || value.startsWith('__')) tokens.push({ text: value.slice(2, -2), bold: true });
        else if (value.startsWith('~~')) tokens.push({ text: value.slice(2, -2), strike: true });
        else if (value.startsWith('`')) tokens.push({ text: value.slice(1, -1), code: true });
        else tokens.push({ text: value.slice(1, -1), italic: true });
        lastIndex = regex.lastIndex;
    }
    if (lastIndex < source.length) tokens.push({ text: source.slice(lastIndex) });
    return tokens.filter((token) => token.text);
}

function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function speakerLookup(speakers) {
    const lookup = new Map();
    for (const speaker of Array.isArray(speakers) ? speakers : []) {
        if (typeof speaker === 'string') {
            const key = speaker.trim().toLowerCase();
            if (key) lookup.set(key, speaker.trim());
            continue;
        }
        const display = String(speaker?.name || '').trim();
        if (!display) continue;
        for (const name of [display, ...(Array.isArray(speaker?.aliases) ? speaker.aliases : [])]) {
            const key = String(name || '').trim().toLowerCase();
            if (key) lookup.set(key, display);
        }
    }
    return lookup;
}

function speakerLabelRegex(keys) {
    if (!keys.length) return null;
    const names = keys
        .slice()
        .sort((a, b) => b.length - a.length)
        .map(escapeRegExp)
        .join('|');
    return new RegExp(`^[ \\t]*[*_]{0,2}(${names})[*_]{0,2}[ \\t]*:[*_]{0,2}[ \\t]*`, 'iu');
}

/**
 * Pisahkan label pembicara di awal teks (jika ada).
 * @param {string} text
 * @param {(string|{name:string, aliases?:string[]})[]} [speakers]
 * @returns {{speaker:string, prefix:string, body:string}}
 */
export function splitSpeakerLabel(text, speakers = []) {
    const source = String(text || '');
    const lookup = speakerLookup(speakers);
    const regex = speakerLabelRegex([...lookup.keys()]);
    if (!regex) return { speaker: '', prefix: '', body: source };
    const match = source.match(regex);
    if (!match) return { speaker: '', prefix: '', body: source };
    return {
        speaker: lookup.get(match[1].toLowerCase()) || '',
        prefix: match[0],
        body: source.slice(match[0].length),
    };
}

/**
 * Seperti splitSpeakerTurns, tetapi mempertahankan prefix label agar teks bisa
 * direkonstruksi setelah edit/hapus per bubble.
 * @param {string} text
 * @param {(string|{name:string, aliases?:string[]})[]} [speakers]
 * @param {{main?:string, streaming?:boolean}} [options]
 * @returns {{speaker:string, prefix:string, text:string}[]}
 */
export function splitSpeakerBlocks(text, speakers = [], { main = '', streaming = false } = {}) {
    const lookup = speakerLookup(speakers);
    const keys = [...lookup.keys()];
    const regex = speakerLabelRegex(keys);
    const lines = String(text || '').split('\n');
    /** @type {{speaker:string, prefix:string, text:string}[]} */
    const blocks = [];

    lines.forEach((line, index) => {
        const match = regex ? line.match(regex) : null;
        if (match) {
            blocks.push({
                speaker: lookup.get(match[1].toLowerCase()) || main,
                prefix: match[0],
                text: line.slice(match[0].length),
            });
            return;
        }
        if (streaming && index === lines.length - 1) {
            const partial = line.trim().replace(/^[*_]{1,2}/, '').toLowerCase();
            if (partial && keys.some((key) => key.startsWith(partial))) return;
        }
        const last = blocks[blocks.length - 1];
        if (last) last.text += `\n${line}`;
        else blocks.push({ speaker: main, prefix: '', text: line });
    });

    return blocks
        .map((block) => ({ speaker: block.speaker, prefix: block.prefix, text: block.text.trim() }))
        .filter((block) => block.text);
}

/**
 * Pecah teks balasan menjadi giliran per pembicara berdasarkan label awal baris.
 * Label hanya dikenali bila namanya ada di daftar `speakers`. Baris tanpa label
 * dianggap milik pembicara utama.
 * @param {string} text
 * @param {(string|{name:string, aliases?:string[]})[]} [speakers]
 * @param {{main?:string, streaming?:boolean}} [options]
 * @returns {{speaker:string, text:string}[]}
 */
export function splitSpeakerTurns(text, speakers = [], options = {}) {
    return splitSpeakerBlocks(text, speakers, options).map(({ speaker, text: body }) => ({ speaker, text: body }));
}

/**
 * Hasil siap-render: giliran per pembicara, tiap giliran berisi segmen aksi/dialog.
 * Pembicara berurutan yang sama digabung.
 * @param {string} text
 * @param {(string|{name:string, aliases?:string[]})[]} [speakers]
 * @param {{main?:string, streaming?:boolean}} [options]
 * @returns {{speaker:string, segments:ChatSegment[]}[]}
 */
export function parseSpeakerMessage(text, speakers = [], { main = '', streaming = false } = {}) {
    const turns = splitSpeakerTurns(text, speakers, { main, streaming });
    /** @type {{speaker:string, segments:ChatSegment[]}[]} */
    const groups = [];
    for (const turn of turns) {
        const segments = splitInlineSegments(turn.text, 'action');
        if (!segments.length) continue;
        const last = groups[groups.length - 1];
        if (last && last.speaker === turn.speaker) last.segments.push(...segments);
        else groups.push({ speaker: turn.speaker, segments });
    }
    return groups;
}

/**
 * Pecah pesan menjadi blok narasi/dialog/aksi.
 * - role 'narration': satu blok teks, tanpa bubble.
 * - role 'character': dialog normal, aksi italic, narasi karakter normal.
 * - role 'user': teks normal, aksi italic.
 * @param {string} text
 * @param {string} role
 * @returns {ChatSegment[]}
 */
export function parseMessageSegments(text, role) {
    const blocks = String(text || '')
        .split(/\n{2,}/)
        .map((block) => block.trim())
        .filter(Boolean);

    const segments = [];
    for (const block of blocks) {
        if (role === 'narration') {
            segments.push({ kind: 'text', text: stripOuterEmphasis(block) });
            continue;
        }
        segments.push(...splitInlineSegments(block, role === 'character' ? 'action' : 'text'));
    }
    return segments.filter((segment) => segment.text.trim());
}
