<script setup lang="ts">
definePageMeta({ middleware: ['auth'], auth: true })
import { ChevronDown } from 'lucide-vue-next'
import { useApi } from '~/composables/useApi'
import { prettifyChatTitle } from '~/utils/chatRender'

type ChatListItem = { id: string; title: string; preview?: string; coverClass?: string; coverImage?: string; avatar?: string }

const { listChatsMeta, cleanupChatsWithoutPlot, chatRevision, getObjectDataUrl } = useApi()
const { show } = useToast()
const chats = ref<ChatListItem[]>([])
const loading = ref(true)
const refreshing = ref(false)
const cleaning = ref(false)
let pollTimer: ReturnType<typeof setInterval> | null = null

// Resolusi gambar object-storage (cover/avatar) lewat cache bersama,
// sama seperti StoryCard. Avatar chat memakai gambar plot induk.
const imageUrls = ref<Record<string, string>>({})

async function resolveImages(items: ChatListItem[]) {
  const next: Record<string, string> = {}
  await Promise.all(items.map(async (item) => {
    const key = item.avatar || item.coverImage || ''
    if (!key) return
    try {
      const url = await getObjectDataUrl(key)
      if (url) next[item.id] = url
    } catch { /* gradient fallback tetap tampil */ }
  }))
  imageUrls.value = next
}

function displayTitle(item: ChatListItem) {
  // Jaring pengaman UI: slug mentah tidak pernah tampil, apa pun versi
  // server yang sedang berjalan. Judul plot induk dari server tetap menang
  // karena sudah rapi (prettify tidak mengubah teks berspasi).
  return prettifyChatTitle(item.title || item.id)
}

function listInitial(item: ChatListItem) {
  return displayTitle(item).trim().charAt(0).toUpperCase() || '?'
}

async function loadChats() {
  if (refreshing.value) return
  refreshing.value = true
  try {
    const next = await listChatsMeta()
    // Pertahankan urutan server, tapi hindari flicker saat data sama.
    const signature = (list: ChatListItem[]) => list.map((c) => `${c.id}:${c.title}:${c.preview || ''}`).join('|')
    if (signature(next) !== signature(chats.value)) {
      chats.value = next
      await resolveImages(next)
    }
  } catch {
    if (!chats.value.length) chats.value = []
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

function onVisible() {
  if (!document.hidden) loadChats()
}

async function cleanStaleChats() {
  const ok = await confirmDialog({
    title: 'Hapus chat tanpa plot?',
    message: 'Chat yang plotnya sudah tidak ada akan dihapus permanen, termasuk metadata dan world state-nya.',
    confirmLabel: 'Hapus',
    tone: 'danger',
  })
  if (!ok) return
  cleaning.value = true
  try {
    const result = await cleanupChatsWithoutPlot()
    show(result.deleted ? `${result.deleted} chat tanpa plot dihapus.` : 'Tidak ada chat tanpa plot.', 'success')
    await loadChats()
  } catch (e) {
    show(e instanceof Error ? e.message : 'Gagal membersihkan data sisa', 'error')
  } finally {
    cleaning.value = false
  }
}

onMounted(() => {
  loadChats()
  window.addEventListener('focus', loadChats)
  document.addEventListener('visibilitychange', onVisible)
  pollTimer = setInterval(onVisible, 5000)
})

onUnmounted(() => {
  window.removeEventListener('focus', loadChats)
  document.removeEventListener('visibilitychange', onVisible)
  if (pollTimer) clearInterval(pollTimer)
  pollTimer = null
})

watch(chatRevision, loadChats)
</script>

<template>
  <div class="pb-6">
    <header class="flex items-start justify-between px-4 pt-3">
      <h1 class="text-base font-bold text-white">Library</h1>
      <button class="pt-0.5 text-right text-[11px] leading-tight text-muted underline disabled:opacity-50" :disabled="cleaning" @click="cleanStaleChats">
        {{ cleaning ? 'Membersihkan…' : 'Bersihkan data sisa' }}
      </button>
    </header>
    <p v-if="loading" class="px-4 py-3 text-sm text-muted">Memuat…</p>
    <p v-else-if="!chats.length" class="px-4 pt-2 text-right text-sm text-muted">No Saved Plots Yet</p>
    <template v-else>
      <div class="mt-6 flex items-center gap-1 px-4">
        <span class="text-sm font-semibold text-white">Newest</span>
        <ChevronDown :size="14" class="text-muted" />
      </div>
      <ul class="mt-2 grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 lg:divide-y-0">
        <li v-for="c in chats" :key="c.id" class="border-b border-white/5 lg:border-b-0">
          <NuxtLink :to="`/chat/${c.id}`" class="flex items-center gap-3 px-4 py-3 active:bg-white/5">
            <div class="relative h-12 w-11 shrink-0 overflow-hidden rounded-xl bg-card">
              <div class="absolute inset-0 bg-gradient-to-br" :class="c.coverClass || 'from-zinc-600 to-zinc-800'" />
              <img v-if="imageUrls[c.id]" :src="imageUrls[c.id]" alt="" class="absolute inset-0 h-full w-full object-cover" loading="lazy" />
              <span v-else class="absolute inset-0 grid place-items-center text-sm font-bold text-white/80">{{ listInitial(c) }}</span>
            </div>
            <div class="min-w-0 flex-1">
              <p class="truncate text-[15px] font-bold leading-tight text-white">{{ displayTitle(c) }}</p>
              <p v-if="c.preview" class="mt-0.5 truncate text-[13px] leading-snug text-muted">{{ c.preview }}</p>
            </div>
          </NuxtLink>
        </li>
      </ul>
    </template>
  </div>
</template>
