<script setup lang="ts">
import { Hexagon, User, MessageCircle, SlidersHorizontal } from 'lucide-vue-next'
import type { PlotDraft } from '~/composables/useDraft'
import { parseEpisode, parseTags } from '~/composables/usePlotStory'

const props = defineProps<{ draft: PlotDraft; profile?: { nickname: string; id: string }; coverImageUrl?: string }>()

const modes = ['Plot Profile', 'Chatroom', 'Cover']
const mode = ref('Plot Profile')

const tags = computed(() => parseTags(props.draft.tags))
const episode = computed(() => parseEpisode(props.draft.episode))
const fullName = computed(() => props.profile?.nickname || 'Your name')
const handle = computed(() => (props.profile?.id ? `@${props.profile.id}` : '@yourhandle'))
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <div class="flex items-center gap-5 border-b border-line px-4 py-2.5">
      <button class="border-b-2 pb-1 text-sm font-semibold" :class="mode === 'Plot Profile' ? 'border-white text-white' : 'border-transparent text-muted'" @click="mode = 'Plot Profile'">Preview</button>
      <button class="border-b-2 pb-1 text-sm" :class="mode === 'Chatroom' ? 'border-white font-semibold text-white' : 'border-transparent text-muted'" @click="mode = 'Chatroom'">Test Play</button>
    </div>

    <div class="flex items-center gap-1 px-4 py-2.5">
      <button v-for="m in modes" :key="m" class="rounded-full px-3 py-1 text-xs font-semibold" :class="mode === m ? 'bg-[#2f2f2f] text-white' : 'text-muted'" @click="mode = m">{{ m }}</button>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto pb-6">
      <!-- Plot Profile -->
      <div v-if="mode === 'Plot Profile'" class="px-4">
        <div class="rounded-3xl bg-card p-4">
          <div class="relative grid aspect-[0.95] place-items-center overflow-hidden rounded-2xl bg-gradient-to-br text-[#666]" :class="draft.cover">
            <img v-if="coverImageUrl" :src="coverImageUrl" alt="" class="absolute inset-0 h-full w-full object-cover" />
            <Hexagon v-if="!coverImageUrl && !draft.cover" :size="64" />
          </div>
          <h2 class="mt-4 text-2xl font-bold" :class="draft.title ? '' : 'text-[#777]'">{{ draft.title || 'Title' }}</h2>
          <p v-if="draft.headline" class="mt-1 text-sm font-semibold text-[#ddd]">{{ draft.headline }}</p>
          <p v-if="draft.description" class="mt-1 text-sm font-semibold text-[#ddd]">{{ draft.description }}</p>
          <p v-if="tags.length" class="mt-2 text-sm text-muted">#{{ tags.join(' #') }}</p>
          <span class="mt-3 inline-flex items-center gap-1 rounded bg-panel px-2 py-1 text-xs font-semibold"><MessageCircle :size="11" fill="currentColor" /> 0</span>
        </div>

        <div class="mt-5 flex items-center gap-3 border-t border-line pt-5">
          <div class="grid h-10 w-10 place-items-center rounded-full bg-[#444]"><User :size="20" /></div>
          <div><p class="text-sm font-bold">{{ fullName }}</p><p class="text-xs text-muted">{{ handle }}</p></div>
        </div>

        <template v-if="draft.about">
          <h3 class="mt-6 text-xl font-bold">About</h3>
          <p class="mt-2 whitespace-pre-line text-sm text-[#ddd]">{{ draft.about }}</p>
        </template>

        <h3 class="mt-6 text-xl font-bold">Characters</h3>
        <div v-for="(c, i) in draft.characters" :key="i" class="mt-3 flex items-center gap-4 rounded-2xl bg-card p-4">
          <div class="grid h-11 w-11 place-items-center rounded bg-[#555]"><User :size="24" /></div>
          <p class="flex-1 text-center text-lg font-bold" :class="c.name ? '' : 'text-[#888]'">{{ c.name || 'Add the character’s name first' }}</p>
        </div>
      </div>

      <!-- Chatroom -->
      <div v-else-if="mode === 'Chatroom'" class="space-y-4 px-4 text-[15px]">
        <p class="text-center text-xs text-muted">Test Play memakai episode di bawah ini sebagai pembuka chat.</p>
        <template v-if="episode.length">
          <div v-for="(m, i) in episode" :key="i" class="flex" :class="m.role === 'user' ? 'justify-end' : 'justify-start'">
            <p
              class="max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5"
              :class="m.role === 'narration' ? 'w-full italic text-[#8f8f8f]' : m.role === 'user' ? 'bg-brand text-white' : 'bg-card'"
            >
              <span v-if="m.role === 'character'" class="mb-1 block text-xs font-semibold text-muted">{{ m.name }}</span>{{ m.text }}
            </p>
          </div>
        </template>
        <template v-else>
          <p v-if="draft.narrator" class="italic leading-relaxed text-[#8f8f8f]">{{ draft.narrator }}</p>
          <p v-else class="italic text-muted">The narrator’s text will appear here.</p>
          <div class="flex gap-2.5">
            <div class="h-9 w-9 shrink-0 rounded-full bg-[#444]" />
            <div>
              <p class="mb-1 text-xs text-muted">{{ draft.characters[0]?.name || 'Character' }}</p>
              <div class="rounded-2xl rounded-tl-md bg-card px-4 py-3">{{ draft.openingLine || 'The opening line goes here.' }}</div>
            </div>
          </div>
        </template>
        <div class="flex items-center gap-2 rounded-xl bg-panel px-3 py-2 text-xs text-muted"><SlidersHorizontal :size="14" /> Style: {{ draft.style }}</div>
        <p v-if="draft.episodeMedia?.length" class="text-xs text-muted">{{ draft.episodeMedia.length }} gambar pelengkap episode</p>
      </div>

      <!-- Cover -->
      <div v-else class="px-4">
        <div class="relative mx-auto aspect-[0.8] max-w-[260px] overflow-hidden rounded-2xl bg-card">
          <div class="absolute inset-0 bg-gradient-to-br" :class="draft.cover || 'from-zinc-600 to-zinc-800'" />
          <div class="absolute inset-0 bg-gradient-to-t from-card via-card/70 to-transparent" />
          <div class="absolute inset-x-0 bottom-0 p-3.5">
            <h3 class="truncate text-[15px] font-bold">{{ draft.title || 'Title' }}</h3>
            <p class="mt-1.5 line-clamp-2 text-xs">{{ draft.description || 'Description' }}</p>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
