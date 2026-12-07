<script setup lang="ts">
import { Home, Plus, MessageCircle, User } from 'lucide-vue-next'

const route = useRoute()
const hidden = ['/chat/', '/story/', '/search', '/sourcebooks/new', '/feed/new', '/me/edit']
const showNav = computed(() => !hidden.some((p) => route.path.startsWith(p)))
const inCreate = computed(() => ['/plots', '/sourcebooks', '/feed'].some((p) => route.path.startsWith(p)))
</script>

<template>
  <div class="mx-auto flex h-full max-w-[480px] flex-col bg-ink">
    <main class="min-h-0 flex-1 overflow-y-auto"><slot /></main>

    <nav v-if="showNav" class="bottom-nav">
      <NuxtLink to="/" class="bottom-nav-item" :class="{ 'is-active': route.path === '/' }">
        <span class="bottom-nav-icon"><Home :size="20" /></span>
        <span>Home</span>
      </NuxtLink>
      <NuxtLink to="/plots" class="bottom-nav-item" :class="{ 'is-active': inCreate }">
        <span class="bottom-nav-icon" :class="{ 'is-create': inCreate }"><Plus :size="inCreate ? 14 : 20" /></span>
        <span>Create</span>
      </NuxtLink>
      <NuxtLink to="/chats" class="bottom-nav-item" :class="{ 'is-active': route.path === '/chats' }">
        <span class="bottom-nav-icon"><MessageCircle :size="20" /></span>
        <span>Chat</span>
      </NuxtLink>
      <NuxtLink to="/me" class="bottom-nav-item" :class="{ 'is-active': route.path === '/me' }">
        <span class="bottom-nav-icon"><User :size="20" /></span>
        <span>My Page</span>
      </NuxtLink>
    </nav>

    <CreateSheet />
  </div>
</template>
