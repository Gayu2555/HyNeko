<script setup lang="ts">
import type { Component } from 'vue'
import { MoreVertical } from 'lucide-vue-next'

export interface IconMenuItem {
  label: string
  icon?: Component
  danger?: boolean
  disabled?: boolean
  onSelect?: () => void
}

withDefaults(defineProps<{
  items: IconMenuItem[]
  label?: string
  icon?: Component
  size?: number
  align?: 'left' | 'right'
  buttonClass?: string
  /** Arah dropdown: 'up' untuk tombol di dekat bawah layar. */
  drop?: 'down' | 'up'
  /** Pemicu kustom (mis. tombol teks "Type ⌄"). */
  trigger?: boolean
}>(), { size: 20, align: 'right', label: 'Menu', buttonClass: '', drop: 'down', trigger: false })

const open = ref(false)
const root = ref<HTMLElement>()

function pick(item: IconMenuItem) {
  if (item.disabled) return
  open.value = false
  item.onSelect?.()
}

function onDocClick(e: MouseEvent) {
  if (open.value && root.value && !root.value.contains(e.target as Node)) open.value = false
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') open.value = false
}

onMounted(() => {
  document.addEventListener('click', onDocClick, true)
  document.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  document.removeEventListener('click', onDocClick, true)
  document.removeEventListener('keydown', onKey)
})
</script>

<template>
  <div ref="root" class="relative">
    <button
      v-if="trigger"
      type="button"
      class="relative z-20 flex shrink-0 items-center gap-0.5 rounded-full p-1.5 text-sm"
      :class="buttonClass"
      :aria-label="label"
      :aria-expanded="open"
      @click.stop="open = !open"
    >
      <slot name="trigger" />
    </button>
    <button
      v-else
      class="icon-btn"
      :class="buttonClass"
      :aria-label="label"
      :aria-expanded="open"
      @click="open = !open"
    >
      <component :is="icon ?? MoreVertical" :size="size" />
    </button>

    <Transition
      enter-active-class="transition duration-150"
      enter-from-class="opacity-0"
      leave-active-class="transition duration-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="open"
        class="absolute z-[60] min-w-[184px] overflow-hidden rounded-xl border border-line bg-card py-1 shadow-2xl"
        :class="[
          drop === 'up' ? 'bottom-full mb-1' : 'top-full mt-1',
          align === 'right' ? 'right-0' : 'left-0',
        ]"
      >
        <button
          v-for="(item, i) in items"
          :key="i"
          class="flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-sm"
          :class="[item.danger ? 'text-red-400' : 'text-white', item.disabled ? 'cursor-not-allowed opacity-40' : '']"
          @click="pick(item)"
        >
          <component :is="item.icon" v-if="item.icon" :size="16" />
          {{ item.label }}
        </button>
      </div>
    </Transition>
  </div>
</template>
