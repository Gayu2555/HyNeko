/** Bottom sheet "What do you want to create?" */
export const useCreateSheet = () => useState('create-sheet', () => false)

const RECENT_SEARCH_KEY = 'yume_recent_searches'

export const useRecentSearches = () => useState<string[]>('recent-searches', () => {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(RECENT_SEARCH_KEY) : ''
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.map(String).map((value) => value.trim()).filter(Boolean).slice(0, 8) : []
  } catch {
    return []
  }
})

export function pushRecentSearch(term: string) {
  const value = String(term || '').trim()
  if (!value) return
  const recent = useRecentSearches()
  recent.value = [value, ...recent.value.filter((entry) => entry !== value)].slice(0, 8)
  try { localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(recent.value)) } catch { /* abaikan */ }
}

export function clearRecentSearches() {
  const recent = useRecentSearches()
  recent.value = []
  try { localStorage.removeItem(RECENT_SEARCH_KEY) } catch { /* abaikan */ }
}

export const recommendedSearches = ['survival', 'rpg', 'christmas', 'fantasy', 'zombie']

export interface Persona {
  description: string
  role: string
  appearance: string
  personality: string
  background: string
  goals: string
  speechStyle: string
  knowledge: string
  relationships: string
  state: string
}

export const emptyPersona = (): Persona => ({
  description: '', role: '', appearance: '', personality: '', background: '', goals: '',
  speechStyle: '', knowledge: '', relationships: '', state: '',
})

export interface Profile { nickname: string; id: string; intro: string; avatar: string; banner: string; persona: Persona }
export const useProfile = () =>
  useState<Profile>('profile', () => ({
    nickname: 'Jane', id: 'jane', intro: '', avatar: '', banner: '', persona: emptyPersona(),
  }))

/** Rangkai persona terstruktur menjadi character sheet ringkas untuk prompt. */
export function composePersona(profile?: Profile | null, maxChars = 1200): string {
  if (!profile) return ''
  const p = profile.persona && typeof profile.persona === 'object' ? profile.persona : emptyPersona()
  const name = profile.nickname || 'User'
  if (p.description) return `Name: ${name}\n${p.description}`.slice(0, maxChars)
  const body = [
    p.role ? `Role/Identity: ${p.role}` : '',
    p.appearance ? `Appearance: ${p.appearance}` : '',
    p.personality ? `Personality: ${p.personality}` : '',
    p.background ? `Background: ${p.background}` : '',
    p.goals ? `Goals: ${p.goals}` : '',
    p.speechStyle ? `Speech style: ${p.speechStyle}` : '',
    p.knowledge ? `Knows / doesn't know: ${p.knowledge}` : '',
    p.relationships ? `Relationships: ${p.relationships}` : '',
    p.state ? `Current state: ${p.state}` : '',
  ].filter(Boolean).join('\n')
  const fallback = profile.intro ? `Name: ${name}\n${profile.intro}` : ''
  return (body ? `Name: ${name}\n${body}` : fallback).slice(0, maxChars)
}

export interface PieceEntry {
  id: string
  label: string
  amount: number
  at: number
}

/** Saldo Pieces (mata uang in-app). */
export const usePieces = () =>
  useState<number>('pieces', () => Number(localStorage.getItem('yume_pieces') || 0))

/** Riwayat transaksi Pieces. */
export const usePieceLog = () =>
  useState<PieceEntry[]>('piece-log', () => {
    try {
      return JSON.parse(localStorage.getItem('yume_piece_log') || '[]')
    } catch {
      return []
    }
  })

/** Pengaturan auto top-up Pieces. */
export const useAutoTopUp = () =>
  useState<{ enabled: boolean; amount: number }>('auto-top-up', () => {
    try {
      return JSON.parse(localStorage.getItem('yume_auto_topup') || '{"enabled":false,"amount":100}')
    } catch {
      return { enabled: false, amount: 100 }
    }
  })

/** Tambah/kurangi Pieces sekaligus mencatat riwayatnya. */
/** Muat/simpan profil dari backend (doc `profile`, id `me`). */
export function useProfileBackend() {
  const profile = useProfile()
  const { loadDoc, saveDoc } = useApi()
  const loaded = useState('profile-loaded', () => false)

  async function loadProfile() {
    try {
      const doc = await loadDoc('profile', 'me')
      if (doc && doc.nickname) {
        const docPersona = doc.persona && typeof doc.persona === 'object' ? doc.persona : {}
        profile.value = {
          ...profile.value,
          ...doc,
          persona: { ...emptyPersona(), ...profile.value.persona, ...docPersona },
        }
      }
    } catch { /* error ditampilkan oleh banner global */ }
    loaded.value = true
    return profile.value
  }

  async function saveProfile() {
    await saveDoc('profile', 'me', profile.value)
    loaded.value = true
  }

  return { profile, loaded, loadProfile, saveProfile }
}

export function usePiecesWallet() {
  const pieces = usePieces()
  const log = usePieceLog()

  function persist() {
    localStorage.setItem('yume_pieces', String(pieces.value))
    localStorage.setItem('yume_piece_log', JSON.stringify(log.value))
  }

  function addPieces(amount: number, label: string) {
    pieces.value = Math.max(0, pieces.value + amount)
    log.value = [
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, label, amount, at: Date.now() },
      ...log.value,
    ].slice(0, 50)
    persist()
  }

  return { pieces, log, addPieces }
}
