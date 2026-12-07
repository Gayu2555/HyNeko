<script setup lang="ts">
import { MessageCircleHeart, ListFilter } from 'lucide-vue-next'
import { feedPosts } from '~/composables/useDraft'
import { useApi } from '~/composables/useApi'
import { useLibrary } from '~/composables/useLibrary'
import { stories as mockStories } from '~/composables/useMockData'
import { formatRelative } from '~/composables/useDiscovery'
import { parseInlineMarkdown } from '~/utils/chatRender'

const router = useRouter()
const { listDocs, loadDocWithMeta } = useApi()
const { stories: libraryStories, load: loadLibrary } = useLibrary()
const { profile, loadProfile } = useProfileBackend()
const dbPosts = ref<{ text: string; when: string; author?: string; handle?: string }[]>([])
const filterOpen = ref(false)
const scope = ref<'All' | 'Mine' | 'Others'>('All')

const withStory = computed(() =>
  feedPosts.flatMap((p) => {
    const story = libraryStories.value.find((s) => s.id === p.storyId)
      || mockStories.find((s) => s.id === p.storyId)
    return story ? [{ ...p, story }] : []
  }),
)
const showMine = computed(() => scope.value !== 'Others')
const showOthers = computed(() => scope.value !== 'Mine')

function postLines(value: string) {
  return String(value || '').split('\n').map((line) => parseInlineMarkdown(line))
}

onMounted(async () => {
  await Promise.all([loadProfile(), loadLibrary()])
  const ids = await listDocs('post').catch(() => [])
  const rows = await Promise.all(ids.map(async (id) => {
    const row = await loadDocWithMeta('post', id).catch(() => null)
    if (!row?.data || !Object.keys(row.data).length) return null
    return { id, ...row.data, updatedAt: row.updatedAt }
  }))
  dbPosts.value = rows.filter(Boolean).map((p: any) => ({
    text: p.text,
    when: p.updatedAt ? formatRelative(p.updatedAt) : (p.when || 'just now'),
    author: p.author,
    handle: p.handle,
    updatedAt: Number(p.updatedAt) || 0,
  })).sort((a: any, b: any) => b.updatedAt - a.updatedAt)
})
</script>

<template>
  <div class="relative min-h-full">
    <header class="flex items-center justify-between px-4 pt-3">
      <PlotsTabs />
      <div class="flex items-center gap-1">
        <button class="icon-btn" aria-label="Chats" @click="router.push('/chats')"><MessageCircleHeart :size="20" /></button>
        <button class="icon-btn" aria-label="Filter" :aria-expanded="filterOpen" @click="filterOpen = !filterOpen"><ListFilter :size="20" /></button>
      </div>
    </header>

    <div v-if="filterOpen" class="mt-2 rounded-xl border border-line bg-card p-3">
      <p class="mb-2 text-xs font-bold text-muted">Show</p>
      <div class="flex gap-2">
        <button
          v-for="s in (['All', 'Mine', 'Others'] as const)"
          :key="s"
          class="rounded-full px-3 py-1 text-xs"
          :class="scope === s ? 'bg-brand text-white' : 'bg-panel text-muted'"
          @click="scope = s"
        >{{ s === 'Mine' ? 'My posts' : s === 'Others' ? 'Others' : 'All posts' }}</button>
      </div>
    </div>

    <div class="mt-3 space-y-5 border-t border-line p-4 pb-24">
      <template v-if="showMine">
        <article v-for="(p, i) in dbPosts" :key="'db' + i" class="rounded-xl bg-card p-4">
          <p class="text-sm font-bold">{{ p.author || profile.nickname }} <span class="font-normal text-muted">{{ p.when }}</span></p>
          <div class="mt-2 space-y-0.5 text-sm">
            <p v-for="(tokens, lineIndex) in postLines(p.text)" :key="lineIndex" class="whitespace-pre-wrap">
              <span
                v-for="(token, tokenIndex) in tokens"
                :key="tokenIndex"
                :class="{ 'font-bold': token.bold, 'italic': token.italic, 'line-through': token.strike, 'font-mono text-[0.9em]': token.code }"
              >{{ token.text }}</span>
            </p>
          </div>
        </article>
      </template>

      <template v-if="showOthers">
        <article v-for="p in withStory" :key="p.handle + p.when">
          <div class="flex items-center gap-3">
            <div class="h-10 w-10 rounded-full bg-gradient-to-br from-pink-200 to-slate-300" />
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-bold">{{ p.name }} <span class="font-normal text-muted">{{ p.when }}</span></p>
              <p class="truncate text-xs text-muted">{{ p.text }}</p>
            </div>
          </div>
          <NuxtLink :to="`/story/${p.story.id}`" class="mt-3 flex gap-3 rounded-xl bg-card p-3">
            <div class="h-20 w-16 shrink-0 rounded-lg bg-gradient-to-br" :class="p.story.cover" />
            <div class="min-w-0">
              <p class="truncate font-bold">{{ p.story.title }}</p>
              <p class="mt-1 line-clamp-2 text-xs text-muted">{{ p.story.desc }}</p>
            </div>
          </NuxtLink>
        </article>
      </template>
    </div>
    <Fab />
  </div>
</template>
