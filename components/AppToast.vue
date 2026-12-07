<script setup lang="ts">
import { CheckCircle2, AlertTriangle, Info } from 'lucide-vue-next'

const { toasts } = useToast()
const icons = { info: Info, success: CheckCircle2, error: AlertTriangle }
</script>

<template>
  <div class="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex flex-col items-center gap-2 px-4">
    <TransitionGroup name="toast">
      <div
        v-for="t in toasts"
        :key="t.id"
        class="pointer-events-auto flex max-w-[420px] items-center gap-2 rounded-xl border border-line bg-card px-4 py-3 text-sm shadow-xl"
      >
        <component
          :is="icons[t.tone]"
          :size="16"
          :class="t.tone === 'error' ? 'text-red-400' : t.tone === 'success' ? 'text-emerald-400' : 'text-brand-soft'"
        />
        <span>{{ t.text }}</span>
      </div>
    </TransitionGroup>
  </div>
</template>
