<script setup lang="ts">
import { ChevronLeft, ChevronRight, Home, Heart, Bookmark, MessageCircle, BookUser, BookOpen, ThumbsUp, CircleHelp, AlignLeft, ChevronDown, Link2, Flag, Share2, PartyPopper } from 'lucide-vue-next'
import { getStoryDetail, type StoryDetail, type Sourcebook } from '~/composables/useStoryDetail'
import { useApi } from '~/composables/useApi'
import { useLibrary } from '~/composables/useLibrary'
import { plotToDetail, sourcebooksForDoc } from '~/composables/usePlotStory'
import { parseInlineMarkdown } from '~/utils/chatRender'

const route = useRoute()
const router = useRouter()
const { goBack } = useBack('/')
const id = String(route.params.id)
const { loadDoc, listDocs, getObjectDataUrl, toggleLike } = useApi()
const { show } = useToast()
const { stories: libraryStories, load: loadLibrary } = useLibrary()
const story = ref<StoryDetail>(getStoryDetail(id))
const avatarUrls = ref<Record<string, string>>({})
const coverImageUrl = ref('')

// Cover image adalah key MinIO; resolve ke data URL agar bisa ditampilkan.
watch(() => story.value.coverImage, async (key) => {
  const value = String(key || '')
  if (!value) { coverImageUrl.value = ''; return }
  coverImageUrl.value = await getObjectDataUrl(value).catch(() => '')
}, { immediate: true })

async function hydrateCharacterAvatars() {
  for (const character of story.value.characters) {
    const key = String(character.avatar || '')
    if (!key || key.startsWith('from-') || avatarUrls.value[key]) continue
    const url = await getObjectDataUrl(key).catch(() => '')
    if (url) avatarUrls.value[key] = url
  }
}

watch(() => story.value.characters.map((character) => character.avatar).join('|'), hydrateCharacterAvatars)

function toTags(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).filter(Boolean)
  return String(value || '').split(',').map((t) => t.trim()).filter(Boolean)
}

onMounted(async () => {
  loadLibrary()
  const plotDoc = await loadDoc('plot', id).catch(() => null)
  const storyDoc = plotDoc ? null : await loadDoc('story', id).catch(() => null)
  const db = plotDoc || storyDoc
  if (!db || !db.title) return

  const base = getStoryDetail(id)
  const books = await sourcebooksForDoc(db, { loadDoc, listDocs })
  // Like disimpan di dokumen terpisah agar tidak menimpa suntingan plot.
  const like = await loadDoc('like', id).catch(() => null)
  const likedNow = like?.liked === true
  if (plotDoc) {
    sourceType.value = 'plot'
    const detail = { ...base, ...plotToDetail(plotDoc, books), id }
    detail.likes = (Number(plotDoc.likes) || 0) + (likedNow ? 1 : 0)
    story.value = detail
    liked.value = likedNow
    return
  }

  sourceType.value = 'story'
  story.value = {
    ...base,
    id,
    title: db.title,
    summary: db.desc || db.description || base.summary,
    disclaimer: String(db.disclaimer || 'Cerita fiksi. Semua nama, karakter, dan peristiwa adalah rekaan. Konten dapat mengandung tema dewasa.'),
    cover: db.cover || base.cover,
    coverImage: String(db.coverImage || ''),
    headline: String(db.headline || ''),
    chatCount: String(db.count || base.chatCount),
    likes: (Number(db.likes) || 0) + (likedNow ? 1 : 0),
    likedByUser: likedNow,
    tags: toTags(db.tags).length ? toTags(db.tags) : base.tags,
    about: Array.isArray(db.about) ? db.about : base.about,
    characters: Array.isArray(db.characters) ? db.characters : base.characters,
    sourcebooks: books,
    episode: Array.isArray(db.episode) ? db.episode : base.episode,
    released: db.released || base.released,
    updated: db.updated || base.updated,
  }
  liked.value = likedNow
})

