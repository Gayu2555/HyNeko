export interface Story {
  id: string
  title: string
  desc: string
  count: string
  /** kelas gradient Tailwind sebagai pengganti cover image */
  cover: string
  /** Key object storage (MinIO) untuk cover image asli. */
  coverImage?: string
  /** Kalimat pendek di bawah judul. */
  headline?: string
  /** kategori untuk filter tab di halaman Home */
  category?: 'Featured' | 'Story Chat' | 'Visual Novel'
  tags?: string[]
  likes?: number
  /** True bila user saat ini sudah menyukai plot ini. */
  likedByUser?: boolean
  messages?: number
  updatedAt?: number
  publishedAt?: number
  visibility?: 'Public' | 'Private'
  published?: boolean
  creator?: string
  handle?: string
  /** skor hasil ranking/discovery (diisi saat runtime) */
  score?: number
}

export interface Plot {
  id: string
  title: string
  messages: number
  avatar: string
  /** jenis plot untuk filter "Type" */
  type?: 'Roleplay' | 'Interactive'
  /** publik atau privat */
  visibility?: 'Public' | 'Private'
}

export interface ChatMessage {
  id: number
  role: 'character' | 'narration' | 'user'
  name?: string
  text: string
}

export const stories: Story[] = [
  { id: 'tunnel5', title: 'Tunnel No. 5', desc: 'Three friends arrive at Tunnel No. 5, a haunted spot.', count: '1.0K', cover: 'from-emerald-900 via-teal-700 to-zinc-900', category: 'Story Chat' },
  { id: 's1', title: 'Joining the hero party!', desc: 'Joining the heroes party?!', count: '62.2K', cover: 'from-emerald-400 via-sky-400 to-amber-200', category: 'Visual Novel' },
  { id: 's2', title: 'Deserted Island...', desc: 'Boss, are you okay!? ...Boss?? (Speechless)', count: '34.4K', cover: 'from-slate-200 via-rose-300 to-slate-700', category: 'Featured' },
  { id: 's3', title: 'The star next door', desc: 'A national star who keeps showing up at your door.', count: '1.7K', cover: 'from-stone-300 via-stone-400 to-stone-700', category: 'Featured' },
  { id: 's4', title: 'Cult of the King in Yellow', desc: 'On the surface, they operate as an art salon, book club, or theater...', count: '486', cover: 'from-amber-700 via-yellow-900 to-black', category: 'Story Chat' },
  { id: 's5', title: 'Hotel of Doors', desc: 'Every room opens somewhere you did not book.', count: '147', cover: 'from-fuchsia-300 via-indigo-300 to-blue-500', category: 'Visual Novel' },
  { id: 's6', title: 'Academy Aleri', desc: 'A new term begins at the elven academy.', count: '16.0K', cover: 'from-violet-900 via-slate-800 to-zinc-900', category: 'Story Chat' },
]

export const plots: Plot[] = [
  { id: 'p1', title: 'The Lighthouse Keeper', messages: 8, avatar: 'from-rose-200 to-amber-300', type: 'Roleplay', visibility: 'Public' },
  { id: 'p2', title: 'Letters From Winter', messages: 77, avatar: 'from-sky-200 to-indigo-400', type: 'Interactive', visibility: 'Public' },
]

export const draft = { title: 'My untitled story', meta: '3 days ago | Jane' }

export const seedMessages: ChatMessage[] = [
  { id: 1, role: 'narration', text: 'Rain taps against the window. Downstairs, a kettle begins to whistle and then stops.' },
  { id: 2, role: 'character', name: 'Jasmine', text: 'Hey, you made it. Come in, I just put the tea on.' },
  { id: 3, role: 'narration', text: 'She sets two mugs on the counter, glancing at the clock. The evening is just getting started.' },
  { id: 4, role: 'character', name: 'Jasmine', text: 'So... what do you want to do first?' },
]
