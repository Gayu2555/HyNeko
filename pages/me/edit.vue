<script setup lang="ts">
import { onBeforeUnmount } from 'vue'
import { ChevronLeft, Camera, User, ImageIcon, Trash2, LoaderCircle } from 'lucide-vue-next'

const { goBack } = useBack('/me')
const { profile, loadProfile, saveProfile } = useProfileBackend()
const { uploadAvatar, getObjectDataUrl, deleteObject } = useApi()
const { show } = useToast()

// Isi form = nilai yang disimpan (avatar/banner = object key).
const form = reactive({ ...profile.value, persona: { ...(profile.value.persona || {}) } })
// URL untuk <img>: data URL / blob URL (bukan object key).
const preview = reactive({ avatar: '', banner: '' })
// File baru yang belum diupload.
const pendingFiles = reactive(new Map<string, File>())
// Object key lama yang harus dihapus dari storage setelah profil tersimpan.
const pendingDeletes = ref<string[]>([])
// Blob URL lokal (dilepas saat ganti gambar / leaving page).
const blobUrls = reactive(new Map<string, string>())
const saving = ref(false)

const dirty = computed(() => pendingFiles.size > 0 || JSON.stringify(form) !== JSON.stringify(profile.value))
const valid = computed(() => form.nickname.trim().length > 0 && /^[A-Za-z0-9_]{3,20}$/.test(form.id))
const canSave = computed(() => dirty.value && valid.value && !saving.value)

/** Object key -> data URL, tanpa melempar error saat object hilang. */
async function toUrl(key: string): Promise<string> {
  if (!key) return ''
  try {
    return await getObjectDataUrl(key)
  } catch {
    return ''
  }
}

onMounted(async () => {
  await loadProfile()
  Object.assign(form, profile.value)
  form.persona = { ...(profile.value.persona || {}) }
  if (form.persona.description) form.intro = form.persona.description
  const [avatar, banner] = await Promise.all([toUrl(profile.value.avatar), toUrl(profile.value.banner)])
  preview.avatar = avatar
  preview.banner = banner
})

/** Set preview gambar: lepas blob URL lama supaya tidak bocor. */
function setPreview(key: 'avatar' | 'banner', url: string) {
  const old = blobUrls.get(key)
  if (old) {
    URL.revokeObjectURL(old)
    blobUrls.delete(key)
  }
  if (url.startsWith('blob:')) blobUrls.set(key, url)
  preview[key] = url
}

onBeforeUnmount(() => {
  for (const url of blobUrls.values()) URL.revokeObjectURL(url)
  blobUrls.clear()
})

function pick(e: Event, key: 'avatar' | 'banner') {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  if (!file.type.startsWith('image/')) {
    show('Pick an image file', 'error')
    input.value = ''
    return
  }
  // Preview lokal langsung; upload baru dilakukan saat Save.
  setPreview(key, URL.createObjectURL(file))
  pendingFiles.set(key, file)
}

function removeImage(key: 'avatar' | 'banner') {
  const oldKey = (form as any)[key] as string
  pendingFiles.delete(key)
  // Hapus object lama nanti saat Save, jangan sekarang: kalau user batal,
  // gambar lama harus tetap utuh.
  if (oldKey && !pendingDeletes.value.includes(oldKey)) pendingDeletes.value.push(oldKey)
  ;(form as any)[key] = ''
  setPreview(key, '')
  show(key === 'avatar' ? 'Avatar removed' : 'Banner removed')
}

