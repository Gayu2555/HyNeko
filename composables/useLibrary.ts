import type { Story } from '~/composables/useMockData'
import { useApi } from '~/composables/useApi'
import { plotToStoryCard } from '~/composables/usePlotStory'

export interface LibrarySourcebook {
  id?: string
  title: string
  description: string
  entries: { keyword: string; content: string }[]
}

/** Story gabungan DB + mock (DB diprioritaskan). */
export function useLibrary() {
  const { listDocs, loadDoc, loadDocWithMeta } = useApi()
  const stories = ref<Story[]>([])
  const sourcebooks = ref<LibrarySourcebook[]>([])
  const loading = ref(true)

  async function load() {
    loading.value = true
    try {
      const [plotIds, storyIds, sbIds] = await Promise.all([
        listDocs('plot'),
        listDocs('story'),
        listDocs('sourcebook'),
      ])
      const [dbPlots, dbStories, dbSbs] = await Promise.all([
        Promise.all(plotIds.map(async (id) => {
          const row = await loadDocWithMeta('plot', id).catch(() => null)
          if (!row?.data || !Object.keys(row.data).length) return null
          // Like hidup di dokumen terpisah agar tidak menimpa suntingan plot.
          const like = await loadDoc('like', id).catch(() => null)
          const liked = like?.liked === true
          const card = plotToStoryCard({ id, ...row.data, _updatedAt: row.updatedAt })
          return { ...card, likedByUser: liked, likes: (card.likes || 0) + (liked ? 1 : 0) }
        })),
        Promise.all(storyIds.map(async (id) => {
          const row = await loadDocWithMeta('story', id).catch(() => null)
          if (!row?.data || !Object.keys(row.data).length) return null
          const like = await loadDoc('like', id).catch(() => null)
          const liked = like?.liked === true
          const card = plotToStoryCard({ id, ...row.data, _updatedAt: row.updatedAt })
          return { ...card, likedByUser: liked, likes: (card.likes || 0) + (liked ? 1 : 0) }
        })),
        Promise.all(sbIds.map(async (id) => {
          const doc = await loadDoc('sourcebook', id).catch(() => null)
          return doc ? { id, ...doc } : null
        })),
      ])
      const merged = new Map<string, Story>()
      for (const story of dbStories.filter(Boolean) as Story[]) merged.set(story.id, story)
      for (const plot of dbPlots.filter(Boolean) as Story[]) merged.set(plot.id, plot)
      stories.value = [...merged.values()].filter((s) => Boolean(s.title))
      sourcebooks.value = (dbSbs.filter(Boolean) as LibrarySourcebook[]).filter((b) => Boolean(b.title))
    } catch {
      stories.value = []
      sourcebooks.value = []
    }
    loading.value = false
  }

  return { stories, sourcebooks, loading, load }
}