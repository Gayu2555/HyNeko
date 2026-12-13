<script setup lang="ts">
import { ChevronLeft, ChevronRight, Eye, EyeOff } from 'lucide-vue-next'
import { useAuth } from '~/composables/useAuth'
import { Transition, TransitionGroup } from 'vue'

definePageMeta({ layout: false })

const router = useRouter()
const { goBack } = useBack('/')
const { register } = useAuth()
const { show } = useToast()

// Step management
const currentStep = ref(1)
const totalSteps = 4

// Form data
const email = ref('')
const username = ref('')
const password = ref('')
const showPassword = ref(false)
const birthDate = ref('')

// Validation state
const errors = reactive({
  email: '',
  username: '',
  password: '',
  birthDate: ''
})

// Validation rules
const validateEmail = (email: string): boolean => {
  const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  return regex.test(email)
}

const validateUsername = (username: string): boolean => {
  const regex = /^[A-Za-z0-9_]{3,24}$/
  return regex.test(username)
}

const validatePassword = (password: string): boolean => {
  return password.length >= 8
}

const validateBirthDate = (birthDate: string): boolean => {
  if (!birthDate) return false
  const date = new Date(birthDate)
  const now = new Date()
  const age = now.getFullYear() - date.getFullYear()
  const monthDiff = now.getMonth() - date.getMonth()
  return age >= 18 && age <= 120
}

// Navigation
const nextStep = () => {
  if (currentStep.value === 1) {
    if (!email.value || !validateEmail(email.value)) {
      errors.email = email.value ? 'Format email tidak valid' : 'Email wajib diisi'
      return
    }
    errors.email = ''
  }

  if (currentStep.value === 2) {
    if (!username.value || !validateUsername(username.value)) {
      errors.username = username.value ? 'Username harus 3-24 karakter (huruf, angka, underscore)' : 'Username wajib diisi'
      return
    }
    errors.username = ''
  }

  if (currentStep.value === 3) {
    if (!password.value || !validatePassword(password.value)) {
      errors.password = password.value ? 'Password minimal 8 karakter' : 'Password wajib diisi'
      return
    }
    errors.password = ''
  }

  if (currentStep.value === 4) {
    if (!birthDate.value || !validateBirthDate(birthDate.value)) {
      errors.birthDate = birthDate.value ? 'Umur minimal 18 tahun diperlukan' : 'Tanggal lahir wajib diisi'
      return
    }
    errors.birthDate = ''
  }

  if (currentStep.value < totalSteps) {
    currentStep.value++
  }
}

const prevStep = () => {
  if (currentStep.value > 1) {
    currentStep.value--
  }
}

const submit = async () => {
  // Validate all steps
  if (!validateEmail(email.value)) {
    currentStep.value = 1
    errors.email = email.value ? 'Format email tidak valid' : 'Email wajib diisi'
    return
  }
  errors.email = ''

  if (!validateUsername(username.value)) {
    currentStep.value = 2
    errors.username = username.value ? 'Username harus 3-24 karakter' : 'Username wajib diisi'
    return
  }
  errors.username = ''

  if (!validatePassword(password.value)) {
    currentStep.value = 3
    errors.password = password.value ? 'Password minimal 8 karakter' : 'Password wajib diisi'
    return
  }
  errors.password = ''

  if (!validateBirthDate(birthDate.value)) {
    currentStep.value = 4
    errors.birthDate = birthDate.value ? 'Umur minimal 18 tahun diperlukan' : 'Tanggal lahir wajib diisi'
    return
  }
  errors.birthDate = ''

  // Submit form
  try {
    const result = await register({
      email: email.value,
      username: username.value,
      password: password.value,
      birthDate: birthDate.value,
    })
    show(result.inheritedDefault ? 'Akun dibuat. Data lamamu sudah dipindahkan.' : 'Akun berhasil dibuat', 'success')
    router.replace('/')
  } catch (e) {
    errors.birthDate = e instanceof Error ? e.message : 'Gagal mendaftar'
  }
}

// Reset form on mount
onMounted(() => {
  currentStep.value = 1
  email.value = ''
  username.value = ''
  password.value = ''
  showPassword.value = false
  birthDate.value = ''
})
</script>

