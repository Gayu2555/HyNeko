<script setup lang="ts">
const tabs = [
  { to: '/plots', label: 'Plots' },
  { to: '/sourcebooks', label: 'Sourcebooks' },
  { to: '/feed', label: 'Feed' },
]
</script>

<template>
  <div class="flex gap-3">
    <NuxtLink v-for="t in tabs" :key="t.to" :to="t.to" class="tab-title" active-class="active">{{ t.label }}</NuxtLink>
  </div>
</template>
