<script setup lang="ts">
definePageMeta({ middleware: ['auth'], auth: true })
import { X, Image, Link, ListChecks, Bold, Strikethrough, Italic, ExternalLink, List, TextQuote, ChevronDown } from 'lucide-vue-next'

const router = useRouter()
const { saveDoc, getObjectDataUrl } = useApi()
const { profile, loadProfile } = useProfileBackend()
const { show } = useToast()

const text = ref('')
const preview = ref(false)
const allowComments = ref(true)
const settingsOpen = ref(false)
const avatarUrl = ref('')
const textarea = ref<HTMLTextAreaElement>()

const canPost = computed(() => text.value.trim().length > 0)
const linkCount = computed(() => (text.value.match(/https?:\/\/\S+/g) || []).length)
const initial = computed(() => (profile.value.nickname || 'U').trim().charAt(0).toUpperCase() || 'U')

onMounted(async () => {
  await loadProfile().catch(() => null)
  if (profile.value.avatar) {
    avatarUrl.value = await getObjectDataUrl(String(profile.value.avatar)).catch(() => '')
  }
})

function wrapSelection(before: string, after = before) {
  const el = textarea.value
  if (!el) return
  const start = el.selectionStart
  const end = el.selectionEnd
  const selected = text.value.slice(start, end)
  text.value = `${text.value.slice(0, start)}${before}${selected}${after}${text.value.slice(end)}`
  nextTick(() => {
    el.focus()
    el.setSelectionRange(start + before.length, start + before.length + selected.length)
  })
}

function prefixLine(prefix: string) {
  const el = textarea.value
  if (!el) return
  const start = el.selectionStart
  const lineStart = text.value.lastIndexOf('\n', start - 1) + 1
  text.value = `${text.value.slice(0, lineStart)}${prefix}${text.value.slice(lineStart)}`
  nextTick(() => {
    el.focus()
    const next = start + prefix.length
    el.setSelectionRange(next, next)
  })
}

function togglePreview() {
  if (!canPost.value) return
  preview.value = !preview.value
}

async function post() {
  if (!canPost.value) return
  const body = text.value.trim()
  try {
    await saveDoc('post', `post-${Date.now()}`, {
      text: body,
      when: 'just now',
      createdAt: Date.now(),
      author: profile.value.nickname || 'Me',
      handle: `@${profile.value.id}`,
      allowComments: allowComments.value,
    })
    show('Posted to your feed', 'success')
    router.replace('/feed')
  } catch (e) {
    show(e instanceof Error ? e.message : 'Gagal memposting', 'error')
  }
}
</script>

<template>
  <div class="flex min-h-full flex-col lg:mx-auto lg:w-full lg:max-w-3xl">
    <header class="flex items-center gap-2 px-3 py-2.5">
      <button class="icon-btn text-white" aria-label="Close" @click="router.push('/feed')"><X :size="24" /></button>
      <h1 class="flex-1 text-lg font-bold">Feed</h1>
      <button
        class="rounded-lg px-3 py-1.5 text-sm font-semibold"
        :class="preview ? 'bg-panel text-white' : 'bg-card text-white/80'"
        :disabled="!canPost"
        @click="togglePreview"
      >Preview</button>
      <button
        class="rounded-lg px-3 py-1.5 text-sm font-semibold"
        :class="canPost ? 'bg-brand text-white' : 'bg-card text-muted'"
        :disabled="!canPost"
        @click="post"
      >Post</button>
    </header>

    <div class="flex items-center gap-2 px-4 py-2">
      <img v-if="avatarUrl" :src="avatarUrl" alt="" class="h-10 w-10 shrink-0 rounded-full object-cover" />
      <div v-else class="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-indigo-400 to-violet-600 text-sm font-bold">{{ initial }}</div>
      <div class="min-w-0 flex-1">
        <p class="truncate text-sm font-bold">@{{ profile.id || profile.nickname || 'me' }}</p>
        <button class="flex items-center gap-1 text-xs text-muted" @click="settingsOpen = true">
          Allow Comments <ChevronDown :size="12" />
        </button>
      </div>
    </div>

    <div class="min-h-0 flex-1 px-4 py-2">
      <p v-if="preview" class="whitespace-pre-line text-[15px] leading-relaxed">{{ text }}</p>
      <textarea
        v-else
        ref="textarea"
        v-model="text"
        maxlength="500"
        placeholder="No secrets.. Spill your thoughts!"
        class="h-full min-h-[220px] w-full resize-none border-0 bg-transparent text-[15px] leading-relaxed outline-none placeholder:text-muted"
      />
    </div>

    <div class="mt-auto border-t border-line bg-card px-2 py-1.5">
      <div class="flex items-center gap-0.5 overflow-x-auto text-muted">
        <button class="flex shrink-0 items-center gap-1 rounded px-2 py-1.5 text-xs" title="Media (belum didukung)" @click="show('Media belum didukung', 'info')">
          <Image :size="18" /><span>0/5</span>
        </button>
        <button class="flex shrink-0 items-center gap-1 rounded px-2 py-1.5 text-xs" title="Links" @click="wrapSelection('[', '](https://)')">
          <Link :size="18" /><span>{{ linkCount }}/5</span>
        </button>
        <button class="flex shrink-0 items-center gap-1 rounded px-2 py-1.5 text-xs" title="Poll (belum didukung)" @click="show('Poll belum didukung', 'info')">
          <ListChecks :size="18" /><span>0/1</span>
        </button>
        <span class="mx-1 h-5 w-px shrink-0 bg-line" />
        <button class="shrink-0 rounded p-2" title="Bold" @click="wrapSelection('**')"><Bold :size="18" /></button>
        <button class="shrink-0 rounded p-2" title="Strikethrough" @click="wrapSelection('~~')"><Strikethrough :size="18" /></button>
        <button class="shrink-0 rounded p-2" title="Italic" @click="wrapSelection('*')"><Italic :size="18" /></button>
        <button class="shrink-0 rounded p-2" title="Insert link" @click="wrapSelection('[', '](https://)')"><ExternalLink :size="18" /></button>
        <span class="mx-1 h-5 w-px shrink-0 bg-line" />
        <button class="shrink-0 rounded p-2" title="Bullet list" @click="prefixLine('- ')"><List :size="18" /></button>
        <button class="shrink-0 rounded p-2" title="Quote" @click="prefixLine('> ')"><TextQuote :size="18" /></button>
      </div>
    </div>

    <AppSheet v-model="settingsOpen" title="Settings">
      <div class="flex items-center justify-between gap-4 rounded-xl bg-panel p-3">
        <div>
          <p class="text-sm font-bold">Allow Comments</p>
          <p class="mt-0.5 text-xs text-muted">Other users can leave comments</p>
        </div>
        <button
          role="switch"
          :aria-checked="allowComments"
          class="relative h-6 w-11 shrink-0 rounded-full transition"
          :class="allowComments ? 'bg-brand' : 'bg-[#555]'"
          @click="allowComments = !allowComments"
        >
          <span class="absolute top-0.5 h-5 w-5 rounded-full bg-white transition" :class="allowComments ? 'left-[22px]' : 'left-0.5'" />
        </button>
      </div>
      <button class="mt-4 w-full rounded-xl bg-brand py-3 text-sm font-bold" @click="settingsOpen = false">Okay</button>
    </AppSheet>
  </div>
</template>
