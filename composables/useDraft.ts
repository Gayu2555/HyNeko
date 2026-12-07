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
  }))

export const draftLength = (d: PlotDraft) =>
  d.title.length + d.description.length + d.narrator.length + d.openingLine.length + d.episode.length + d.about.length

export const sourcebooks = [
  { title: 'Various Explanations', desc: 'Various things', messages: '1.0K', plots: '0 Plots', author: '@HoNomIzU' },
  { title: 'Directing Horror', desc: 'A damp, gloomy atmosphere.', messages: '6.1M', plots: '70 Plots', author: '@ShortFrug0053' },
  { title: 'Four Seasons and Culture of Modern Japan', desc: 'Designed for modern Japan and youth-oriented stories.', messages: '5,029M', plots: '1,867 Plots', author: '@NightBird_48' },
  { title: 'AI Conversation Adjustment Lore', desc: 'This single volume should cover everything.', messages: '6,015M', plots: '15,594 Plots', author: '@Yamazakey' },
  { title: 'Fantasy World Basics', desc: 'Magic systems, guilds, and travel.', messages: '812K', plots: '940 Plots', author: '@GuildClerk' },
]

export const feedPosts = [
  { name: 'ホノミズ', handle: '@HoNomIzU', when: '2h ago', text: 'Published a new plot', storyId: 'tunnel5' },
  { name: 'ShortFrug0053', handle: '@ShortFrug0053', when: '1d ago', text: 'Updated the sourcebook “Directing Horror”', storyId: 's4' },
  { name: 'NightBird_48', handle: '@NightBird_48', when: '3d ago', text: 'Published a new plot', storyId: 's6' },
]
