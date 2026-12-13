<script setup lang="ts">
// Cropper gambar sebelum upload: pengguna memilih area crop dengan
// drag + zoom (pinch/wheel/slider), lalu hasil dirender ke canvas dan
// dikembalikan sebagai File (JPEG/PNG sesuai sumber).
// Dipakai oleh semua titik upload: avatar profil (1:1), banner (3:1),
// avatar karakter (1:1), cover plot (3:4), avatar chat (1:1).

const props = withDefaults(defineProps<{
  /** Object URL file yang dipilih, atau URL gambar mana pun. */
  src: string
  /** Tipe MIME file asli (mis. 'image/png') — dipakai untuk format output.
   *  Object URL blob tidak punya ekstensi, jadi regex URL saja selalu JPEG. */
  sourceType?: string
  /** Rasio aspek area crop (lebar/tinggi): 1 avatar, 3 banner, 0.75 cover. */
  aspect?: number
  /** Ukuran output maks pada sisi panjang (px). */
  maxSize?: number
  title?: string
}>(), { aspect: 1, maxSize: 1024, title: 'Crop gambar' })

const emit = defineEmits<{
  confirm: [file: File]
  cancel: []
}>()

const stageRef = ref<HTMLElement>()
const imgRef = ref<HTMLImageElement>()
const loaded = ref(false)
const natural = ref({ w: 0, h: 0 })
const stageSize = ref({ w: 0, h: 0 })

// Transform gambar di dalam stage: scale terhadap ukuran natural,
// lalu offset titik tengah gambar relatif ke titik tengah stage.
const userScale = ref(1)
const offset = ref({ x: 0, y: 0 })

const stageAspect = computed(() => props.aspect)
const cropBox = computed(() => {
  const { w, h } = stageSize.value
  if (!w || !h) return { w: 0, h: 0, x: 0, y: 0 }
  const boxW = Math.min(w, h * stageAspect.value)
  const boxH = boxW / stageAspect.value
  return { w: boxW, h: boxH, x: (w - boxW) / 2, y: (h - boxH) / 2 }
})

const minScale = computed(() => {
  if (!natural.value.w || !cropBox.value.w) return 1
  // Skala minimum: gambar menutupi seluruh kotak crop.
  return Math.max(cropBox.value.w / natural.value.w, cropBox.value.h / natural.value.h)
})
const effectiveScale = computed(() => minScale.value * userScale.value)
const imgDisplay = computed(() => ({
  w: natural.value.w * effectiveScale.value,
  h: natural.value.h * effectiveScale.value,
}))
const imgLeft = computed(() => stageSize.value.w / 2 - imgDisplay.value.w / 2 + offset.value.x)
const imgTop = computed(() => stageSize.value.h / 2 - imgDisplay.value.h / 2 + offset.value.y)

function clampOffset() {
  const box = cropBox.value
  const imgW = imgDisplay.value.w
  const imgH = imgDisplay.value.h
  const centerX = stageSize.value.w / 2
  const centerY = stageSize.value.h / 2
  // Gambar harus selalu menutupi kotak crop: tepi gambar tidak boleh
  // melewati tepi kotak di sisi mana pun.
  const minX = box.x + box.w - (centerX + imgW / 2)
  const maxX = box.x - (centerX - imgW / 2)
  const minY = box.y + box.h - (centerY + imgH / 2)
  const maxY = box.y - (centerY - imgH / 2)
  offset.value.x = Math.min(Math.max(offset.value.x, Math.min(minX, maxX)), Math.max(minX, maxX) === Math.min(minX, maxX) ? minX : Math.max(minX, maxX))
  offset.value.y = Math.min(Math.max(offset.value.y, Math.min(minY, maxY)), Math.max(minY, maxY) === Math.min(minY, maxY) ? minY : Math.max(minY, maxY))
}

function reset() {
  userScale.value = 1
  offset.value = { x: 0, y: 0 }
}

function onLoad() {
  const img = imgRef.value
  if (!img) return
  natural.value = { w: img.naturalWidth, h: img.naturalHeight }
  loaded.value = true
  reset()
}

function measureStage() {
  const el = stageRef.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  stageSize.value = { w: rect.width, h: rect.height }
  clampOffset()
}

onMounted(() => {
  measureStage()
  window.addEventListener('resize', measureStage)
})
onBeforeUnmount(() => window.removeEventListener('resize', measureStage))
watch(() => props.src, () => { loaded.value = false; reset() })

// --- Drag (mouse + sentuh) ---
const dragging = ref(false)
const lastPointer = ref({ x: 0, y: 0 })

function onPointerDown(e: PointerEvent) {
  dragging.value = true
  lastPointer.value = { x: e.clientX, y: e.clientY }
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}
function onPointerMove(e: PointerEvent) {
  if (!dragging.value) return
  offset.value = {
    x: offset.value.x + (e.clientX - lastPointer.value.x),
    y: offset.value.y + (e.clientY - lastPointer.value.y),
  }
  lastPointer.value = { x: e.clientX, y: e.clientY }
  clampOffset()
}
function onPointerUp() { dragging.value = false }

