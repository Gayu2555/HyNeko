<script setup lang="ts">
import { AlertTriangle } from 'lucide-vue-next'

const error = useState<string>('api-error', () => '')
</script>

<template>
  <Transition
    enter-active-class="transition duration-200"
    enter-from-class="-translate-y-2 opacity-0"
    leave-active-class="transition duration-150"
    leave-to-class="-translate-y-2 opacity-0"
  >
    <div
      v-if="error"
      class="fixed inset-x-0 top-0 z-[100] flex items-start gap-2 bg-red-600/95 px-3 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] text-xs text-white shadow-lg"
      role="alert"
    >
      <AlertTriangle :size="14" class="mt-0.5 shrink-0" />
      <span class="min-w-0 flex-1 break-words">{{ error }}</span>
      <button class="shrink-0 rounded px-2 py-0.5 font-bold hover:bg-white/20" aria-label="Dismiss" @click="error = ''">✕</button>
    </div>
  </Transition>
</template>
