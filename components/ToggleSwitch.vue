<script setup lang="ts">
defineProps<{ on: boolean; label: string }>()
const emit = defineEmits<{ toggle: [] }>()
</script>

<template>
  <button
    type="button"
    role="switch"
    :aria-checked="on"
    :aria-label="label"
    class="relative h-5 w-9 shrink-0 rounded-full transition-colors"
    :class="on ? 'bg-brand' : 'bg-[#4a4a4a]'"
    @click="emit('toggle')"
  >
    <span class="absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all" :class="on ? 'left-[18px]' : 'left-0.5'" />
  </button>
</template>
