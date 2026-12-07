<script setup lang="ts">
import { Plus } from 'lucide-vue-next'
const open = useCreateSheet()
</script>

<template>
  <button
    class="fixed bottom-20 right-[max(1rem,calc(50%-224px))] grid h-14 w-14 place-items-center rounded-full bg-brand shadow-lg shadow-brand/40 active:scale-95"
    aria-label="Create"
    @click="open = true"
  >
    <Plus :size="26" />
  </button>
</template>
