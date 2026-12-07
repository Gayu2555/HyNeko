<script setup lang="ts">
import { MessageCircle } from 'lucide-vue-next'
import type { Story } from '~/composables/useMockData'
defineProps<{ story: Story }>()
</script>

<template>
  <NuxtLink :to="`/story/${story.id}`" class="relative block aspect-[0.8] overflow-hidden rounded-2xl bg-card">
    <div class="absolute inset-0 bg-gradient-to-br" :class="story.cover" />
    <div class="absolute inset-0 bg-gradient-to-t from-card via-card/80 to-transparent to-60%" />

    <span class="absolute left-2 top-2 flex items-center gap-1 rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] font-medium backdrop-blur">
      <MessageCircle :size="11" fill="currentColor" /> {{ story.count }}
    </span>

    <div class="absolute inset-x-0 bottom-0 p-3.5">
      <h3 class="truncate text-[15px] font-bold leading-tight">{{ story.title }}</h3>
      <p class="mt-1.5 line-clamp-2 text-xs leading-snug text-white/90">{{ story.desc }}</p>
    </div>
  </NuxtLink>
</template>
