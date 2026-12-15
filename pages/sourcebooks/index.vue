<script setup lang="ts">
import { MessageCircleHeart, ListFilter, ChevronDown, ChevronRight, BookOpen, Trash2 } from 'lucide-vue-next'
import { useLibrary } from '~/composables/useLibrary'

const router = useRouter()
const { sourcebooks: dbBooks, load } = useLibrary()
const { show } = useToast()
const { deleteDoc } = useApi()

const sortBy = ref<'Title' | 'Keywords'>('Title')
const filterOpen = ref(false)
const hideEmpty = ref(false)
const detail = ref<{ id?: string; title: string; description: string; entries: { keyword: string; content: string }[] } | null>(null)
const detailOpen = ref(false)

const list = computed(() => {
  let items = dbBooks.value.map((b) => ({ ...b, description: b.description || '' }))
  if (hideEmpty.value) items = items.filter((b) => b.entries.length > 0)
  items = sortBy.value === 'Title'
    ? items.sort((a, b) => a.title.localeCompare(b.title))
    : items.sort((a, b) => b.entries.length - a.entries.length)
  return items
})

function openDetail(b: { title: string; description: string; entries: { keyword: string; content: string }[] }) {
  detail.value = b
  detailOpen.value = true
}

async function removeBook(b: { title: string; id?: string }) {
  const ok = await confirmDialog({
    title: 'Hapus sourcebook?',
    message: `Sourcebook “${b.title}” akan dihapus permanen.`,
    confirmLabel: 'Hapus',
    tone: 'danger',
  })
  if (!ok) return
  const id = b.id || b.title.trim().toLowerCase().replace(/\s+/g, '-')
  try {
    await deleteDoc('sourcebook', id)
    dbBooks.value = dbBooks.value.filter((x) => x.title !== b.title)
    show(`“${b.title}” deleted`, 'success')
  } catch (e) {
    show(e instanceof Error ? e.message : 'Gagal menghapus sourcebook', 'error')
  }
}

onMounted(load)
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
      <p class="mb-2 text-xs font-bold text-muted">Sort by</p>
      <div class="flex gap-2">
        <button
          v-for="s in (['Title', 'Keywords'] as const)"
          :key="s"
          class="rounded-full px-3 py-1 text-xs"
          :class="sortBy === s ? 'bg-brand text-white' : 'bg-panel text-muted'"
          @click="sortBy = s"
        >{{ s }}</button>
      </div>
      <button
        class="mt-3 w-full rounded-lg bg-panel py-2 text-xs font-semibold"
        :class="hideEmpty ? 'text-brand-soft' : 'text-muted'"
        @click="hideEmpty = !hideEmpty"
      >{{ hideEmpty ? '✓ ' : '' }}Hide sourcebooks without keywords</button>
    </div>

    <div class="mt-3 flex items-center justify-between border-t border-line px-4 pt-3">
      <span class="text-xs text-muted">{{ list.length }} sourcebooks</span>
      <IconMenu
        trigger
        align="right"
        label="Sort sourcebooks"
        :items="[
          { label: 'Title', onSelect: () => (sortBy = 'Title') },
          { label: 'Keywords', onSelect: () => (sortBy = 'Keywords') },
        ]"
      >
        <template #trigger>
          <span class="flex items-center gap-0.5 text-sm text-muted">Type <ChevronDown :size="14" /></span>
        </template>
      </IconMenu>
    </div>

    <p v-if="!list.length" class="py-40 text-center text-muted">No Sourcebooks created yet</p>
    <ul v-else class="grid gap-3 p-4 lg:mx-auto lg:w-full lg:max-w-5xl lg:grid-cols-2 xl:grid-cols-3">
      <li v-for="b in list" :key="b.title" class="flex items-center gap-2 rounded-xl bg-card px-4 py-3.5">
        <button class="flex min-w-0 flex-1 items-center gap-3 text-left" @click="openDetail(b)">
          <div class="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-panel text-brand-soft">
            <BookOpen :size="18" />
          </div>
          <div class="min-w-0 flex-1">
            <p class="truncate text-[15px] font-bold">{{ b.title }}</p>
            <p class="mt-1 truncate text-xs text-muted">{{ b.description || 'No description' }}</p>
            <p class="mt-1 text-xs text-muted">{{ b.entries.length }} keywords</p>
          </div>
        </button>
        <button class="icon-btn shrink-0" aria-label="Delete sourcebook" @click="removeBook(b)"><Trash2 :size="16" /></button>
        <button class="shrink-0 text-muted" aria-label="Open sourcebook" @click="openDetail(b)"><ChevronRight :size="16" /></button>
      </li>
    </ul>

    <AppSheet v-model="detailOpen" :title="detail?.title || 'Sourcebook'">
      <div v-if="detail" class="space-y-3">
        <p class="text-sm text-muted">{{ detail.description || 'No description' }}</p>
        <p class="text-xs font-bold text-muted">{{ detail.entries.length }} keywords</p>
        <div v-for="e in detail.entries" :key="e.keyword" class="rounded-xl bg-panel p-3">
          <p class="text-sm font-bold">{{ e.keyword }}</p>
          <p class="mt-1 whitespace-pre-line text-xs text-[#ddd]">{{ e.content }}</p>
        </div>
        <p v-if="!detail.entries.length" class="py-6 text-center text-xs text-muted">No keywords yet.</p>
      </div>
    </AppSheet>

    <Fab />
  </div>
</template>
