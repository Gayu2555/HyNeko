<script setup lang="ts">
import { Search, ChevronLeft, ChevronRight, Bell } from 'lucide-vue-next'
import { useLibrary } from '~/composables/useLibrary'
import { useRecentSearches } from '~/composables/useApp'
import { rankStories, type DiscoveryMode } from '~/composables/useDiscovery'

const { stories, load } = useLibrary()
const { show } = useToast()
const modes: { id: DiscoveryMode; label: string }[] = [
  { id: 'discover', label: 'Discover' },
  { id: 'latest', label: 'Latest' },
  { id: 'ranking', label: 'Ranking' },
]
const mode = ref<DiscoveryMode>('discover')
const categories = ['All', 'Featured', 'Story Chat', 'Visual Novel'] as const
const category = ref('All')
const recent = useRecentSearches()
const clock = ref(Date.now())
const visibleStories = computed(() => rankStories(stories.value, {
  mode: mode.value,
  category: category.value,
  interests: recent.value,
  now: clock.value,
}))
const isRanking = computed(() => mode.value === 'ranking')

const hint = computed(() => {
  if (mode.value === 'latest') return 'Terbaru diperbarui'
  if (mode.value === 'ranking') return 'Paling populer sepanjang waktu'
  return 'Dipilih dari kebaruan, aktivitas, dan minat pencarianmu'
})

onMounted(async () => {
  await load()
  clock.value = Date.now()
})

// Banner carousel desktop (gaya Zeta): slide dari cerita teratas.
// coverImage adalah key object-storage — resolusi lewat cache bersama,
// sama seperti StoryCard (bukan URL mentah).
const { getObjectDataUrl } = useApi()
const bannerUrls = ref<Record<string, string>>({})
const bannerIndex = ref(0)
const banners = computed(() => visibleStories.value.slice(0, 6))
const bannerTimer = ref<ReturnType<typeof setInterval> | null>(null)
function nextBanner() {
  if (!banners.value.length) return
  bannerIndex.value = (bannerIndex.value + 1) % banners.value.length
}
function prevBanner() {
  if (!banners.value.length) return
  bannerIndex.value = (bannerIndex.value - 1 + banners.value.length) % banners.value.length
}
onMounted(() => {
  bannerTimer.value = setInterval(() => { if (!document.hidden) nextBanner() }, 5000)
  const resolveBanners = banners.value
  void Promise.all(resolveBanners.map(async (s) => {
    if (!s.coverImage) return
    try {
      const url = await getObjectDataUrl(s.coverImage)
      if (url) bannerUrls.value = { ...bannerUrls.value, [s.id]: url }
    } catch { /* gradient tetap tampil */ }
  }))
})
onUnmounted(() => {
  if (bannerTimer.value) clearInterval(bannerTimer.value)
  bannerTimer.value = null
})
</script>

<template>
  <div>
    <header class="sticky top-0 z-10 bg-ink px-4 pt-3">
      <div class="flex items-center justify-between">
        <div class="flex gap-3">
          <h1
            v-for="m in modes"
            :key="m.id"
            class="tab-title cursor-pointer"
            :class="{ active: mode === m.id }"
            @click="mode = m.id"
          >{{ m.label }}</h1>
        </div>
        <div class="flex items-center gap-1">
          <NuxtLink to="/search" class="icon-btn" aria-label="Search"><Search :size="20" /></NuxtLink>
          <span class="icon-btn hidden cursor-default lg:grid" aria-hidden="true"><Bell :size="20" /></span>
        </div>
      </div>

      <div class="flex items-center gap-1 overflow-x-auto py-3">
        <button v-for="c in categories" :key="c" class="chip shrink-0" :class="{ active: category === c }" @click="category = c">
          {{ c }}
        </button>
      </div>
      <p class="pb-2 text-[11px] text-muted">{{ hint }}</p>
    </header>

    <!-- Banner carousel: hanya desktop (lg+), gaya Zeta. Mobile tidak berubah. -->
    <section v-if="!isRanking && banners.length" class="relative mx-4 mb-4 hidden overflow-hidden rounded-2xl lg:block" aria-label="Featured stories">
      <div class="flex transition-transform duration-500 ease-out" :style="{ transform: `translateX(-${bannerIndex * 100}%)` }">
        <NuxtLink
          v-for="(s, i) in banners"
          :key="s.id"
          :to="`/story/${s.id}`"
          class="relative block aspect-[21/6] w-full shrink-0 overflow-hidden bg-card"
        >
          <div class="absolute inset-0 bg-gradient-to-r" :class="s.cover" />
          <img v-if="bannerUrls[s.id]" :src="bannerUrls[s.id]" alt="" class="absolute inset-0 h-full w-full object-cover" loading="lazy" />
          <div class="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
          <div class="absolute inset-x-0 bottom-0 p-5">
            <p class="max-w-xl truncate text-xl font-black">{{ s.title }}</p>
            <p class="mt-1 line-clamp-2 max-w-xl text-sm text-white/85">{{ s.desc }}</p>
          </div>
          <span class="absolute bottom-3 right-4 text-[11px] text-white/70">{{ i + 1 }}/{{ banners.length }}</span>
        </NuxtLink>
      </div>
      <button class="absolute left-3 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-white backdrop-blur hover:bg-black/70" aria-label="Banner sebelumnya" @click="prevBanner"><ChevronLeft :size="18" /></button>
      <button class="absolute right-3 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-white backdrop-blur hover:bg-black/70" aria-label="Banner berikutnya" @click="nextBanner"><ChevronRight :size="18" /></button>
    </section>

    <ol v-if="isRanking" class="px-4 pb-4">
      <li v-if="!visibleStories.length" class="py-16 text-center text-sm text-muted">
        No stories yet. <NuxtLink to="/plots/new" class="text-brand-soft underline">Create one</NuxtLink>.
      </li>
      <li v-for="(s, i) in visibleStories" :key="s.id">
        <NuxtLink :to="`/story/${s.id}`" class="flex items-center gap-3 py-3">
          <span class="w-6 text-center text-lg font-black" :class="Number(i) < 3 ? 'text-brand-soft' : 'text-muted'">{{ Number(i) + 1 }}</span>
          <div class="h-16 w-12 shrink-0 rounded-lg bg-gradient-to-br" :class="s.cover" />
          <div class="min-w-0 flex-1"><p class="truncate font-bold">{{ s.title }}</p><p class="truncate text-xs text-muted">{{ s.desc }}</p></div>
          <span class="text-xs text-muted">{{ s.count }}</span>
        </NuxtLink>
      </li>
    </ol>
    <div v-else class="grid grid-cols-2 gap-3 px-3 pb-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
      <p v-if="!visibleStories.length" class="col-span-2 py-16 text-center text-sm text-muted">
        No stories here yet. <NuxtLink to="/plots/new" class="text-brand-soft underline">Create one</NuxtLink>.
      </p>
      <StoryCard v-for="s in visibleStories" :key="s.id" :story="s" />
    </div>
  </div>
</template>
