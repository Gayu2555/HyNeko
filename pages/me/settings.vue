<script setup lang="ts">
definePageMeta({ middleware: ['auth'], auth: true })
import { ChevronLeft } from 'lucide-vue-next'

const { goBack } = useBack('/me')
</script>

<template>
  <div class="min-h-full pb-8">
    <header class="flex items-center gap-2 border-b border-line px-3 py-3">
      <button class="icon-btn text-white" aria-label="Back" @click="goBack"><ChevronLeft :size="24" /></button>
      <h1 class="flex-1 text-lg font-bold">Model Settings</h1>
    </header>
    <div class="space-y-4 p-4 lg:mx-auto lg:w-full lg:max-w-3xl">
      <section class="space-y-3 rounded-2xl bg-card p-4">
        <ModelSettingsPanel variant="full" />
      </section>
    </div>
  </div>
</template>
