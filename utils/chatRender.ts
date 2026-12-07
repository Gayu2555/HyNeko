// @ts-ignore - parser murni JS agar bisa diuji tanpa build Nuxt
export {
  parseMessageSegments,
  parseSpeakerMessage,
  parseInlineMarkdown,
  splitInlineSegments,
  splitSpeakerBlocks,
  splitSpeakerLabel,
  splitSpeakerTurns,
} from '~/packages/st-core/src/chat-render.js'

export type ChatSegmentKind = 'action' | 'speech' | 'text'

export interface ChatSegment {
  kind: ChatSegmentKind
  text: string
}

export interface Speaker {
  name: string
  aliases?: string[]
  avatar?: string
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
