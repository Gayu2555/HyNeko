// @ts-ignore - parser murni JS agar bisa diuji tanpa build Nuxt
export {
  parseMessageSegments,
  parseSpeakerMessage,
  parseInlineMarkdown,
  splitInlineSegments,
  splitSpeakerBlocks,
  splitSpeakerLabel,
  splitSpeakerTurns,
} from '~/packages/st-core/src/index.js'

export type ChatSegmentKind = 'action' | 'speech' | 'text'

export interface ChatSegment {
  kind: ChatSegmentKind
  text: string
}

export interface Speaker {
  name: string
  aliases?: string[]
  /** PP hanya untuk cast resmi; NPC spawn kekosongan (tanpa foto, tanpa lingkaran inisial). */
  avatar?: string
  /** true = cast resmi dari plot/bible; false = NPC spawn situasional. */
  official?: boolean
}

export interface SpeakerTurn {
  speaker: string
  segments: ChatSegment[]
}

export interface InlineToken {
  text: string
  bold?: boolean
  italic?: boolean
  strike?: boolean
  code?: boolean
}

/**
 * Format slug id chat ("pintu-yang-tidak-tertutup-rapat-mxde7y6n") menjadi
 * judul terbaca. Dipakai UI sebagai jaring pengaman terakhir bila server
 * lama/masih belum mengirim judul plot induk — slug mentah tidak pernah
 * tampil lagi ke pengguna. Judul yang sudah mengandung spasi tidak diubah.
 */
export function prettifyChatTitle(value: string): string {
  const raw = String(value || '').trim()
  if (!raw) return ''
  if (/\s/.test(raw)) return raw
  const withoutSuffix = raw.replace(/-[a-z0-9]{6,8}$/i, '')
  const words = withoutSuffix.split('-').map((word) => word.trim()).filter(Boolean)
  if (!words.length) return raw
  const sentence = words.join(' ')
  return sentence.charAt(0).toUpperCase() + sentence.slice(1)
}
