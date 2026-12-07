import type { Story } from '~/composables/useMockData'
import type { Sourcebook, StoryDetail } from '~/composables/useStoryDetail'

const COVERS = [
  'from-indigo-500 via-violet-600 to-slate-900',
  'from-emerald-400 via-sky-400 to-amber-200',
  'from-rose-300 via-fuchsia-400 to-indigo-500',
  'from-amber-700 via-yellow-900 to-black',
  'from-slate-200 via-rose-300 to-slate-700',
  'from-violet-900 via-slate-800 to-zinc-900',
]

export const DEFAULT_DISCLAIMER = 'Cerita fiksi. Semua nama, karakter, dan peristiwa adalah rekaan. Konten dapat mengandung tema dewasa.'

export function parseTags(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).map((t) => t.trim()).filter(Boolean)
  return String(value || '').split(',').map((t) => t.trim()).filter(Boolean)
}

export function defaultCover(seed: string): string {
  let hash = 0
  for (const ch of String(seed || 'yume')) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  return COVERS[hash % COVERS.length]!
}

export function formatCount(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0'
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`
  return String(value)
}

export function parseEpisode(value: unknown): StoryDetail['episode'] {
  if (Array.isArray(value)) {
    return value
      .map((m: any) => ({
        role: (m?.role === 'user' ? 'user' : m?.role === 'character' ? 'character' : 'narration') as 'character' | 'narration' | 'user',
        name: m?.name,
        text: String(m?.text ?? m?.content ?? '').trim(),
      }))
      .filter((m) => m.text)
  }

  const text = String(value || '').trim()
  if (!text) return []
  // Field episode lama kadang berisi jumlah episode (mis. "1"), bukan teks adegan.
  if (/^\d+$/.test(text)) return []

  return text.split(/\r?\n+/).map((line) => line.trim()).filter(Boolean)
    .filter((line) => !/^\d+$/.test(line))
    .map((line) => {
      const dialogue = line.match(/^([^:]{1,40}):\s*(.+)$/)
      if (dialogue) {
        const name = dialogue[1]!.trim()
        // Baris pembuka milik pemain ditulis sebagai {{user}}: ... di editor plot.
        if (/^\{\{\s*user\s*\}\}$/i.test(name)) return { role: 'user' as const, text: dialogue[2]!.trim() }
        return { role: 'character' as const, name, text: dialogue[2]!.trim() }
      }
    if (/^\*.*\*$/.test(line)) return { role: 'narration' as const, text: line.slice(1, -1).trim() }
    if (/^\(.*\)$/.test(line)) return { role: 'narration' as const, text: line.slice(1, -1).trim() }
    return { role: 'narration' as const, text: line }
  })
}

export function parseTimestamp(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value < 1_000_000_000_000 ? value * 1000 : value
  }
  const text = String(value || '').trim()
  if (!text) return 0
  const dotted = text.match(/^(\d{4})[.-](\d{2})[.-](\d{2})$/)
  const parsed = dotted
    ? Date.parse(`${dotted[1]}-${dotted[2]}-${dotted[3]}T00:00:00Z`)
    : Date.parse(text)
  return Number.isFinite(parsed) ? parsed : 0
}

export function plotToStoryCard(doc: any): Story {
  const updatedAt = parseTimestamp(doc.updated) || parseTimestamp(doc._updatedAt) || 0
  const publishedAt = parseTimestamp(doc.released) || parseTimestamp(doc.created) || 0
  return {
    id: String(doc.id || doc.slug || doc.title),
    title: doc.title || doc.id,
    desc: doc.description || doc.desc || '',
    count: doc.count ? String(doc.count) : formatCount(Number(doc.messages || 0)),
    cover: doc.cover || defaultCover(doc.id || doc.title),
    coverImage: String(doc.coverImage || ''),
    headline: String(doc.headline || ''),
    category: doc.category === 'Story Chat' || doc.category === 'Visual Novel' ? doc.category : 'Featured',
    tags: parseTags(doc.tags),
    likes: Number(doc.likes || 0),
    likedByUser: doc.likedByUser === true,
    messages: Number(doc.messages || 0),
    updatedAt: updatedAt || undefined,
    publishedAt: publishedAt || undefined,
    visibility: doc.visibility === 'Private' ? 'Private' : 'Public',
    published: doc.published !== false,
    creator: doc.creator?.name ? String(doc.creator.name) : '',
    handle: doc.creator?.handle ? String(doc.creator.handle) : '',
  }
}

export function plotToDetail(doc: any, books: Sourcebook[]): Partial<StoryDetail> {
  const description = String(doc.description || doc.desc || '')
  const tags = parseTags(doc.tags)
  const firstMessage = doc.firstMessage
  const firstEpisode = firstMessage?.narration || firstMessage?.dialogue
    ? [
        ...(firstMessage.narration ? [{ role: 'narration' as const, text: String(firstMessage.narration) }] : []),
        ...(firstMessage.dialogue
          ? [{ role: 'character' as const, name: String(doc.characters?.[0]?.name || 'Character'), text: String(firstMessage.dialogue) }]
          : []),
      ]
    : parseEpisode(doc.episode)
  return {
    id: String(doc.id || doc.title),
    title: doc.title || doc.id,
    summary: description,
    headline: String(doc.headline || ''),
    coverImage: String(doc.coverImage || ''),
    customIntro: String(doc.customIntro || ''),
    examples: String(doc.examples || ''),
    creatorComments: String(doc.creatorComments || ''),
    aboutFlags: { customIntro: false, showExamples: false, creatorComments: false, ...(doc.aboutFlags || {}) },
    disclaimer: String(doc.disclaimer || DEFAULT_DISCLAIMER),
    cover: doc.cover || defaultCover(doc.id || doc.title),
    coverText: doc.coverText,
    likes: Number(doc.likes || 0),
    likedByUser: doc.likedByUser === true,
    tags: tags.length ? tags : ['Story'],
    chatCount: formatCount(Number(doc.messages || doc.count || 0)),
    creator: doc.creator || { name: 'Unknown', handle: '@unknown' },
    about: doc.about
      ? [{ heading: 'Situation', text: String(doc.about) }]
      : (description ? [{ heading: 'Situation', items: [description] }] : []),
    characters: (Array.isArray(doc.characters) ? doc.characters : [])
      .filter((c: any) => c?.name)
      .map((c: any) => ({
        name: String(c.name),
        avatar: c.avatar || defaultCover(c.name),
        info: Array.isArray(c.info) ? c.info.map(String) : [],
      })),
    sourcebooks: books,
    episode: firstEpisode,
    released: doc.released || '',
    updated: doc.updated || '',
  }
}

export async function sourcebooksForDoc(
  doc: any,
  deps: { loadDoc: (type: string, id: string) => Promise<any>; listDocs: (type: string) => Promise<string[]> },
): Promise<Sourcebook[]> {
  const toBook = (b: any): Sourcebook => ({
    id: b.id,
    title: b.title || 'Sourcebook',
    desc: b.description || b.desc || '',
    messages: String(b.messages || '0'),
    plots: String(b.plots || '0 Plots'),
    author: b.author || '',
    entries: Array.isArray(b.entries) ? b.entries : [],
  })

  if (Array.isArray(doc?.sourcebooks) && doc.sourcebooks.length && typeof doc.sourcebooks[0] === 'object') {
    return doc.sourcebooks.map(toBook)
  }

  const ids: string[] = Array.isArray(doc?.sourcebookIds) ? doc.sourcebookIds : []
  if (ids.length) {
    const docs = await Promise.all(ids.map((sid) => deps.loadDoc('sourcebook', sid).catch(() => null)))
    return docs.filter(Boolean).map(toBook)
  }

  const titles = (Array.isArray(doc?.sourcebooks) ? doc.sourcebooks : [])
    .map((x: any) => (typeof x === 'string' ? x : x?.title))
    .filter(Boolean)
  if (!titles.length) return []

  const allIds = await deps.listDocs('sourcebook').catch(() => [] as string[])
  const all = await Promise.all(allIds.map((sid) => deps.loadDoc('sourcebook', sid).catch(() => null)))
  return all.filter(Boolean).filter((b: any) => titles.includes(b.title)).map(toBook)
}
