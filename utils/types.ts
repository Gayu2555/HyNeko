// Tipe domain bersama (tanpa data demo). Dulu tipe-tipe ini tinggal di
// useMockData.ts bersama data contoh yang kini sudah dibuang; file mock
// dipertahankan sebagai re-export tipis agar impor lama tidak pecah.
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