const related = computed(() =>
  libraryStories.value
    .filter((s) => s.id !== id)
    .slice(0, 8)
    .map((s) => ({ id: s.id, title: s.title, desc: s.desc, tags: '', author: '', count: s.count, cover: s.cover })),
)

const customIntroLines = computed(() =>
  String(story.value.customIntro || '').split('\n').map((line) => parseInlineMarkdown(line)))

// Like tersimpan di dokumen plot/story, bukan hanya di memori.
const liked = ref(false)
const likeBusy = ref(false)
const sourceType = ref<'plot' | 'story'>('plot')

async function onLike() {
  if (likeBusy.value) return
  likeBusy.value = true
  try {
    const result = await toggleLike(sourceType.value, id)
    if (result) {
      liked.value = Boolean(result.liked)
      story.value.likes = Number(result.likes) || 0
    }
  } catch (e) {
    show(e instanceof Error ? e.message : 'Gagal menyimpan like', 'error')
  } finally {
    likeBusy.value = false
  }
}
const favorite = ref(false)
const following = ref(false)
const cheered = ref(false)
const episodeOpen = ref(false)
const bookOpen = ref(false)
const book = ref<Sourcebook | null>(null)

const episodeShown = computed(() => (episodeOpen.value ? story.value.episode : story.value.episode.slice(0, 2)))

async function copyLink() {
  const url = `${location.origin}/story/${story.value.id}`
  try {
    await navigator.clipboard.writeText(url)
    show('Link copied to clipboard', 'success')
  } catch {
    show(url)
  }
}

function cheer() {
  if (cheered.value) return
  cheered.value = true
  show('Your note was sent to the creator!', 'success')
}

function openBook(b: Sourcebook) {
  book.value = b
  bookOpen.value = true
}

// header transparan di atas cover, solid setelah scroll
const scrolled = ref(false)
function onScroll(e: Event) {
  scrolled.value = (e.target as HTMLElement).scrollTop > 280
}
</script>

