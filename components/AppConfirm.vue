<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { AlertTriangle, HelpCircle } from 'lucide-vue-next'

const { state, accept, cancel } = useConfirm()
const confirmButton = ref<HTMLButtonElement | null>(null)

function onKeydown(event: KeyboardEvent) {
  if (!state.open) return
  if (event.key === 'Escape') {
    event.preventDefault()
    cancel()
  }
}

watch(() => state.open, async (open) => {
  if (!open) return
  await nextTick()
  confirmButton.value?.focus()
})

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition duration-200"
      enter-from-class="opacity-0"
      leave-active-class="transition duration-150"
      leave-to-class="opacity-0"
    >
      <div
        v-if="state.open"
        class="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        @click.self="cancel"
      >
        <Transition
          enter-active-class="transition duration-200"
          enter-from-class="scale-95 opacity-0"
          leave-active-class="transition duration-150"
          leave-to-class="scale-95 opacity-0"
          appear
        >
          <div
            class="w-full max-w-[380px] rounded-2xl border border-line bg-card p-5 shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
          >
            <div class="flex items-start gap-3">
              <div
                class="grid h-10 w-10 shrink-0 place-items-center rounded-full"
                :class="state.tone === 'danger' ? 'bg-red-900/40 text-red-300' : 'bg-brand/15 text-brand-soft'"
              >
                <AlertTriangle v-if="state.tone === 'danger'" :size="20" />
                <HelpCircle v-else :size="20" />
              </div>
              <div class="min-w-0 flex-1">
                <h2 id="confirm-title" class="text-base font-bold">{{ state.title }}</h2>
                <p class="mt-1 whitespace-pre-line text-sm leading-relaxed text-muted">{{ state.message }}</p>
              </div>
            </div>
            <div class="mt-5 flex gap-2">
              <button
                class="flex-1 rounded-xl border border-line py-2.5 text-sm font-semibold text-white/90 transition-colors hover:bg-panel"
                @click="cancel"
              >
                {{ state.cancelLabel }}
              </button>
              <button
                ref="confirmButton"
                class="flex-1 rounded-xl py-2.5 text-sm font-bold text-white transition-colors disabled:opacity-50"
                :class="state.tone === 'danger' ? 'bg-red-600 hover:bg-red-500' : 'bg-brand hover:bg-brand-soft'"
                @click="accept"
              >
                {{ state.confirmLabel }}
              </button>
            </div>
          </div>
        </Transition>
      </div>
    </Transition>
  </Teleport>
</template>