// --- Pinch / wheel zoom terpusat pada kotak crop ---
const pinchDist = ref(0)
function touchDistance(a: Touch, b: Touch) {
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
}
function onTouchStart(e: TouchEvent) {
  if (e.touches.length === 2) pinchDist.value = touchDistance(e.touches[0], e.touches[1])
}
function onTouchMove(e: TouchEvent) {
  if (e.touches.length === 2 && pinchDist.value > 0) {
    e.preventDefault()
    const next = touchDistance(e.touches[0], e.touches[1])
    userScale.value = clampZoom(userScale.value * (next / pinchDist.value))
    pinchDist.value = next
    clampOffset()
  }
}
function onWheel(e: WheelEvent) {
  e.preventDefault()
  const factor = e.deltaY < 0 ? 1.08 : 1 / 1.08
  userScale.value = clampZoom(userScale.value * factor)
  clampOffset()
}
function clampZoom(v: number) {
  return Math.min(Math.max(v, 1), 8)
}

function zoomBy(factor: number) {
  userScale.value = clampZoom(userScale.value * factor)
  clampOffset()
}

// --- Render hasil crop ke canvas ---
async function confirmCrop() {
  const img = imgRef.value
  if (!img || !natural.value.w) return
  const box = cropBox.value
  const scale = effectiveScale.value
  if (!scale) return

  // Posisi kotak crop dalam koordinat gambar natural:
  // asal gambar di stage = (imgLeft, imgTop); bagi selisih dengan skala.
  const srcX = (box.x - imgLeft.value) / scale
  const srcY = (box.y - imgTop.value) / scale
  const srcW = box.w / scale
  const srcH = box.h / scale

  const outW = Math.min(props.maxSize, Math.round(srcW))
  const outH = Math.round(outW / props.aspect)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, outW)
  canvas.height = Math.max(1, outH)
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, canvas.width, canvas.height)

  // Format dari tipe file ASLI bila diberikan; fallback regex ekstensi
  // hanya bila src adalah URL biasa (bukan blob).
  const isPng = props.sourceType
    ? props.sourceType === 'image/png'
    : /\.png($|\?)/i.test(props.src)
  const mime = isPng ? 'image/png' : 'image/jpeg'
  const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, mime, 0.92))
  if (!blob) return
  const ext = isPng ? 'png' : 'jpg'
  const base = (props.src.split('/').pop() || 'image').replace(/\.[^.]+$/, '') || 'image'
  emit('confirm', new File([blob], `${base}-crop.${ext}`, { type: mime }))
}
</script>

<template>
  <div>
    <div class="mb-3 flex items-center justify-between">
      <h3 class="text-base font-bold">{{ title }}</h3>
      <button type="button" class="text-xs text-muted" @click="emit('cancel')">Batal</button>
    </div>

    <div
      ref="stageRef"
      class="relative h-[340px] touch-none select-none overflow-hidden rounded-2xl bg-black/60"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
      @touchstart="onTouchStart"
      @touchmove="onTouchMove"
      @wheel="onWheel"
    >
      <img
        v-if="src"
        ref="imgRef"
        :src="src"
        alt=""
        draggable="false"
        class="absolute max-w-none"
        :style="{ left: `${imgLeft}px`, top: `${imgTop}px`, width: `${imgDisplay.w}px`, height: `${imgDisplay.h}px` }"
        @load="onLoad"
      />
      <!-- kotak crop: tepi terang + grid sepertiga -->
      <div
        class="pointer-events-none absolute border-2 border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.55)]"
        :style="{ left: `${cropBox.x}px`, top: `${cropBox.y}px`, width: `${cropBox.w}px`, height: `${cropBox.h}px`, borderRadius: aspect >= 0.99 && aspect <= 1.01 ? '9999px' : '12px' }"
      >
        <span class="absolute left-1/3 top-0 h-full w-px bg-white/40" />
        <span class="absolute left-2/3 top-0 h-full w-px bg-white/40" />
        <span class="absolute left-0 top-1/3 h-px w-full bg-white/40" />
        <span class="absolute left-0 top-2/3 h-px w-full bg-white/40" />
      </div>
      <p v-if="!loaded" class="absolute inset-x-0 bottom-3 text-center text-[11px] text-muted">Memuat gambar…</p>
    </div>

    <div class="mt-3 flex items-center gap-2">
      <button type="button" class="icon-btn" aria-label="Perkecil" @click="zoomBy(1 / 1.25)"><span class="text-lg leading-none">−</span></button>
      <input
        v-model.number="userScale"
        type="range"
        min="1"
        max="8"
        step="0.01"
        class="min-w-0 flex-1 accent-brand"
        aria-label="Zoom"
        @input="clampOffset"
      />
      <button type="button" class="icon-btn" aria-label="Perbesar" @click="zoomBy(1.25)"><span class="text-lg leading-none">+</span></button>
      <button type="button" class="rounded-lg border border-line px-3 py-2 text-xs font-semibold" @click="reset">Reset</button>
    </div>
    <p class="mt-1 text-center text-[11px] text-muted">Seret untuk menggeser · cubit / gulir untuk zoom</p>

    <button
      type="button"
      class="mt-3 w-full rounded-xl bg-brand py-3 text-sm font-bold text-white disabled:opacity-50"
      :disabled="!loaded"
      @click="confirmCrop"
    >
      Pakai gambar ini
    </button>
  </div>
</template>
