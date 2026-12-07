<script setup lang="ts">
import { MessageCircleHeart, ListFilter, Pencil, Trash2, BarChart3, ChevronDown } from 'lucide-vue-next'

const router = useRouter()
const { show } = useToast()
const { listDocs, loadDoc, deleteDoc } = useApi()

interface PlotItem {
  id: string
  title: string
  messages: number
  avatar: string
  type: 'Roleplay' | 'Interactive'
  visibility: 'Public' | 'Private'
}

const list = ref<PlotItem[]>([])
const tab = ref<'Public' | 'Private'>('Public')
const tabs = ['Public', 'Private'] as const
const typeFilter = ref<'All' | 'Roleplay' | 'Interactive'>('All')
const sortBy = ref<'Latest update' | 'Message count' | 'Title'>('Latest update')
const minMessages = ref(0)
const filterOpen = ref(false)
const statsOpen = ref(false)
const statsFor = ref<PlotItem | null>(null)
const loading = ref(false)

const visible = computed(() => {
  let items = list.value.filter((p) => (tab.value === 'Private' ? p.visibility === 'Private' : p.visibility !== 'Private'))
  if (typeFilter.value !== 'All') items = items.filter((p) => p.type === typeFilter.value)
  if (minMessages.value > 0) items = items.filter((p) => p.messages >= minMessages.value)
  if (sortBy.value === 'Message count') items = [...items].sort((a, b) => b.messages - a.messages)
  if (sortBy.value === 'Title') items = [...items].sort((a, b) => a.title.localeCompare(b.title))
  return items
})
const total = computed(() => list.value.reduce((n, p) => n + p.messages, 0))

async function loadPlots() {
  loading.value = true
  try {
    const ids = await listDocs('plot')
    const docs = (await Promise.all(ids.map((id) => loadDoc('plot', id).catch(() => null)))).filter(Boolean) as any[]
    const fromDb: PlotItem[] = docs.map((d) => ({
      id: d.id,
      title: d.title || d.id,
      messages: Number(d.messages || 0),
      avatar: d.avatar || 'from-violet-300 to-indigo-500',
      type: d.type === 'Interactive' ? 'Interactive' : 'Roleplay',
      visibility: d.visibility === 'Private' ? 'Private' : 'Public',
    }))
    list.value = fromDb
  } catch {
    list.value = []
  }
  loading.value = false
}

function editPlot(p: PlotItem) {
  router.push(`/plots/new?id=${encodeURIComponent(p.id)}`)
}

async function deletePlot(p: PlotItem) {
  const ok = await confirmDialog({
    title: 'Hapus plot?',
    message: `Plot “${p.title}” akan dihapus permanen.`,
    confirmLabel: 'Hapus',
    tone: 'danger',
  })
  if (!ok) return
  try {
    await deleteDoc('plot', p.id)
    list.value = list.value.filter((x) => x.id !== p.id)
    show(`“${p.title}” deleted`, 'success')
  } catch (e) {
    show(e instanceof Error ? e.message : 'Gagal menghapus plot', 'error')
  }
}

function openStats(p: PlotItem) {
  statsFor.value = p
  statsOpen.value = true
}

function openChat(p: PlotItem) {
  router.push(`/chat/${p.id}`)
}

