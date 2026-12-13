import type { Story } from '~/utils/types'
import { useApi } from '~/composables/useApi'
import { plotToStoryCard } from '~/composables/usePlotStory'

export interface LibrarySourcebook {
  id?: string
  title: string
  description: string
  entries: { keyword: string; content: string }[]
}

/**
 * Katalog dari DB via endpoint bulk /api/doc/list-data:
 * satu request per type (data + updatedAt + liked), bukan pola
 * list → load per-id → load like (N+1) seperti sebelumnya.
 * Plot menang atas story legacy dengan id sama.
 */
export function useLibrary() {
  const { listData } = useApi()
  const stories = ref<Story[]>([])
  const sourcebooks = ref<LibrarySourcebook[]>([])
  const loading = ref(true)

  async function load() {
    loading.value = true
    try {
      const [plotRows, storyRows, sbRows] = await Promise.all([
        listData('plot').catch(() => []),
        listData('story').catch(() => []),
        listData('sourcebook').catch(() => []),
      ])
      const toStory = (row: { id: string; data: any; updatedAt: number; liked?: boolean }): Story | null => {
        if (!row?.data || !Object.keys(row.data).length) return null
        const card = plotToStoryCard({ id: row.id, ...row.data, _updatedAt: row.updatedAt })
        const liked = row.liked === true
        return { ...card, likedByUser: liked, likes: (card.likes || 0) + (liked ? 1 : 0) }
      }
      const merged = new Map<string, Story>()
      for (const row of storyRows) {
        const story = toStory(row)
        if (story) merged.set(story.id, story)
      }
      for (const row of plotRows) {
        const story = toStory(row)
        if (story) merged.set(story.id, story)
      }
      stories.value = [...merged.values()].filter((s) => Boolean(s.title))
      sourcebooks.value = sbRows
        .filter((row) => row?.data && Object.keys(row.data).length)
        .map((row) => ({ id: row.id, ...row.data }))
        .filter((b: any) => Boolean(b.title))
    } catch {
      stories.value = []
      sourcebooks.value = []
    }
    loading.value = false
  }

  return { stories, sourcebooks, loading, load }
}
