<script setup lang="ts">
import { X } from 'lucide-vue-next'

const open = defineModel<boolean>({ default: false })
defineProps<{ title?: string }>()
</script>

<template>
  <Transition
    enter-active-class="transition duration-200"
    enter-from-class="opacity-0"
    leave-active-class="transition duration-150"
    leave-to-class="opacity-0"
  >
    <div
      v-if="open"
      class="fixed inset-0 z-40 flex items-end justify-center bg-black/60 backdrop-blur-sm"
      @click.self="open = false"
    >
      <div class="w-full max-w-[480px] rounded-t-3xl bg-card p-4 pb-6" role="dialog" aria-modal="true">
        <div class="mx-auto mb-4 h-1 w-10 rounded bg-[#555]" />
        <div class="mb-3 flex items-center justify-between px-1">
          <h2 v-if="title" class="text-lg font-bold">{{ title }}</h2>
          <span v-else />
          <button class="icon-btn" aria-label="Close" @click="open = false"><X :size="20" /></button>
        </div>
        <slot />
      </div>
    </div>
  </Transition>
</template>