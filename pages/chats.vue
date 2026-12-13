<script setup lang="ts">
definePageMeta({ middleware: ['auth'], auth: true })
import { useApi } from '~/composables/useApi'

const { listChatsMeta, cleanupChatsWithoutPlot, chatRevision } = useApi()
const { show } = useToast()
const chats = ref<{ id: string; title: string }[]>([])
const loading = ref(true)
const refreshing = ref(false)
const cleaning = ref(false)
let pollTimer: ReturnType<typeof setInterval> | null = null

async function loadChats() {
  if (refreshing.value) return
  refreshing.value = true
  try {
    const next = await listChatsMeta()
    // Pertahankan urutan server, tapi hindari flicker saat data sama.
    const signature = (list: typeof chats.value) => list.map((c) => `${c.id}:${c.title}`).join('|')
    if (signature(next) !== signature(chats.value)) chats.value = next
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
  <div>
    <header class="flex items-center justify-between px-4 pt-3">
      <h1 class="tab-title active">Chat</h1>
      <button class="text-[11px] text-muted underline disabled:opacity-50" :disabled="cleaning" @click="cleanStaleChats">
        {{ cleaning ? 'Membersihkan…' : 'Bersihkan data sisa' }}
      </button>
    </header>
    <p v-if="loading" class="px-4 py-3 text-sm text-muted">Memuat…</p>
    <p v-else-if="!chats.length" class="px-4 py-3 text-sm text-muted">Belum ada chat. Mulai dari sebuah plot.</p>
    <ul v-else class="mt-2">
      <li v-for="c in chats" :key="c.id">
        <NuxtLink :to="`/chat/${c.id}`" class="flex items-center gap-3 px-4 py-3">
          <div class="h-12 w-12 shrink-0 rounded-full bg-gradient-to-br from-indigo-400 to-violet-600" />
          <div class="min-w-0 flex-1">
            <p class="truncate font-bold">{{ c.title }}</p>
            <p class="truncate text-sm text-muted">{{ c.id }}</p>
          </div>
        </NuxtLink>
      </li>
    </ul>
  </div>
</template>