<template>
  <div class="relative flex h-full flex-col bg-ink">
    <!-- header -->
    <header
      class="absolute inset-x-0 top-0 z-20 flex items-center justify-between px-2 py-2.5 transition-colors"
      :class="scrolled ? 'bg-ink' : 'bg-transparent'"
    >
      <button class="icon-btn relative z-10 text-white" aria-label="Back" @click="goBack"><ChevronLeft :size="24" /></button>
      <h1 class="truncate text-base font-bold transition-opacity" :class="scrolled ? 'opacity-100' : 'opacity-0'">
        {{ story.title }}
      </h1>
      <div class="flex">
        <NuxtLink to="/" class="icon-btn text-white" aria-label="Home"><Home :size="22" /></NuxtLink>
        <IconMenu
          label="Story actions"
          button-class="text-white"
          :items="[
            { label: 'Copy link', icon: Link2, onSelect: copyLink },
            { label: 'Share', icon: Share2, onSelect: copyLink },
            { label: 'Open chat', icon: MessageCircle, onSelect: () => router.push(`/chat/${story.id}`) },
            { label: 'Report story', icon: Flag, danger: true, onSelect: () => show('Report sent. Thank you!', 'success') },
          ]"
        />
      </div>
    </header>

    <div class="min-h-0 flex-1 overflow-y-auto" @scroll="onScroll">
      <!-- cover -->
      <div class="relative aspect-[0.75] w-full overflow-hidden bg-gradient-to-br" :class="story.cover">
        <img v-if="coverImageUrl" :src="coverImageUrl" alt="" class="absolute inset-0 h-full w-full object-cover" />
        <p
          v-if="story.coverText"
          class="absolute inset-0 grid place-items-center whitespace-pre-line px-6 pb-10 text-center text-6xl font-black leading-[1.05] text-red-700 drop-shadow-[0_4px_0_rgba(0,0,0,.35)]"
        >{{ story.coverText }}</p>
        <div class="absolute inset-0 bg-gradient-to-t from-ink via-transparent to-transparent to-40%" />
        <button
          class="absolute bottom-4 right-4 flex items-center gap-2 rounded-full bg-black/70 px-4 py-2.5 text-sm font-semibold backdrop-blur disabled:opacity-60"
          :disabled="likeBusy"
          :aria-pressed="liked"
          aria-label="Suka"
          @click="onLike"
        >
          <Heart :size="20" :fill="liked ? 'currentColor' : 'none'" :class="liked ? 'text-rose-500' : ''" />
          {{ story.likes }}
        </button>
      </div>

      <!-- info utama -->
      <section class="px-5 pt-5">
        <h2 class="text-2xl font-bold">{{ story.title }}</h2>
        <p v-if="story.headline" class="mt-2 text-[17px] font-semibold leading-snug">{{ story.headline }}</p>
        <!-- Introduction kustom menggantikan deskripsi dasar saat diaktifkan. -->
        <p v-if="!story.aboutFlags?.customIntro" class="mt-3 whitespace-pre-line text-[17px] font-semibold leading-snug">{{ story.summary }}</p>
        <p class="mt-3 text-sm leading-relaxed text-muted">
          <span v-for="t in story.tags" :key="t" class="mr-1.5">#{{ t }}</span>
        </p>

        <div class="mt-3 flex flex-wrap gap-1.5 text-xs font-semibold text-[#bbb]">
          <span class="flex items-center gap-1 rounded bg-card px-2 py-1"><MessageCircle :size="12" fill="currentColor" /> {{ story.chatCount }}</span>
          <span class="flex items-center gap-1 rounded bg-card px-2 py-1"><BookUser :size="12" /> Recommended Profile</span>
          <span class="flex items-center gap-1 rounded bg-card px-2 py-1"><BookOpen :size="12" /> Sourcebook</span>
        </div>

        <div class="mt-5 flex items-center gap-3 border-t border-line pt-5">
          <div class="h-10 w-10 shrink-0 rounded-full bg-gradient-to-br from-pink-200 to-slate-300" />
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-bold">{{ story.creator.name }}</p>
            <p class="truncate text-xs text-muted">{{ story.creator.handle }}</p>
          </div>
          <button
            class="rounded-full px-4 py-1.5 text-sm font-bold"
            :class="following ? 'bg-card text-muted' : 'bg-brand'"
            @click="following = !following"
          >{{ following ? 'Following' : 'Follow' }}</button>
        </div>
        <p v-if="story.disclaimer" class="mt-4 rounded-xl border border-line/60 bg-card/70 px-3 py-2 text-[11px] leading-relaxed text-muted">
          {{ story.disclaimer }}
        </p>
      </section>

      <!-- banner -->
      <button
        class="mx-4 mt-5 flex w-[calc(100%-2rem)] items-center gap-2 rounded-xl border border-brand/60 bg-card px-4 py-3 text-left text-sm"
        :class="cheered ? 'opacity-60' : ''"
        @click="cheer"
      >
        <PartyPopper v-if="cheered" :size="16" class="text-brand-soft" />
        <ThumbsUp v-else :size="16" />
        <span class="flex-1 font-semibold">{{ cheered ? 'Note sent — thank you!' : 'Cheer on a Creator by' }} <span v-if="!cheered" class="text-brand-soft">sending a note</span>!</span>
        <ChevronRight :size="16" class="text-muted" />
      </button>

      <!-- about -->
      <section class="mt-6 px-4">
        <h3 class="text-xl font-bold">About</h3>
        <div v-for="s in story.about" :key="s.heading" class="mt-4">
          <h4 class="text-base font-bold">{{ s.heading }}</h4>
          <p v-if="s.text" class="mt-3 text-[15px] leading-relaxed text-[#ddd]">{{ s.text }}</p>
          <ul v-if="s.items" class="mt-3 list-disc space-y-2 pl-6 text-[15px] leading-relaxed text-[#ddd]">
            <li v-for="i in s.items" :key="i">{{ i }}</li>
          </ul>
        </div>

        <!-- Introduction kustom dari tab About (markdown ringan, tanpa v-html) -->
        <div v-if="story.aboutFlags?.customIntro && story.customIntro" class="mt-4">
          <p v-for="(tokens, li) in customIntroLines" :key="li" class="whitespace-pre-wrap text-[15px] leading-relaxed text-[#ddd]">
            <span
              v-for="(token, ti) in tokens"
              :key="ti"
              :class="{ 'font-bold': token.bold, 'italic': token.italic, 'line-through': token.strike, 'font-mono text-[0.9em]': token.code }"
            >{{ token.text }}</span>
          </p>
        </div>

        <div v-if="story.aboutFlags?.showExamples && story.examples" class="mt-6 rounded-2xl bg-card p-4">
          <h4 class="text-base font-bold">Examples</h4>
          <p class="mt-2 whitespace-pre-line text-[15px] leading-relaxed text-[#ddd]">{{ story.examples }}</p>
        </div>

        <div v-if="story.aboutFlags?.creatorComments && story.creatorComments" class="mt-4 rounded-2xl bg-panel p-4">
          <h4 class="text-base font-bold">Creator's note</h4>
          <p class="mt-2 whitespace-pre-line text-[15px] leading-relaxed text-[#ddd]">{{ story.creatorComments }}</p>
        </div>
      </section>

      <!-- characters -->
      <section v-if="story.characters.length" class="mt-6 border-t border-line px-4 pt-6">
        <h3 class="text-xl font-bold">Characters</h3>
        <div v-for="c in story.characters" :key="c.name" class="mt-4 rounded-2xl bg-card p-4">
          <img v-if="avatarUrls[c.avatar]" :src="avatarUrls[c.avatar]" alt="" class="aspect-square w-36 rounded-lg object-cover" />
          <div v-else class="aspect-square w-36 rounded-lg bg-gradient-to-br" :class="c.avatar?.startsWith('from-') ? c.avatar : 'from-slate-600 to-slate-800'" />
          <h4 class="mt-3 text-lg font-bold">{{ c.name }}</h4>
          <p v-for="line in c.info" :key="line" class="mt-3 text-sm text-[#ddd]">{{ line }}</p>
        </div>
      </section>

      <!-- sourcebook -->
      <section v-if="story.sourcebooks.length" class="mt-8 px-4">
        <h3 class="flex items-center gap-2 text-xl font-bold">
          Sourcebook
          <button aria-label="What is a sourcebook?" title="A sourcebook injects reference text into the AI context whenever a keyword appears." @click="show('A sourcebook adds reference text to the AI context when its keywords appear.')">
            <CircleHelp :size="16" class="text-muted" />
          </button>
        </h3>
        <div class="mt-4 space-y-3">
          <button v-for="b in story.sourcebooks" :key="b.title" class="flex w-full items-center gap-2 rounded-xl bg-card px-4 py-3.5 text-left" @click="openBook(b)">
            <div class="min-w-0 flex-1">
              <p class="truncate text-[15px] font-bold">{{ b.title }}</p>
              <p class="mt-1 truncate text-xs text-muted">{{ b.desc }}</p>
              <p class="mt-1 truncate text-xs text-muted">Message Count {{ b.messages }} · {{ b.plots }} · {{ b.author }}</p>
            </div>
            <ChevronRight :size="16" class="shrink-0 text-muted" />
          </button>
        </div>
      </section>

      <!-- episode -->
      <section class="mt-8 px-4">
        <h3 class="text-xl font-bold">Episode</h3>
        <div class="relative mt-4 space-y-3 overflow-hidden">
          <template v-for="(m, i) in episodeShown" :key="i">
            <div v-if="m.role === 'narration'" class="flex gap-3 px-1 text-[15px] italic leading-relaxed text-[#8f8f8f]">
              <AlignLeft :size="16" class="mt-1 shrink-0" /><p>{{ m.text }}</p>
            </div>
            <div v-else class="flex items-start gap-2.5">
              <div class="h-9 w-9 shrink-0 rounded-full bg-gradient-to-br from-teal-600 to-slate-800" />
              <div>
                <p class="mb-1 text-xs text-muted">{{ m.name }}</p>
                <div class="inline-block rounded-2xl bg-card px-4 py-2.5 text-[15px]">{{ m.text }}</div>
              </div>
            </div>
          </template>
        </div>
        <button
          v-if="story.episode.length > 2"
          class="mx-auto mt-3 flex items-center gap-1 text-muted"
          :aria-expanded="episodeOpen"
          @click="episodeOpen = !episodeOpen"
        >
          <span class="text-xs">{{ episodeOpen ? 'Collapse' : 'Read more' }}</span>
          <ChevronDown :size="18" :class="episodeOpen ? 'rotate-180' : ''" />
        </button>
        <p class="mt-4 text-xs text-muted">Release Date {{ story.released }} / Last Updated {{ story.updated }}</p>
      </section>

      <!-- related -->
      <section class="mt-6 border-t border-line pt-6">
        <h3 class="px-4 text-lg font-bold">If you enjoyed {{ story.title }}...</h3>
        <div class="mt-4 flex gap-3 overflow-x-auto px-4 pb-6">
          <NuxtLink
            v-for="r in related"
            :key="r.id"
            :to="`/story/${r.id}`"
            class="relative block aspect-[0.62] w-[200px] shrink-0 overflow-hidden rounded-2xl bg-card"
          >
            <div class="absolute inset-0 bg-gradient-to-br" :class="r.cover" />
            <div class="absolute inset-0 bg-gradient-to-t from-card via-card/80 to-transparent to-65%" />
            <span class="absolute left-2 top-2 flex items-center gap-1 rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] font-medium">
              <MessageCircle :size="11" fill="currentColor" /> {{ r.count }}
            </span>
            <div class="absolute inset-x-0 bottom-0 p-3.5">
              <h4 class="truncate text-[15px] font-bold">{{ r.title }}</h4>
              <p class="mt-1.5 line-clamp-2 text-xs leading-snug">{{ r.desc }}</p>
              <p class="mt-1.5 truncate text-[11px] text-muted">{{ r.tags }}</p>
              <p class="mt-0.5 truncate text-[11px] text-muted">{{ r.author }}</p>
            </div>
          </NuxtLink>
        </div>
      </section>
    </div>

    <!-- bottom bar -->
    <footer class="flex items-center gap-4 border-t border-line bg-ink px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <button class="flex flex-col items-center gap-0.5 text-[10px] text-[#ccc]" @click="favorite = !favorite">
        <Bookmark :size="22" :fill="favorite ? 'currentColor' : 'none'" /> Favorite
      </button>
      <NuxtLink :to="`/chat/${story.id}`" class="grid h-12 flex-1 place-items-center rounded-xl bg-brand text-base font-bold active:scale-[.99]">
        Enter
      </NuxtLink>
    </footer>

    <!-- detail sourcebook -->
    <AppSheet v-model="bookOpen" :title="book?.title || 'Sourcebook'">
      <div v-if="book" class="space-y-3">
        <p class="text-sm text-muted">{{ book.desc }}</p>
        <div v-for="e in (book.entries || [])" :key="e.keyword" class="rounded-xl bg-panel p-3">
          <p class="text-sm font-bold">{{ e.keyword }}</p>
          <p class="mt-1 whitespace-pre-line text-xs text-[#ddd]">{{ e.content }}</p>
        </div>
        <p v-if="!(book.entries || []).length" class="py-4 text-center text-xs text-muted">No keywords yet.</p>
      </div>
    </AppSheet>
  </div>
</template>
