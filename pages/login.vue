<script setup lang="ts">
import { ChevronLeft, Eye, EyeOff } from 'lucide-vue-next'
import { useAuth } from '~/composables/useAuth'

definePageMeta({ layout: false })

const router = useRouter()
const { goBack } = useBack('/')
const { login } = useAuth()
const { show } = useToast()

const email = ref('')
const password = ref('')
const showPassword = ref(false)
const busy = ref(false)
const errorText = ref('')

async function submit() {
  if (busy.value) return
  const trimmed = email.value.trim()
  if (!trimmed || !password.value) {
    errorText.value = 'Email dan password wajib diisi'
    return
  }
  busy.value = true
  errorText.value = ''
  try {
    await login(trimmed, password.value)
    show('Selamat datang kembali', 'success')
    router.replace('/')
  } catch (e) {
    errorText.value = e instanceof Error ? e.message : 'Gagal masuk'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="mx-auto flex h-full max-w-[480px] flex-col bg-ink">
    <header class="flex items-center gap-2 px-3 py-3">
      <button class="icon-btn text-white" aria-label="Kembali" @click="goBack"><ChevronLeft :size="24" /></button>
      <h1 class="text-lg font-bold">Log in</h1>
    </header>

    <form class="space-y-4 px-4 pt-4" @submit.prevent="submit">
      <label class="block">
        <span class="mb-1 block text-sm font-semibold">Email</span>
        <input v-model="email" type="email" autocomplete="email" placeholder="nama@contoh.com" class="w-full rounded-xl border border-line bg-card px-3 py-2.5 text-sm outline-none focus:border-brand" />
      </label>
      <label class="block">
        <span class="mb-1 block text-sm font-semibold">Password</span>
        <span class="relative block">
          <input v-model="password" :type="showPassword ? 'text' : 'password'" autocomplete="current-password" placeholder="Password kamu" class="w-full rounded-xl border border-line bg-card py-2.5 pl-3 pr-11 text-sm outline-none focus:border-brand" />
          <button
            type="button"
            :aria-label="showPassword ? 'Sembunyikan password' : 'Tampilkan password'"
            :aria-pressed="showPassword"
            class="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-muted transition-colors hover:text-white"
            @click="showPassword = !showPassword"
          >
            <Eye v-if="!showPassword" :size="18" />
            <EyeOff v-else :size="18" />
          </button>
        </span>
      </label>

      <p v-if="errorText" class="rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-300">{{ errorText }}</p>

      <button type="submit" class="w-full rounded-xl bg-brand py-3 text-sm font-bold text-white disabled:opacity-50" :disabled="busy">
        {{ busy ? 'Memproses…' : 'Log in' }}
      </button>

      <p class="text-center text-xs text-muted">
        Belum punya akun?
        <NuxtLink to="/register" class="text-brand-soft underline">Daftar</NuxtLink>
      </p>
    </form>
  </div>
</template>
