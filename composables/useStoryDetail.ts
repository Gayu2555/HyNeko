import { stories, type Story } from './useMockData'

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

const tunnel5: StoryDetail = {
  id: 'tunnel5',
  title: 'Tunnel No. 5',
  summary: "Three friends arrive at Tunnel No. 5, one of Mie Prefecture's three most terrifying haunted spots.\n\n*Note: Tunnel No. 5 is fictional.",
  cover: 'from-emerald-950 via-teal-700 to-emerald-200',
  coverText: 'No. 5\nDoppelganger',
  likes: 2,
  tags: ['Horror', 'HauntedSpot', 'Tunnel', 'Village', 'TunnelNo5', 'GogoVillage', 'Scary', 'HorrorGame'],
  chatCount: '1.0K',
  creator: { name: 'ホノミズ', handle: '@HoNomIzU' },
  about: [
    { heading: 'Worldview', items: ['Identical to the real world.'] },
    { heading: 'Situation', items: ["You have arrived at one of Mie Prefecture's three most terrifying haunted spots with Takuzo and Miki at 2:00 AM."] },
    { heading: 'Important', text: '*There is no actual haunted spot called "Tunnel No. 5" in Mie Prefecture. It is a fictional location.' },
    {
      heading: 'Beyond the Tunnel',
      text: '🏚️ Beyond the Tunnel — Gogo Village',
      items: [
        'Past Tunnel No. 5 lies an abandoned village not recorded on any map. Decaying houses, shrines, and a school remain, but there is no sign of human life. However, at night, lights flicker on in the houses, and voices and footsteps begin to echo from nowhere.',
        'Legends say the village once worshipped a being called "Nata-sama," and sealing talismans and ritual remains are scattered throughout the area. Players will explore the abandoned village to uncover the truth behind its destruction while searching for clues to escape. The old shrine at the deepest part of the village serves as the story\'s final stage.',
      ],
    },
  ],
  characters: [
    { name: 'Takuzo', avatar: 'from-amber-600 to-emerald-900', info: ['Name: Takuzo Kuratani', 'Age: 28', 'Height: 181cm', 'Weight: 74kg'] },
    { name: 'Miki', avatar: 'from-sky-400 to-teal-900', info: ['Name: Miki', 'Age: 26', 'Role: Camera operator'] },
  ],
  sourcebooks: [
    { title: 'Various Explanations', desc: 'Various things', messages: '1.0K', plots: '0 Plots', author: '@HoNomIzU' },
    { title: 'Directing Horror', desc: 'A damp, gloomy atmosphere. A collection of things I personally find scary.', messages: '6.1M', plots: '70 Plots', author: '@ShortFrug0053' },
    { title: 'Four Seasons and Culture of Modern Japan + AI Behavior', desc: 'Designed for modern Japan and youth-oriented stories.', messages: '5,029M', plots: '1,867 Plots', author: '@NightBird_48' },
    { title: 'AI Conversation Adjustment Lore', desc: 'This single volume should cover everything.', messages: '6,015M', plots: '15,594 Plots', author: '@Yamazakey' },
  ],
  episode: [
    { role: 'narration', text: "Takuzo and Miki have arrived at Tunnel No. 5, one of Mie Prefecture's three most terrifying haunted spots." },
    { role: 'narration', text: 'They reach the entrance.' },
    { role: 'character', name: 'Takuzo', text: 'So this is Tunnel No. 5.' },
    { role: 'character', name: 'Miki', text: 'Yeah, looks like it.' },
  ],
  released: '2026.10.27',
  updated: '2026.10.27',
  related: [
    { id: 's5', title: 'The Smile Rooms', desc: 'Such a happy place, just for you... remember to SMILE!', tags: '#oc #horror #fantasy #slowburn', author: '@FemmeSouleHorrorStuff', count: '2.9K', cover: 'from-zinc-900 via-zinc-700 to-black' },
    { id: 's2', title: 'End of the Road...', desc: 'In a ruined world, three travelers appear before you as you live in...', tags: '#Apocalypse #PostApocalyptic', author: '@BaldDull8152', count: '2.9K', cover: 'from-stone-500 via-stone-700 to-zinc-900' },
    { id: 's4', title: 'Cult of the King in Yellow', desc: 'On the surface, they operate as an art salon, book club, or theater...', tags: '#cult #mystery', author: '@Someone', count: '486', cover: 'from-amber-700 via-yellow-900 to-black' },
  ],
}

function blankDetail(id: string): StoryDetail {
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

function fromCard(s: Story): StoryDetail {
  return {
    ...blankDetail(s.id),
    title: s.title,
    summary: s.desc,
    cover: s.cover,
    chatCount: s.count,
    about: [{ heading: 'Situation', items: [s.desc] }],
  }
}

export function getStoryDetail(id: string): StoryDetail {
  if (id === tunnel5.id) return tunnel5
  const s = stories.find((x) => x.id === id)
  return s ? fromCard(s) : blankDetail(id)
}
