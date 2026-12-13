// Discovery + search scoring. Murni JS agar bisa diuji tanpa build Nuxt.
// Lisensi turunan: AGPL-3.0.

const DAY = 86_400_000;

/** "62.2K", "1,867 Plots", 147 → angka. */
export function parseCount(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, value);
    const text = String(value ?? '').trim().toLowerCase().replace(/,/g, '');
    if (!text) return 0;
    const match = text.match(/^([\d.]+)\s*([kmb])?/);
    if (!match) return 0;
    const number = Number(match[1]);
    if (!Number.isFinite(number)) return 0;
    const unit = match[2];
    const multiplier = unit === 'k' ? 1e3 : unit === 'm' ? 1e6 : unit === 'b' ? 1e9 : 1;
    return Math.round(number * multiplier);
}

function wordTokens(text) {
    return String(text || '')
        .toLowerCase()
        .split(/[^\p{L}\p{N}#@]+/u)
        .map((token) => token.trim())
        .filter((token) => token.length > 1);
}

/** Tags aman: array, string terpisah koma/spasi, atau nilai lain → array lowercase. */
export function normalizeTags(value) {
    if (Array.isArray(value)) return value.map((t) => String(t).trim().toLowerCase()).filter(Boolean);
    if (typeof value === 'string') {
        return value.split(/[,;]/).map((t) => t.trim().toLowerCase()).filter(Boolean);
    }
    return [];
}

function tagList(story) {
    return normalizeTags(story?.tags);
}

/** Pencocokan term sebagai kata utuh (word-boundary Unicode) — "art" tidak cocok di "party". */
function termMatches(text, term) {
    const needle = String(term || '').toLowerCase();
    if (!needle) return false;
    try {
        return new RegExp(`(?<![\\p{L}\\p{N}])${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u').test(text || '');
    } catch {
        return String(text || '').includes(needle);
    }
}

function creatorText(story) {
    return `${story?.creator || ''} ${story?.handle || ''}`.toLowerCase();
}

/** Pecah query menjadi term + filter #tag, @creator, category:. */
export function parseQuery(query) {
    const phrase = String(query || '').trim().toLowerCase();
    const parsed = { phrase, terms: [], tags: [], creators: [], categories: [] };
    for (const raw of phrase.split(/\s+/).filter(Boolean)) {
        if (raw.startsWith('#')) {
            const tag = raw.slice(1);
            if (tag) parsed.tags.push(tag);
        } else if (raw.startsWith('@')) {
            const creator = raw.slice(1);
            if (creator) parsed.creators.push(creator);
        } else if (raw.startsWith('category:') || raw.startsWith('cat:')) {
            const category = raw.slice(raw.indexOf(':') + 1);
            if (category) parsed.categories.push(category);
        } else {
            parsed.terms.push(raw);
        }
    }
    return parsed;
}

function matchesTags(story, tags) {
    if (!tags.length) return true;
    const own = tagList(story);
    const haystack = `${story?.title || ''} ${story?.desc || ''}`.toLowerCase();
    return tags.every((tag) => own.some((value) => termMatches(value, tag)) || termMatches(haystack, tag));
}

function matchesCreators(story, creators) {
    if (!creators.length) return true;
    const text = creatorText(story);
    return creators.every((creator) => termMatches(text, creator) || text.includes(`@${creator}`));
}

function matchesCategories(story, categories) {
    if (!categories.length) return true;
    const category = String(story?.category || '').toLowerCase();
    return categories.every((value) => termMatches(category, value));
}

/** Skor pencarian berbobot; 0 berarti tidak cocok. */
export function matchScore(story, parsed) {
    if (!matchesTags(story, parsed.tags)) return 0;
    if (!matchesCreators(story, parsed.creators)) return 0;
    if (!matchesCategories(story, parsed.categories)) return 0;

    const title = String(story?.title || '').toLowerCase();
    const desc = String(story?.desc || '').toLowerCase();
    const tags = tagList(story);
    const category = String(story?.category || '').toLowerCase();
    const creator = creatorText(story);

    let score = parsed.terms.length ? 0 : 1;
    for (const term of parsed.terms) {
        let hit = 0;
        if (termMatches(title, term)) hit += 6;
        if (tags.some((tag) => termMatches(tag, term))) hit += 4;
        if (termMatches(desc, term)) hit += 2;
        if (termMatches(category, term)) hit += 1.5;
        if (termMatches(creator, term)) hit += 1;
        if (!hit) return 0;
        score += hit;
    }

    if (parsed.phrase && title.includes(parsed.phrase)) score += 8;
    if (parsed.phrase && desc.includes(parsed.phrase)) score += 3;
    return score;
}

export function storyTimestamp(story) {
    return Number(story?.updatedAt || story?.publishedAt || 0) || 0;
}

export function searchStories(stories, query) {
    const parsed = parseQuery(query);
    if (!parsed.terms.length && !parsed.tags.length && !parsed.creators.length && !parsed.categories.length) return [];
    return (stories || [])
        .map((story) => ({ story, score: matchScore(story, parsed) }))
        .filter((hit) => hit.score > 0)
        .sort((a, b) => b.score - a.score
            || storyTimestamp(b.story) - storyTimestamp(a.story)
            || String(a.story.title || '').localeCompare(String(b.story.title || '')));
}

export function searchSourcebooks(books, query) {
    const parsed = parseQuery(query);
    const terms = parsed.terms;
    if (!terms.length && !parsed.tags.length) return [];
    return (books || [])
        .map((book) => {
            const title = String(book?.title || '').toLowerCase();
            const desc = String(book?.description || book?.desc || '').toLowerCase();
            const entries = (book?.entries || [])
                .map((entry) => `${entry?.keyword || ''} ${entry?.content || ''}`.toLowerCase())
                .join(' ');
            const wanted = [...terms, ...parsed.tags];
            let score = 0;
            for (const term of wanted) {
                let hit = 0;
                if (termMatches(title, term)) hit += 6;
                if (termMatches(desc, term)) hit += 2;
                if (termMatches(entries, term)) hit += 3;
                if (!hit) return { book, score: 0 };
                score += hit;
            }
            return { book, score: score || 1 };
        })
        .filter((hit) => hit.score > 0)
        .sort((a, b) => b.score - a.score || String(a.book.title || '').localeCompare(String(b.book.title || '')));
}

/**
 * SATU jalur engagement (likes TIDAK dihitung dua kali lagi).
 * Sebelumnya: engagement memasukkan likes×20 DAN rankingScore menambah
 * komponen likes terpisah 0.25 — pilih satu: engagement saja.
 */
export function engagementScore(story) {
    const messages = Number(story?.messages) || parseCount(story?.count);
    const likes = Number(story?.likes) || 0;
    return Math.log10(1 + Math.max(0, messages) + Math.max(0, likes) * 20);
}

export function recencyScore(story, now = Date.now()) {
    const ts = storyTimestamp(story);
    if (!ts) return 0;
    const ageDays = Math.max(0, now - ts) / DAY;
    return Math.exp(-ageDays / 14);
}

export function interestScore(story, interests = []) {
    if (!interests.length) return 0;
    const haystack = `${story?.title || ''} ${story?.desc || ''} ${tagList(story).join(' ')} ${story?.category || ''}`.toLowerCase();
    let hits = 0;
    for (const interest of interests) {
        const terms = wordTokens(String(interest).replace(/^#/, ''));
        if (terms.length && terms.every((term) => termMatches(haystack, term))) hits += 1;
    }
    return hits / interests.length;
}

function hash01(value) {
    let hash = 2166136261;
    for (const ch of String(value || '')) {
        hash ^= ch.charCodeAt(0);
        hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0) / 4294967296;
}

export function discoveryScore(story, options = {}) {
    const now = options.now ?? Date.now();
    const engagement = Math.min(1, engagementScore(story) / 7);
    const recency = recencyScore(story, now);
    const interest = interestScore(story, options.interests || []);
    const jitter = hash01(story?.id) * 0.05;
    return Math.round((0.5 * engagement + 0.35 * recency + 0.15 * interest + jitter) * 1000) / 1000;
}

export function rankingScore(story) {
    // Engagement (yang sudah memuat likes×20) adalah satu-satunya jalur;
    // komponen likes terpisah lama dihapus (dihitung dua kali).
    const engagement = Math.min(1, engagementScore(story) / 7);
    return Math.round((engagement + hash01(story?.id) * 0.01) * 1000) / 1000;
}

export function rankStories(stories, options = {}) {
    const mode = options.mode || 'discover';
    const now = options.now ?? Date.now();
    const category = String(options.category || '');
    let list = (stories || []).filter((story) => Boolean(story?.title));
    if (!options.includePrivate) {
        list = list.filter((story) => story.visibility !== 'Private' && story.published !== false);
    }
    if (category && category !== 'All') {
        list = list.filter((story) => (story.category || 'Featured') === category);
    }

    if (String(options.query || '').trim()) {
        return searchStories(list, String(options.query)).map((hit) => ({ ...hit.story, score: hit.score }));
    }

    if (mode === 'latest') {
        return [...list].sort((a, b) => storyTimestamp(b) - storyTimestamp(a)
            || engagementScore(b) - engagementScore(a));
    }

    if (mode === 'ranking') {
        return [...list]
            .map((story) => ({ ...story, score: rankingScore(story) }))
            .sort((a, b) => (b.score || 0) - (a.score || 0) || storyTimestamp(b) - storyTimestamp(a));
    }

    return [...list]
        .map((story) => ({ ...story, score: discoveryScore(story, { interests: options.interests, now }) }))
        .sort((a, b) => (b.score || 0) - (a.score || 0) || storyTimestamp(b) - storyTimestamp(a));
}

/** Tag paling sering muncul untuk chip "trending". */
export function topTags(stories, limit = 8) {
    const counts = new Map();
    for (const story of stories || []) {
        for (const tag of normalizeTags(story?.tags)) {
            const key = tag;
            counts.set(key, (counts.get(key) || 0) + 1);
        }
    }
    return [...counts.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, limit)
        .map(([tag]) => tag);
}

export function formatRelative(timestamp, now = Date.now()) {
    if (!timestamp) return '';
    const diff = Math.max(0, now - timestamp);
    if (diff < 60_000) return 'just now';
    if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
    if (diff < DAY) return `${Math.floor(diff / 3_600_000)}h ago`;
    if (diff < 7 * DAY) return `${Math.floor(diff / DAY)}d ago`;
    if (diff < 30 * DAY) return `${Math.floor(diff / (7 * DAY))}w ago`;
    return new Date(timestamp).toLocaleDateString();
}
