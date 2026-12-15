<script setup lang="ts">
import { ChevronLeft } from 'lucide-vue-next'
import { clearRecentSearches, pushRecentSearch, recommendedSearches, useRecentSearches } from '~/composables/useApp'
import { useLibrary } from '~/composables/useLibrary'
import { searchSourcebooks, searchStories, topTags } from '~/composables/useDiscovery'
import type { SourcebookLike, StoryHit } from '~/composables/useDiscovery'

const { stories, sourcebooks, load } = useLibrary()
const { goBack } = useBack('/')
const route = useRoute()
const router = useRouter()
const q = ref(String(route.query.q || ''))
const recent = useRecentSearches()
const input = ref<HTMLInputElement>()

const storyHits = computed<StoryHit[]>(() => searchStories(stories.value, q.value) as StoryHit[])
const bookHits = computed<{ book: SourcebookLike; score: number }[]>(() => searchSourcebooks(sourcebooks.value, q.value) as { book: SourcebookLike; score: number }[])
const hasQuery = computed(() => Boolean(q.value.trim()))
const resultCount = computed(() => storyHits.value.length + bookHits.value.length)
const trending = computed(() => topTags(stories.value, 8))
const hitTags = computed(() => topTags(storyHits.value.map((hit: StoryHit) => hit.story), 8))

function run(term: string, remember = true) {
  q.value = String(term || '')
  if (remember) pushRecentSearch(q.value)
  router.replace({ query: q.value.trim() ? { q: q.value.trim() } : {} }).catch(() => {})
}

function addTag(tag: string) {
  run(`${q.value.trim()} #${tag}`.trim())
}

function clearRecent() {
  clearRecentSearches()
}

onMounted(async () => {
  await load()
  input.value?.focus()
})
</script>

<template>
  <div>
    <div class="flex items-center gap-2 px-3 py-2">
      <button class="icon-btn text-white" aria-label="Back" @click="goBack"><ChevronLeft :size="24" /></button>
      <input
        ref="input"
        v-model="q"
        aria-label="Search plots and sourcebooks"
        placeholder="Cari plot, #tag, @creator, category:…"
        class="min-w-0 flex-1 rounded-lg border border-brand bg-ink px-3 py-2.5 text-sm outline-none"
        @keydown.enter="run(q)"
      />
    </div>

    <div class="px-4 pt-3 lg:mx-auto lg:w-full lg:max-w-3xl">
      <template v-if="!hasQuery">
        <div class="flex items-center justify-between">
          <h2 class="font-bold">Recent Searches</h2>
          <button v-if="recent.length" class="text-[11px] text-muted underline" @click="clearRecent">Hapus</button>
        </div>
        <div v-if="recent.length" class="mt-3 flex flex-wrap gap-2">
          <button v-for="r in recent" :key="r" class="rounded-full bg-[#3a3a3a] px-4 py-1.5 text-sm" @click="run(r, false)">{{ r }}</button>
        </div>
        <p v-else class="mt-4 text-center text-sm text-muted">Cari plot favoritmu (mis. #crush, @jane, category:horror).</p>

        <h2 class="mt-8 font-bold">Recommended Searches</h2>
        <div class="mt-3 flex flex-wrap gap-2">
          <button v-for="r in recommendedSearches" :key="r" class="rounded-full bg-[#3a3a3a] px-4 py-1.5 text-sm" @click="run(r)">{{ r }}</button>
        </div>

        <template v-if="trending.length">
          <h2 class="mt-8 font-bold">Trending Tags</h2>
          <div class="mt-3 flex flex-wrap gap-2">
            <button v-for="tag in trending" :key="tag" class="rounded-full border border-line bg-panel px-4 py-1.5 text-sm" @click="run(`#${tag}`)">#{{ tag }}</button>
          </div>
        </template>
      </template>

      <template v-else>
        <p class="text-xs text-muted">{{ resultCount }} hasil untuk “{{ q }}”</p>

        <div v-if="hitTags.length" class="mt-2 flex flex-wrap gap-1.5">
          <button v-for="tag in hitTags" :key="tag" class="rounded-full bg-[#3a3a3a] px-2.5 py-1 text-[11px]" @click="addTag(tag)">#{{ tag }}</button>
        </div>

        <section v-if="storyHits.length" class="mt-3">
          <h3 class="mb-1 text-[11px] font-bold uppercase tracking-wide text-muted">Plots</h3>
          <NuxtLink v-for="hit in storyHits" :key="`story-${hit.story.id}`" :to="`/story/${hit.story.id}`" class="flex items-center gap-3 py-3">
            <div class="h-16 w-12 shrink-0 rounded-lg bg-gradient-to-br" :class="hit.story.cover" />
            <div class="min-w-0 flex-1">
              <p class="truncate font-bold">{{ hit.story.title }}</p>
              <p class="line-clamp-2 text-xs text-muted">{{ hit.story.desc }}</p>
              <p v-if="hit.story.tags?.length" class="mt-1 truncate text-[10px] text-brand-soft">{{ hit.story.tags.slice(0, 4).map((tag) => `#${tag}`).join(' ') }}</p>
            </div>
          </NuxtLink>
        </section>

        <section v-if="bookHits.length" class="mt-3 border-t border-line pt-2">
          <h3 class="mb-1 text-[11px] font-bold uppercase tracking-wide text-muted">Sourcebooks</h3>
          <NuxtLink v-for="hit in bookHits" :key="`book-${hit.book.id || hit.book.title}`" to="/sourcebooks" class="flex items-center gap-3 py-3">
            <div class="h-14 w-11 shrink-0 rounded-lg bg-gradient-to-br from-emerald-700 to-slate-900" />
            <div class="min-w-0">
              <p class="truncate font-bold">{{ hit.book.title }}</p>
              <p class="line-clamp-2 text-xs text-muted">{{ hit.book.description || hit.book.desc }}</p>
            </div>
          </NuxtLink>
        </section>

        <p v-if="!resultCount" class="py-16 text-center text-sm text-muted">Tidak ada plot atau sourcebook untuk “{{ q }}”.</p>
      </template>
    </div>
  </div>
</template>
