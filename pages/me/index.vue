<script setup lang="ts">
import { Menu, User, ExternalLink, FileText, MessageCircle, Settings } from 'lucide-vue-next'

const { profile, loadProfile } = useProfileBackend()
const { getObjectDataUrl } = useApi()
const { account, ensureChecked, logout } = useAuth()
const loggingOut = ref(false)
const avatarSrc = ref('')
const bannerSrc = ref('')
const copied = ref(false)
const { show } = useToast()
const router = useRouter()

async function share() {
  try {
    await navigator.clipboard.writeText(`${location.origin}/@${profile.value.id}`)
    copied.value = true
    setTimeout(() => (copied.value = false), 1500)
    show('Profile link copied', 'success')
  } catch {
    show('Clipboard not available', 'error')
  }
}

onMounted(async () => {
  await Promise.all([loadProfile(), ensureChecked()])
  try {
    avatarSrc.value = await getObjectDataUrl(profile.value.avatar)
  } catch {
    avatarSrc.value = ''
  }
  try {
    bannerSrc.value = await getObjectDataUrl(profile.value.banner)
  } catch {
    bannerSrc.value = ''
  }
})

async function onLogout() {
  if (loggingOut.value) return
  loggingOut.value = true
  try {
    await logout()
    show('Kamu sudah keluar', 'success')
  } finally {
    loggingOut.value = false
  }
}

const menuItems = computed(() => [
  { label: 'Edit Profile', icon: User, onSelect: () => router.push('/me/edit') },
  { label: 'Model Settings', icon: Settings, onSelect: () => router.push('/me/settings') },
  { label: 'Share Profile', icon: ExternalLink, onSelect: share },
  { label: 'My Chats', icon: MessageCircle, onSelect: () => router.push('/chats') },
  { label: 'My Plots', icon: FileText, onSelect: () => router.push('/plots') },
])
</script>

<template>
  <div class="pb-6">
    <header class="flex items-center justify-between border-b border-line px-4 py-3">
      <h1 class="text-xl font-bold">My Page</h1>
      <IconMenu :items="menuItems" :icon="Menu" :size="24" label="Account menu" button-class="text-white" />
    </header>

    <div class="space-y-3 p-4 lg:mx-auto lg:w-full lg:max-w-3xl">
      <!-- akun -->
      <section class="rounded-2xl bg-card p-4">
        <template v-if="account">
          <div class="flex items-center justify-between gap-3">
            <div class="min-w-0">
              <p class="text-xs text-muted">Logged in as</p>
              <p class="truncate text-sm font-bold">{{ account.email }}</p>
              <p class="truncate text-xs text-muted">@{{ account.username }}</p>
            </div>
            <button class="shrink-0 rounded-lg bg-[#3a3a3a] px-4 py-2 text-xs font-semibold disabled:opacity-50" :disabled="loggingOut" @click="onLogout">Log out</button>
          </div>
        </template>
        <template v-else>
          <p class="text-sm font-bold">Akun</p>
          <p class="mt-0.5 text-xs text-muted">Masuk untuk menyimpan plot dan chat di akunmu.</p>
          <div class="mt-3 grid grid-cols-2 gap-2">
            <NuxtLink to="/login" class="rounded-lg bg-brand py-2.5 text-center text-sm font-bold">Log in</NuxtLink>
            <NuxtLink to="/register" class="rounded-lg bg-[#3a3a3a] py-2.5 text-center text-sm font-semibold">Create account</NuxtLink>
          </div>
        </template>
      </section>

      <!-- profil -->
      <section class="overflow-hidden rounded-2xl bg-card">
        <div v-if="bannerSrc" class="h-28 w-full">
          <img :src="bannerSrc" alt="" class="h-full w-full object-cover" />
        </div>
        <div class="p-4">
        <div class="flex items-center gap-4">
          <div class="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-full bg-[#444] text-[#999]">
            <img v-if="avatarSrc" :src="avatarSrc" alt="" class="h-full w-full object-cover" />
            <User v-else :size="34" fill="currentColor" />
          </div>
          <div class="min-w-0">
            <p class="truncate text-base font-bold">{{ profile.nickname }}</p>
            <p class="truncate text-xs text-muted">@{{ profile.id }}</p>
          </div>
        </div>
        <p v-if="profile.intro" class="mt-4 whitespace-pre-line text-sm text-muted">{{ profile.intro }}</p>
        <div class="mt-4 grid grid-cols-2 gap-2">
          <button class="rounded-lg bg-[#3a3a3a] py-2.5 text-sm font-semibold" @click="share">{{ copied ? 'Link copied' : 'Share Profile' }}</button>
          <NuxtLink to="/me/edit" class="rounded-lg bg-[#3a3a3a] py-2.5 text-center text-sm font-semibold">Edit Profile</NuxtLink>
        </div>
        <NuxtLink to="/me/settings" class="mt-2 block rounded-lg border border-line py-2.5 text-center text-sm font-semibold text-brand-soft">Model &amp; API Settings</NuxtLink>
        </div>
      </section>
    </div>
  </div>
</template>