onMounted(loadPlots)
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

    <!-- filter -->
    <div v-if="filterOpen" class="mt-2 rounded-xl border border-line bg-card p-3">
      <p class="mb-2 text-xs font-bold text-muted">Type</p>
      <div class="flex gap-2">
        <button
          v-for="t in (['All', 'Roleplay', 'Interactive'] as const)"
          :key="t"
          class="rounded-full px-3 py-1 text-xs"
          :class="typeFilter === t ? 'bg-brand text-white' : 'bg-panel text-muted'"
          @click="typeFilter = t"
        >{{ t }}</button>
      </div>
      <p class="mb-2 mt-3 text-xs font-bold text-muted">Minimum messages</p>
      <div class="flex gap-2">
        <button
          v-for="n in [0, 10, 50]"
          :key="n"
          class="rounded-full px-3 py-1 text-xs"
          :class="minMessages === n ? 'bg-brand text-white' : 'bg-panel text-muted'"
          @click="minMessages = n"
        >{{ n === 0 ? 'Any' : `${n}+` }}</button>
      </div>
      <button class="mt-3 w-full rounded-lg bg-panel py-2 text-xs font-semibold text-muted" @click="filterOpen = false">Close</button>
    </div>

    <div class="mt-4 border-t border-line px-4 pt-3">
      <div class="flex items-center justify-between text-sm">
        <div class="flex gap-3">
          <button
            v-for="t in tabs"
            :key="t"
            class="flex items-center gap-1.5"
            :class="tab === t ? 'text-white' : 'text-muted'"
            @click="tab = t"
          >
            <span v-if="tab === t" class="h-1 w-1 rounded-full bg-white" />{{ t }}
          </button>
        </div>
        <div class="flex items-center gap-4 text-muted">
          <IconMenu
            trigger
            align="right"
            label="Filter by type"
            :items="[
              { label: 'All', onSelect: () => (typeFilter = 'All') },
              { label: 'Roleplay', onSelect: () => (typeFilter = 'Roleplay') },
              { label: 'Interactive', onSelect: () => (typeFilter = 'Interactive') },
            ]"
          >
            <template #trigger>
              <span class="flex items-center gap-0.5">Type <ChevronDown :size="14" /></span>
            </template>
          </IconMenu>
          <IconMenu
            trigger
            align="right"
            label="Sort plots"
            :items="[
              { label: 'Latest update', onSelect: () => (sortBy = 'Latest update') },
              { label: 'Message count', onSelect: () => (sortBy = 'Message count') },
              { label: 'Title', onSelect: () => (sortBy = 'Title') },
            ]"
          >
            <template #trigger>
              <span class="flex items-center gap-0.5">Latest update <ChevronDown :size="14" /></span>
            </template>
          </IconMenu>
        </div>
      </div>

      <p class="mt-5 text-xs text-muted">Total {{ list.length }}</p>
      <p class="mt-1 text-lg font-bold">Message Count {{ total }}</p>

      <ul class="mt-4">
        <li v-for="p in visible" :key="p.id" class="flex items-center gap-3 py-3">
          <div class="h-[52px] w-10 shrink-0 rounded bg-gradient-to-br" :class="p.avatar" />
          <NuxtLink :to="`/chat/${p.id}`" class="min-w-0 flex-1">
            <p class="truncate text-[15px] font-semibold">{{ p.title }}</p>
            <p class="mt-0.5 text-xs text-muted">Message Count {{ p.messages }}</p>
          </NuxtLink>
          <button class="icon-btn" aria-label="Edit" @click="editPlot(p)"><Pencil :size="16" /></button>
          <button class="icon-btn" aria-label="Stats" @click="openStats(p)"><BarChart3 :size="16" /></button>
          <IconMenu
            label="Plot actions"
            :items="[
              { label: 'Open chat', icon: MessageCircleHeart, onSelect: () => openChat(p) },
              { label: 'Edit plot', icon: Pencil, onSelect: () => editPlot(p) },
              { label: 'Statistics', icon: BarChart3, onSelect: () => openStats(p) },
              { label: 'Delete plot', icon: Trash2, danger: true, onSelect: () => deletePlot(p) },
            ]"
          />
        </li>
        <li v-if="!visible.length && !loading" class="py-10 text-center text-sm text-muted">No plots here yet.</li>
      </ul>

      <ul class="mt-3 space-y-1 border-t border-line pt-3 text-xs text-muted">
        <li>• Basic users can only chat with 1 private plot. <NuxtLink to="/me" class="underline">Subscribe to zeta pass</NuxtLink></li>
        <li>• Chatting with your own plots also count towards their message count.</li>
      </ul>
    </div>

    <!-- statistik plot -->
    <AppSheet v-model="statsOpen" title="Statistics">
      <div v-if="statsFor" class="space-y-3">
        <div class="flex items-center gap-3">
          <div class="h-12 w-10 shrink-0 rounded bg-gradient-to-br" :class="statsFor.avatar" />
          <div class="min-w-0">
            <p class="truncate font-bold">{{ statsFor.title }}</p>
            <p class="text-xs text-muted">{{ statsFor.type }} · {{ statsFor.visibility }}</p>
          </div>
        </div>
        <div class="grid grid-cols-3 gap-2 text-center">
          <div class="rounded-xl bg-panel py-3">
            <p class="text-lg font-bold">{{ statsFor.messages }}</p>
            <p class="text-[11px] text-muted">Messages</p>
          </div>
          <div class="rounded-xl bg-panel py-3">
            <p class="text-lg font-bold">{{ Math.max(1, Math.ceil(statsFor.messages / 12)) }}</p>
            <p class="text-[11px] text-muted">Participants</p>
          </div>
          <div class="rounded-xl bg-panel py-3">
            <p class="text-lg font-bold">{{ statsFor.messages ? 'Active' : 'Idle' }}</p>
            <p class="text-[11px] text-muted">Status</p>
          </div>
        </div>
        <button class="w-full rounded-lg bg-brand py-2.5 text-sm font-bold" @click="openChat(statsFor); statsOpen = false">Open chat</button>
      </div>
    </AppSheet>

    <Fab />
  </div>
</template>
