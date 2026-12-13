export interface PlotQuestDraft {
  title: string
  stakes: string
  /** Tahapan satu per baris; engine memakainya sebagai urutan progresi quest. */
  stagesText: string
}

export interface PlotDraft {
  title: string
  description: string
  setting: string
  narrator: string
  openingLine: string
  characters: { name: string; images: number; avatar?: string }[]
  sourcebooks: string[]
  style: string
  plugins: Record<string, boolean>
  episode: string
  about: string
  disclaimer: string
  visibility: 'Public' | 'Private'
  tags: string
  cover: string
  category: 'Featured' | 'Story Chat' | 'Visual Novel'
  /** Toggle "Roleplay Style" dari editor; diterjemahkan ke aturan prompt. */
  styleFlags?: Record<string, boolean>
  /** Key object storage (MinIO) untuk gambar pelengkap episode. Maks 5. */
  episodeMedia?: string[]
  /** Key object storage (MinIO) untuk cover image. Kosong bila belum ada. */
  coverImage: string
  /** Kalimat pendek di bawah judul (maks 85 karakter). */
  headline: string
  /** Toggle About: introduction kustom, contoh skenario, catatan kreator. */
  aboutFlags: { customIntro: boolean; showExamples: boolean; creatorComments: boolean }
  /** Introduction kustom (markdown) saat aboutFlags.customIntro aktif. */
  customIntro: string
  /** Contoh skenario yang dilihat pengguna lain. */
  examples: string
  /** Catatan untuk pengguna lain. */
  creatorComments: string
  /** Quest deklaratif: HANYA quest yang dideklarasikan di sini yang hidup di world engine. */
  quests?: PlotQuestDraft[]
}

export const usePlotDraft = () =>
  useState<PlotDraft>('plot-draft', () => ({
    title: '', description: '', setting: '', narrator: '', openingLine: '',
    characters: [{ name: '', images: 0 }],
    sourcebooks: [], style: 'Balanced',
    plugins: { memory: true, images: false, dice: false },
    episode: '', about: '', disclaimer: '', visibility: 'Public', tags: '',
    cover: 'from-indigo-500 via-violet-600 to-slate-900', category: 'Featured',
    styleFlags: {}, episodeMedia: [],
    coverImage: '', headline: '',
    aboutFlags: { customIntro: false, showExamples: false, creatorComments: false },
    customIntro: '', examples: '', creatorComments: '',
    quests: [],
  }))

export const draftLength = (d: PlotDraft) =>
  d.title.length + d.description.length + d.narrator.length + d.openingLine.length + d.episode.length + d.about.length

// Konstanta demo sourcebooks/feedPosts sudah dihapus: data kini hanya
// berasal dari database (useLibrary / /api/doc/list-data).
