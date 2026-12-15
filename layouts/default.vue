<script setup lang="ts">
import { Home, Plus, MessageCircle, User } from 'lucide-vue-next'

const route = useRoute()
const hidden = ['/chat/', '/story/', '/search', '/sourcebooks/new', '/feed/new', '/me/edit']
const showNav = computed(() => !hidden.some((p) => route.path.startsWith(p)))
const inCreate = computed(() => ['/plots', '/sourcebooks', '/feed'].some((p) => route.path.startsWith(p)))
</script>

<template>
  <!-- Mobile: kolom 480px + bottom nav (tidak berubah). Desktop (lg+):
       sidebar ikon sempit gaya Zeta + konten lebar penuh. -->
  <div class="mx-auto flex h-full max-w-[480px] flex-col bg-ink lg:mx-0 lg:max-w-none lg:flex-row">
    <nav v-if="showNav" class="bottom-nav order-2 lg:order-none lg:h-full lg:w-[72px] lg:shrink-0 lg:flex-col lg:items-center lg:justify-start lg:gap-1 lg:border-r lg:border-t-0 lg:px-2 lg:py-4">
      <NuxtLink to="/" class="bottom-nav-item lg:flex-none lg:flex-col lg:gap-1 lg:rounded-xl lg:px-2 lg:py-2.5 lg:text-[10px]" :class="{ 'is-active': route.path === '/' }">
        <span class="bottom-nav-icon"><Home :size="22" /></span>
        <span>Home</span>
      </NuxtLink>
      <NuxtLink to="/plots" class="bottom-nav-item lg:flex-none lg:flex-col lg:gap-1 lg:rounded-xl lg:px-2 lg:py-2.5 lg:text-[10px]" :class="{ 'is-active': inCreate }">
        <span class="bottom-nav-icon" :class="{ 'is-create': inCreate }"><Plus :size="inCreate ? 16 : 22" /></span>
        <span>Create</span>
      </NuxtLink>
      <NuxtLink to="/chats" class="bottom-nav-item lg:flex-none lg:flex-col lg:gap-1 lg:rounded-xl lg:px-2 lg:py-2.5 lg:text-[10px]" :class="{ 'is-active': route.path === '/chats' }">
        <span class="bottom-nav-icon"><MessageCircle :size="22" /></span>
        <span>Chat</span>
      </NuxtLink>
      <NuxtLink to="/me" class="bottom-nav-item lg:flex-none lg:flex-col lg:gap-1 lg:rounded-xl lg:px-2 lg:py-2.5 lg:text-[10px]" :class="{ 'is-active': route.path === '/me' }">
        <span class="bottom-nav-icon"><User :size="22" /></span>
        <span>My Page</span>
      </NuxtLink>
    </nav>

    <main class="order-1 min-h-0 min-w-0 flex-1 overflow-y-auto lg:order-none lg:[&>*]:mx-auto lg:[&>*]:w-full lg:[&>*]:max-w-[1280px]"><slot /></main>

    <CreateSheet />
  </div>
</template>