<template>
  <div class="mx-auto flex h-full max-w-[480px] flex-col bg-ink">
    <header class="flex items-center gap-2 px-3 py-3 border-b border-line">
      <button class="icon-btn text-white" aria-label="Kembali" @click="goBack">
        <ChevronLeft :size="24" />
      </button>
      <h1 class="text-lg font-bold">Create account</h1>
    </header>

    <div class="flex-1 overflow-y-auto px-4 py-6">
      <!-- Progress Bar -->
      <div class="mb-8">
        <div class="flex items-center justify-between mb-2">
          <span class="text-xs font-semibold text-muted">Step {{ currentStep }} of {{ totalSteps }}</span>
          <span class="text-xs text-muted">Complete your profile</span>
        </div>
        <div class="h-2 rounded-full bg-line overflow-hidden">
          <div
            class="h-full bg-brand transition-all duration-300 ease-out"
            :style="{ width: `${(currentStep / totalSteps) * 100}%` }"
          />
        </div>
      </div>

      <!-- Step 1: Email -->
      <Transition name="slide-fade" mode="out-in" appear>
        <div v-if="currentStep === 1" key="email" class="space-y-4">
          <div class="text-center mb-6">
            <h2 class="text-xl font-bold mb-2">What's your email?</h2>
            <p class="text-sm text-muted">We'll send a confirmation link to your email.</p>
          </div>

          <div class="space-y-4">
            <div>
              <label class="block mb-1 text-sm font-semibold">Email Address</label>
              <input
                v-model="email"
                type="email"
                autocomplete="email"
                placeholder="nama@contoh.com"
                class="w-full rounded-xl border border-line bg-card px-4 py-3 text-sm outline-none focus:border-brand transition-colors"
                @input="errors.email = ''"
              />
              <p v-if="errors.email" class="mt-1 text-xs text-red-300">{{ errors.email }}</p>
            </div>
          </div>

          <button
            @click="nextStep"
            class="w-full rounded-xl bg-brand py-3 text-sm font-bold text-white hover:bg-brand/90 transition-colors flex items-center justify-center gap-2"
          >
            Continue
            <ChevronRight :size="18" />
          </button>
        </div>
      </Transition>

      <!-- Step 2: Username -->
      <Transition name="slide-fade" mode="out-in" appear>
        <div v-if="currentStep === 2" key="username" class="space-y-4">
          <div class="text-center mb-6">
            <h2 class="text-xl font-bold mb-2">Choose a username</h2>
            <p class="text-sm text-muted">Your username is how others will see you.</p>
          </div>

          <div class="space-y-4">
            <div>
              <label class="block mb-1 text-sm font-semibold">Username</label>
              <div class="flex items-center rounded-xl border border-line bg-card focus-within:border-brand transition-colors">
                <span class="pl-4 text-sm text-muted">@</span>
                <input
                  v-model="username"
                  type="text"
                  autocomplete="username"
                  maxlength="25"
                  placeholder="username"
                  class="min-w-0 flex-1 bg-transparent px-3 py-3 text-sm outline-none"
                  @input="errors.username = ''"
                />
              </div>
              <p v-if="errors.username" class="mt-1 text-xs text-red-300">{{ errors.username }}</p>
              <p class="mt-2 text-xs text-muted">3-24 characters (letters, numbers, underscore)</p>
            </div>
          </div>

          <div class="flex gap-3">
            <button
              @click="prevStep"
              class="flex-1 rounded-xl border border-line py-3 text-sm font-semibold text-white hover:bg-line/50 transition-colors"
            >
              Back
            </button>
            <button
              @click="nextStep"
              class="flex-1 rounded-xl bg-brand py-3 text-sm font-bold text-white hover:bg-brand/90 transition-colors flex items-center justify-center gap-2"
            >
              Continue
              <ChevronRight :size="18" />
            </button>
          </div>
        </div>
      </Transition>

      <!-- Step 3: Password -->
      <Transition name="slide-fade" mode="out-in" appear>
        <div v-if="currentStep === 3" key="password" class="space-y-4">
          <div class="text-center mb-6">
            <h2 class="text-xl font-bold mb-2">Create a password</h2>
            <p class="text-sm text-muted">Make it strong and secure.</p>
          </div>

          <div class="space-y-4">
            <div>
              <label class="block mb-1 text-sm font-semibold">Password</label>
              <div class="relative">
                <input
                  v-model="password"
                  :type="showPassword ? 'text' : 'password'"
                  autocomplete="new-password"
                  placeholder="Minimal 8 karakter"
                  class="w-full rounded-xl border border-line bg-card py-3 pl-4 pr-12 text-sm outline-none focus:border-brand transition-colors"
                  @input="errors.password = ''"
                />
                <button
                  type="button"
                  :aria-label="showPassword ? 'Sembunyikan password' : 'Tampilkan password'"
                  :aria-pressed="showPassword"
                  class="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-muted transition-colors hover:text-white"
                  @click="showPassword = !showPassword"
                >
                  <Eye v-if="!showPassword" :size="18" />
                  <EyeOff v-else :size="18" />
                </button>
              </div>
              <p v-if="errors.password" class="mt-1 text-xs text-red-300">{{ errors.password }}</p>
              <p class="mt-2 text-xs text-muted">Minimum 8 characters</p>
            </div>
          </div>

          <div class="flex gap-3">
            <button
              @click="prevStep"
              class="flex-1 rounded-xl border border-line py-3 text-sm font-semibold text-white hover:bg-line/50 transition-colors"
            >
              Back
            </button>
            <button
              @click="nextStep"
              class="flex-1 rounded-xl bg-brand py-3 text-sm font-bold text-white hover:bg-brand/90 transition-colors flex items-center justify-center gap-2"
            >
              Continue
              <ChevronRight :size="18" />
            </button>
          </div>
        </div>
      </Transition>

      <!-- Step 4: Birth Date -->
      <Transition name="slide-fade" mode="out-in" appear>
        <div v-if="currentStep === 4" key="birthDate" class="space-y-4">
          <div class="text-center mb-6">
            <h2 class="text-xl font-bold mb-2">Your birth date</h2>
            <p class="text-sm text-muted">We need this to verify your age.</p>
          </div>

          <div class="space-y-4">
            <div>
              <label class="block mb-1 text-sm font-semibold">Date of Birth</label>
              <input
                v-model="birthDate"
                type="date"
                class="w-full rounded-xl border border-line bg-card px-4 py-3 text-sm outline-none focus:border-brand transition-colors"
                @input="errors.birthDate = ''"
              />
              <p v-if="errors.birthDate" class="mt-1 text-xs text-red-300">{{ errors.birthDate }}</p>
              <p class="mt-2 text-xs text-muted">Must be 18 or older</p>
            </div>
          </div>

          <div class="flex gap-3">
            <button
              @click="prevStep"
              class="flex-1 rounded-xl border border-line py-3 text-sm font-semibold text-white hover:bg-line/50 transition-colors"
            >
              Back
            </button>
            <button
              @click="submit"
              class="flex-1 rounded-xl bg-brand py-3 text-sm font-bold text-white hover:bg-brand/90 transition-colors flex items-center justify-center gap-2"
            >
              Create Account
            </button>
          </div>
        </div>
      </Transition>

      <!-- Error Message -->
      <Transition name="fade" mode="out-in">
        <p v-if="errors.birthDate" class="rounded-lg bg-red-500/10 px-4 py-3 text-xs text-red-300">
          {{ errors.birthDate }}
        </p>
      </Transition>
    </div>

    <!-- Footer -->
    <div class="border-t border-line px-4 py-4">
      <p class="text-center text-xs text-muted">
        Sudah punya akun?
        <NuxtLink to="/login" class="text-brand-soft underline">Log in</NuxtLink>
      </p>
    </div>
  </div>
</template>

<style scoped>
/* Smooth slide animation */
.slide-fade-enter-active,
.slide-fade-leave-active {
  transition: all 0.3s ease-out;
}

.slide-fade-enter-from {
  opacity: 0;
  transform: translateX(20px);
}

.slide-fade-leave-to {
  opacity: 0;
  transform: translateX(-20px);
}

/* Simple fade animation */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

/* Smooth progress bar */
.progress-bar {
  transition: width 0.3s ease-out;
}
</style>
