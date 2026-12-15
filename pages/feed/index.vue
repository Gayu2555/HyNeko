<script setup lang="ts">
import { MessageCircleHeart } from 'lucide-vue-next'
import { useApi } from '~/composables/useApi'
import { formatRelative } from '~/composables/useDiscovery'
import { parseInlineMarkdown } from '~/utils/chatRender'

const router = useRouter()
const { listData } = useApi()
const { profile, loadProfile } = useProfileBackend()
const dbPosts = ref<{ text: string; when: string; author?: string; handle?: string; updatedAt: number }[]>([])
const feedLoading = ref(true)

function postLines(value: string) {
  return String(value || '').split('\n').map((line) => parseInlineMarkdown(line))
}

onMounted(async () => {
  await loadProfile().catch(() => {})
  try {
    const rows = await listData('post').catch(() => [])
    dbPosts.value = rows
      .filter((row) => row?.data && Object.keys(row.data).length)
      .map((row) => ({
        text: String(row.data.text || ''),
        when: row.updatedAt ? formatRelative(row.updatedAt) : 'just now',
        author: row.data.author,
        handle: row.data.handle,
        updatedAt: Number(row.updatedAt) || 0,
      }))
      .filter((p) => p.text.trim())
      .sort((a, b) => b.updatedAt - a.updatedAt)
  } finally {
    feedLoading.value = false
  }
})
</script>

<template>
  <div class="relative min-h-full">
    <header class="flex items-center justify-between px-4 pt-3">
      <PlotsTabs />
      <button class="icon-btn" aria-label="Chats" @click="router.push('/chats')"><MessageCircleHeart :size="20" /></button>
    </header>

    <div class="mt-3 grid gap-5 border-t border-line p-4 pb-24 lg:mx-auto lg:w-full lg:max-w-3xl lg:grid-cols-2">
      <p v-if="feedLoading" class="py-16 text-center text-sm text-muted">Memuat feed…</p>
      <template v-else-if="dbPosts.length">
        <article v-for="(p, i) in dbPosts" :key="'db' + i + '-' + p.updatedAt" class="rounded-xl bg-card p-4">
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
      <div v-else class="py-16 text-center">
        <p class="text-sm font-bold">Belum ada postingan</p>
        <p class="mt-1 text-xs text-muted">Postingan milikmu akan muncul di sini.</p>
        <NuxtLink to="/feed/new" class="mt-4 inline-block rounded-full bg-brand px-4 py-2 text-sm font-bold">Buat postingan</NuxtLink>
      </div>
    </div>
    <Fab />
  </div>
</template>
