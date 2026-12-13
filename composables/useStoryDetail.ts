// Tipe detail cerita + detail kosong. Data demo "Tunnel No. 5" dan
// fallback fromCard sudah DIHAPUS: halaman story kini hanya menampilkan
// dokumen dari database (plot/story) atau keadaan kosong yang jujur.
export interface Section { heading: string; items?: string[]; text?: string }
export interface Character { name: string; avatar: string; avatarUrl?: string; info: string[] }
export interface Sourcebook {
  id?: string
  title: string
  desc: string
  messages: string
  plots: string
  author: string
  entries?: { keyword: string; content: string }[]
}
export interface StoryDetail {
  id: string
  title: string
  summary: string
  disclaimer?: string
  cover: string
  coverText?: string
  /** Key object storage (MinIO) untuk cover image asli. */
  coverImage?: string
  /** Kalimat pendek di bawah judul (dari tab About). */
  headline?: string
  /** Introduction kustom (markdown) dari tab About. */
  customIntro?: string
  examples?: string
  creatorComments?: string
  aboutFlags?: { customIntro?: boolean; showExamples?: boolean; creatorComments?: boolean }
  likes: number
  /** True bila user saat ini sudah menyukai story ini. */
  likedByUser?: boolean
  tags: string[]
  chatCount: string
  creator: { name: string; handle: string }
  about: Section[]
  characters: Character[]
  sourcebooks: Sourcebook[]
  episode: { role: 'narration' | 'character' | 'user'; name?: string; text: string }[]
  released: string
  updated: string
  related: { id: string; title: string; desc: string; tags: string; author: string; count: string; cover: string }[]
}

/** Detail kosong untuk id yang belum ada di DB (halaman menampilkan empty state). */
export function emptyStoryDetail(id: string): StoryDetail {
  return {
    id,
    title: 'Story',
    summary: '',
    cover: 'from-indigo-500 via-violet-600 to-slate-900',
    coverText: undefined,
    likes: 0,
    tags: ['Story'],
    chatCount: '0',
    creator: { name: 'Unknown', handle: '@unknown' },
    about: [],
    characters: [],
    sourcebooks: [],
    episode: [],
    released: '',
    updated: '',
    related: [],
  }
}