async function save() {
  if (!canSave.value) return
  saving.value = true
  try {
    for (const [key, file] of pendingFiles) {
      try {
        const slot = key as 'avatar' | 'banner'
        // Key unik per upload supaya object lama tidak tertimpa sebelum dihapus.
        const objectKey = await uploadAvatar(file, `${form.id}-${key}-${Date.now().toString(36)}`)
        ;(form as any)[key] = objectKey
        const url = await toUrl(objectKey)
        if (url) setPreview(slot, url)
      } catch (e) {
        show(e instanceof Error ? e.message : 'Upload failed', 'error')
      }
    }
    profile.value = {
      ...form,
      nickname: form.nickname.trim(),
      persona: { description: form.intro.trim(), role: '', appearance: '', personality: '', background: '', goals: '', speechStyle: '', knowledge: '', relationships: '', state: '' },
    }
    await saveProfile()
    // Profil sudah aman: object lama boleh dibuang.
    for (const key of pendingDeletes.value) deleteObject(key).catch(() => {})
    pendingDeletes.value = []
    show('Profile saved', 'success')
    goBack()
  } catch (e) {
    show(e instanceof Error ? e.message : 'Failed to save profile', 'error')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="min-h-full">
    <header class="relative flex items-center justify-between px-3 py-3">
      <!-- relative + z-10: tombol harus di atas judul absolut, kalau tidak
           judul "Edit Profile" menutupi panah dan klikny tidak kena. -->
      <button class="icon-btn relative z-10 text-white" aria-label="Back" @click="goBack"><ChevronLeft :size="24" /></button>
      <h1 class="pointer-events-none absolute inset-x-0 text-center text-base font-bold">Edit Profile</h1>
      <button
        class="relative z-10 flex items-center gap-1 px-2 text-base font-bold disabled:opacity-40"
        :class="canSave ? 'text-violet-400' : 'text-[#4b3a8f]'"
        :disabled="!canSave"
        @click="save"
      >
        <LoaderCircle v-if="saving" :size="16" class="animate-spin" />
        {{ saving ? 'Saving…' : 'Save' }}
      </button>
    </header>

    <!-- banner -->
    <div class="relative h-[200px] bg-card">
      <label for="banner-file" class="absolute inset-0 block cursor-pointer">
        <img v-if="preview.banner" :src="preview.banner" alt="" class="h-full w-full object-cover" />
        <span v-else class="grid h-full place-items-center text-[#3a3a3a]"><ImageIcon :size="30" /></span>
      </label>
      <input id="banner-file" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" class="sr-only" @change="pick($event, 'banner')" />

      <!-- ikon kamera: ganti banner -->
      <label
        for="banner-file"
        class="absolute bottom-3 right-3 grid h-9 w-9 cursor-pointer place-items-center rounded-full bg-black/60 text-white backdrop-blur hover:bg-black/75"
        aria-label="Change banner"
      >
        <Camera :size="18" />
      </label>

      <!-- hapus banner -->
      <button
        v-if="preview.banner"
        class="absolute bottom-3 right-14 grid h-9 w-9 place-items-center rounded-full bg-black/60 text-white backdrop-blur hover:bg-black/75"
        aria-label="Remove banner"
        @click="removeImage('banner')"
      >
        <Trash2 :size="16" />
      </button>
    </div>

    <div class="-mt-7 flex items-center gap-4 px-5">
      <div class="relative mt-6 h-20 w-20 shrink-0">
        <label
          for="avatar-file"
          class="relative grid h-20 w-20 cursor-pointer place-items-center rounded-full border-4 border-ink bg-[#3a3a3a] text-[#bbb]"
        >
          <img v-if="preview.avatar" :src="preview.avatar" alt="" class="h-full w-full rounded-full object-cover" />
          <User v-else :size="28" />
        </label>
        <input id="avatar-file" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" class="sr-only" @change="pick($event, 'avatar')" />

        <!-- ikon kamera: ganti avatar -->
        <label
          for="avatar-file"
          class="absolute -bottom-1 -right-1 grid h-8 w-8 cursor-pointer place-items-center rounded-full bg-brand text-white ring-2 ring-ink hover:brightness-110"
          aria-label="Change avatar"
        >
          <Camera :size="15" />
        </label>
      </div>

      <div class="mt-6 min-w-0">
        <p class="truncate text-xl font-bold">{{ form.nickname || 'Nickname' }}</p>
        <p class="truncate text-xs">@{{ form.id }}</p>
      </div>
    </div>

    <div class="space-y-6 px-5 py-6">
      <FormField v-model="form.nickname" label="Nickname" placeholder="Enter your nickname" :max="20" />
      <label class="block">
        <span class="mb-2 block text-sm font-bold">ID</span>
        <span class="flex items-center gap-2 rounded-xl border border-line bg-panel p-3 text-sm focus-within:border-brand">
          <span class="text-muted">@</span>
          <input v-model="form.id" maxlength="20" class="min-w-0 flex-1 bg-transparent outline-none" />
        </span>
        <span v-if="!valid && form.id" class="mt-1 block text-xs text-red-400">Use 3 to 20 letters, numbers, or underscores.</span>
      </label>
      <div>
        <FormField v-model="form.intro" label="Persona / Introduction" placeholder="Tulis bebas: siapa kamu, sifat, latar belakang, tujuan, cara bicara, dan apa yang kamu tahu..." :rows="8" :max="1200" />
        <p class="mt-1 text-xs text-muted">Satu teks ini dipakai sebagai persona user di prompt chat dan bio profil. AI memakainya sebagai patokan siapa kamu; AI tidak boleh menulis aksi/dialogmu.</p>
      </div>
    </div>
  </div>
</template>
