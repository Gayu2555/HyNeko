// Discovery + search scoring — implementasi murni di packages/st-core/src/discovery.js
// agar bisa diuji dengan node:test tanpa build Nuxt.
// @ts-ignore - modul JS murni
export {
  parseCount,
  parseQuery,
  matchScore,
  searchStories,
  searchSourcebooks,
  storyTimestamp,
  engagementScore,
  recencyScore,
  interestScore,
  discoveryScore,
  rankingScore,
  rankStories,
  topTags,
  formatRelative,
} from '~/packages/st-core/src/discovery.js'

import type { Story } from '~/composables/useMockData'

export type DiscoveryMode = 'discover' | 'latest' | 'ranking'

export interface ParsedQuery {
  phrase: string
  terms: string[]
  tags: string[]
  creators: string[]
  categories: string[]
}

export interface StoryHit {
  story: Story
  score: number
}

export interface SourcebookLike {
  id?: string
  title: string
  description?: string
  desc?: string
  entries?: { keyword?: string; content?: string }[]
}

export interface RankOptions {
  mode?: DiscoveryMode
  query?: string
  interests?: string[]
  category?: string
  now?: number
  includePrivate?: boolean
}
