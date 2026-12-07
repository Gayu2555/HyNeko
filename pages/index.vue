<script setup lang="ts">
import { Search, Bell } from 'lucide-vue-next'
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
const showNotif = ref(false)

const notifications = ref([
  { id: 1, text: 'ShortFrug0053 updated the sourcebook “Directing Horror”.', to: '/sourcebooks', when: '1h' },
  { id: 2, text: 'NightBird_48 published a new plot.', to: '/feed', when: '3h' },
  { id: 3, text: '“The Lighthouse Keeper” reached 8 messages.', to: '/plots', when: '1d' },
])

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

function clearNotifications() {
  notifications.value = []
  show('Notifications cleared', 'success')
}

onMounted(async () => {
  await load()
  clock.value = Date.now()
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
          <div class="relative">
            <button class="icon-btn" aria-label="Notifications" :aria-expanded="showNotif" @click="showNotif = !showNotif">
              <Bell :size="20" />
              <span v-if="notifications.length" class="absolute right-1 top-1 h-2 w-2 rounded-full bg-brand" />
            </button>
            <div v-if="showNotif" class="absolute right-0 z-40 mt-1 w-[280px] overflow-hidden rounded-xl border border-line bg-card shadow-2xl">
              <div class="flex items-center justify-between border-b border-line px-3 py-2">
                <span class="text-sm font-bold">Notifications</span>
                <button class="text-[11px] text-brand-soft" @click="clearNotifications">Clear all</button>
              </div>
              <p v-if="!notifications.length" class="px-3 py-6 text-center text-xs text-muted">No notifications</p>
              <NuxtLink
                v-for="n in notifications"
                :key="n.id"
                :to="n.to"
                class="flex items-start gap-2 border-b border-line/60 px-3 py-2.5 text-xs last:border-0 hover:bg-white/5"
                @click="showNotif = false"
              >
                <span class="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
                <span class="min-w-0 flex-1">{{ n.text }}</span>
                <span class="shrink-0 text-[10px] text-muted">{{ n.when }}</span>
              </NuxtLink>
            </div>
          </div>
        </div>
      </div>

      <div class="flex items-center gap-1 overflow-x-auto py-3">
        <button v-for="c in categories" :key="c" class="chip shrink-0" :class="{ active: category === c }" @click="category = c">
          {{ c }}
        </button>
      </div>
      <p class="pb-2 text-[11px] text-muted">{{ hint }}</p>
    </header>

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
    <div v-else class="grid grid-cols-2 gap-3 px-3 pb-4">
      <p v-if="!visibleStories.length" class="col-span-2 py-16 text-center text-sm text-muted">
        No stories here yet. <NuxtLink to="/plots/new" class="text-brand-soft underline">Create one</NuxtLink>.
      </p>
      <StoryCard v-for="s in visibleStories" :key="s.id" :story="s" />
    </div>
  </div>
</template>
