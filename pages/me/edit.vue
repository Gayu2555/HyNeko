<script setup lang="ts">
definePageMeta({ middleware: ['auth'], auth: true })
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

// Cropper sebelum upload: file yang dipilih dibuka di sheet untuk
// di-crop dulu; hanya File hasil crop yang masuk pendingFiles.
const cropOpen = ref(false)
const cropSlot = ref<'avatar' | 'banner'>('avatar')
const cropSrc = ref('')
const cropSourceType = ref('')
const cropAspect = computed(() => (cropSlot.value === 'avatar' ? 1 : 3))
const cropTitle = computed(() => (cropSlot.value === 'avatar' ? 'Crop avatar' : 'Crop banner'))

function pick(e: Event, key: 'avatar' | 'banner') {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (!file.type.startsWith('image/')) {
    show('Pick an image file', 'error')
    return
  }
  cropSlot.value = key
  cropSrc.value = URL.createObjectURL(file)
  cropSourceType.value = file.type || ''
  cropOpen.value = true
}

function onCropConfirm(file: File) {
  const key = cropSlot.value
  // Preview lokal langsung dari hasil crop; upload saat Save.
  setPreview(key, URL.createObjectURL(file))
  pendingFiles.set(key, file)
  cropOpen.value = false
  if (cropSrc.value.startsWith('blob:')) URL.revokeObjectURL(cropSrc.value)
  cropSrc.value = ''
}

function onCropCancel() {
  cropOpen.value = false
  if (cropSrc.value.startsWith('blob:')) URL.revokeObjectURL(cropSrc.value)
  cropSrc.value = ''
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
  <div class="min-h-full lg:mx-auto lg:w-full lg:max-w-3xl">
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

    <!-- Banner + avatar: avatar DIPARKIR absolut di sudut bawah-kiri
         banner (bukan margin negatif pada aliran), jadi posisinya tidak
         bergantung pada tinggi baris flex. Baris nama/handle dialirkan
         normal setelah banner dengan ruang kosong selebar avatar agar
         teks tidak pernah tertutup, dan form dimulai setelah keduanya. -->
    <div class="relative h-[200px] bg-card">
      <label for="banner-file" class="absolute inset-0 block cursor-pointer" aria-label="Ganti banner">
        <!-- Clip HANYA pada lapisan gambar (span ini), bukan container banner:
             avatar overlap 40px di bawah banner harus bebas dari clipping. -->
        <span class="block h-full w-full overflow-hidden">
          <img v-if="preview.banner" :src="preview.banner" alt="" class="h-full w-full object-cover" />
          <!-- Keadaan kosong: petunjuk eksplisit agar area ini terbaca sebagai target klik -->
          <span v-else class="flex h-full flex-col items-center justify-center gap-2 text-[#666]">
            <ImageIcon :size="34" />
            <span class="text-xs font-semibold">Ketuk untuk menambahkan banner</span>
          </span>
        </span>
      </label>
      <input id="banner-file" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" class="sr-only" @change="pick($event, 'banner')" />

      <!-- Aksi banner: SATU label kamera (klik membuka picker yang sama).
           Diangkat ke atas tepi bawah (bottom-14) agar tidak pernah
           bertabrakan dengan avatar yang overlap di kiri bawah dan
           tidak tertutup oleh transisi apa pun. -->
      <div class="absolute bottom-14 right-3 flex items-center gap-2">
        <button
          v-if="preview.banner"
          type="button"
          class="grid h-9 w-9 place-items-center rounded-full bg-black/60 text-white backdrop-blur hover:bg-black/75"
          aria-label="Remove banner"
          @click="removeImage('banner')"
        >
          <Trash2 :size="16" />
        </button>
        <label
          for="banner-file"
          class="grid h-9 w-9 cursor-pointer place-items-center rounded-full bg-black/60 text-white backdrop-blur hover:bg-black/75"
          aria-label="Change banner"
        >
          <Camera :size="18" />
        </label>
      </div>

      <!-- Avatar: absolut, 96px, overlap 40px ke bawah banner (96px - 56px di dalam banner).
           Di luar aliran dokumen, jadi tidak menggeser apa pun di bawahnya. -->
      <div class="absolute bottom-[-40px] left-5 z-10 h-24 w-24">
        <label
          for="avatar-file"
          class="grid h-24 w-24 cursor-pointer place-items-center overflow-hidden rounded-full border-4 border-ink bg-[#3a3a3a] text-[#bbb]"
          aria-label="Change avatar"
        >
          <img v-if="preview.avatar" :src="preview.avatar" alt="" class="h-full w-full rounded-full object-cover" />
          <User v-else :size="34" />
        </label>
        <input id="avatar-file" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" class="sr-only" @change="pick($event, 'avatar')" />
        <span class="pointer-events-none absolute -bottom-1 -right-1 grid h-9 w-9 place-items-center rounded-full bg-brand text-white ring-2 ring-ink">
          <Camera :size="16" />
        </span>
      </div>
    </div>

    <!-- Baris nama/handle: dialirkan normal; padding kiri selebar avatar
         + jarak agar teks tidak pernah berada di bawah avatar absolut. -->
    <div class="flex items-end gap-4 px-5 pt-4">
      <div class="w-24 shrink-0" aria-hidden="true" />
      <div class="min-w-0 pb-1">
        <p class="truncate text-xl font-bold">{{ form.nickname || 'Nickname' }}</p>
        <p class="truncate text-xs text-muted">@{{ form.id }}</p>
      </div>
    </div>

    <div class="space-y-6 px-5 pb-8 pt-5">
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

    <!-- Crop sebelum upload: avatar 1:1, banner 3:1 -->
    <AppSheet v-model="cropOpen" :title="cropTitle">
      <ImageCropper
        v-if="cropOpen && cropSrc"
        :src="cropSrc"
        :source-type="cropSourceType"
        :aspect="cropAspect"
        :title="cropTitle"
        @confirm="onCropConfirm"
        @cancel="onCropCancel"
      />
    </AppSheet>
  </div>
</template>
