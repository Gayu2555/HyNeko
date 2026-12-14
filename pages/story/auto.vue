<script setup lang="ts">
definePageMeta({ middleware: ['auth'], auth: true })
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  ChevronLeft, ChevronRight, RefreshCw, Check, Plus, Trash2,
  Wand2, BookOpen, ShieldCheck, Layers, SkipForward,
  RotateCcw, Save, X, Loader2, AlertTriangle,
} from 'lucide-vue-next'

const { loadProfile } = useProfileBackend()
const {
  state, restored, loading, busyLabel, error, notice, retryAction, progress, isStale,
  retryLast, clearError, bindArchitectDraftIdentity,
} = useStoryArchitect()
const {
  stages, currentStage, currentMeta, currentIndex, isCreation, st,
  showDecisions, combineSelection, castTab, bibleNetworkOpen, bibleCastTab,
  saving, openingGenerating, aiReady,
  currentFields, groupedFields, visibleSuggestions,
  bibleFields, bibleTopFields, bibleBottomFields, bibleChars,
  customText, castAddLabel,
  editBibleNetwork, onBibleNetworkTouch, maybeAutoSuggest,
  fieldText, onFieldInput, isCombining, toggleCombine,
  accept, combineSelected, addToCast, ignoreSuggestion,
  regenerate, generateEnsemble, useCustom, skipCurrent, goNext,
  exitWizard, discardDraft, reviewStage, doReview,
  doGenerateBible, fallbackBible, bibleText, updateBibleChar, onBibleInput,
  plotValue, onPlotInput, slugify, castName,
  generateFirstMessage, saveStoryBible, stageSummary, stageDecision,
} = useStoryAutoWizard()

const elapsed = ref(0)
let elapsedTimer: ReturnType<typeof setInterval> | null = null

watch(loading, (value) => {
  if (elapsedTimer) {
    clearInterval(elapsedTimer)
    elapsedTimer = null
  }
  elapsed.value = 0
  if (!value) return
  elapsedTimer = setInterval(() => { elapsed.value += 1 }, 1000)
}, { immediate: true })

onBeforeUnmount(() => {
  if (elapsedTimer) clearInterval(elapsedTimer)
})

onMounted(async () => {
  const profile = await loadProfile()
  // Draft per-user: baca/tulis localStorage di bawah identitas profil aktif.
  bindArchitectDraftIdentity(profile?.id || profile?.nickname)
  const { listApiKeys, opts } = useApi()
  let canAuto = Boolean(opts.apiKey || opts.customUrl)
  if (!canAuto) {
    try {
      const keys = await listApiKeys()
      canAuto = keys.some((key: any) => key.provider === opts.provider)
    } catch { /* DB belum siap / key belum ada */ }
  }
  aiReady.value = canAuto
  if (canAuto) maybeAutoSuggest()
})
</script>
<template>
  <div class="min-h-full pb-4">
    <div v-if="loading" class="fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-brand/20">
      <div class="h-full w-2/5 animate-pulse bg-brand" />
    </div>
    <header class="sticky top-0 z-20 flex items-center gap-2 border-b border-line bg-ink/95 px-3 py-3 backdrop-blur">
      <button class="icon-btn text-white" aria-label="Back" @click="exitWizard"><ChevronLeft :size="24" /></button>
      <div class="min-w-0 flex-1">
        <h1 class="truncate text-base font-bold">Auto Create Plot</h1>
        <p class="truncate text-[10px] text-muted">Step {{ currentIndex + 1 }}/{{ stages.length }} Â· {{ currentMeta.title }}</p>
      </div>
      <Loader2 v-if="loading" :size="18" class="shrink-0 animate-spin text-brand-soft" />
      <button class="icon-btn" aria-label="Review decisions" @click="showDecisions = true"><Layers :size="20" /></button>
      <button class="icon-btn" aria-label="Reset draft" @click="discardDraft"><RotateCcw :size="19" /></button>
    </header>

    <div class="mx-auto max-w-[720px] space-y-4 p-4">
      <div class="rounded-2xl bg-card p-3">
        <div class="mb-2 flex items-center justify-between text-[11px] text-muted">
          <span>{{ progress.done }}/{{ progress.total }} stage terisi</span>
          <span>{{ progress.percent }}%</span>
        </div>
        <div class="h-1.5 overflow-hidden rounded-full bg-panel">
          <div class="h-full rounded-full bg-brand transition-all" :style="{ width: `${progress.percent}%` }" />
        </div>
        <div class="mt-3 flex gap-1.5 overflow-x-auto pb-1">
          <button
            v-for="(stage, index) in stages"
            :key="stage.id"
            class="flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11px] transition-colors"
            :class="currentStage === stage.id ? 'bg-brand text-white' : isFilled(stage.id) ? 'bg-panel text-white' : 'bg-panel text-muted'"
            @click="goToStage(stage.id)"
          >
            <span class="grid h-4 w-4 place-items-center rounded-full bg-black/20 text-[9px]">{{ index + 1 }}</span>
            <span>{{ stage.title }}</span>
            <span v-if="isStale(stage.id)" class="h-1.5 w-1.5 rounded-full bg-amber-400" />
            <Check v-else-if="isFilled(stage.id)" :size="11" class="text-emerald-400" />
          </button>
        </div>
      </div>

      <p v-if="restored" class="rounded-xl border border-emerald-800 bg-emerald-900/20 px-3 py-2 text-xs text-emerald-300">
        Draft sebelumnya dipulihkan otomatis.
      </p>
      <div v-if="loading" class="rounded-xl border border-brand/40 bg-brand/10 px-3 py-3">
        <div class="flex items-center gap-2 text-xs font-semibold">
          <Loader2 :size="15" class="animate-spin" /> {{ busyLabel || 'AI sedang bekerjaâ€¦' }}
          <span class="ml-auto shrink-0 text-[10px] font-normal text-muted">{{ elapsed }}s</span>
        </div>
        <p class="mt-1 text-[11px] text-muted">Proses ini bisa memakan beberapa detik. Jangan tutup halaman.</p>
        <p v-if="elapsed >= 45" class="mt-1 text-[11px] text-amber-300">Masih memproses. Jika terlalu lama, cek provider/model di Model Settings, atau gunakan â€œSusun dari data lokalâ€.</p>
      </div>
      <div v-else-if="error" class="rounded-xl border border-red-700 bg-red-900/30 p-3">
        <div class="flex items-start gap-2">
          <AlertTriangle :size="16" class="mt-0.5 shrink-0 text-red-300" />
          <div class="min-w-0 flex-1">
            <p class="text-xs font-bold text-red-200">AI gagal memproses</p>
            <p class="mt-1 break-words text-[11px] text-red-300">{{ error }}</p>
            <div class="mt-2 flex flex-wrap gap-2">
              <button class="flex items-center gap-1.5 rounded-lg border border-red-700 px-2.5 py-1.5 text-[11px] font-semibold text-red-200 disabled:opacity-40" :disabled="loading || !retryAction" @click="retryLast">
                <RefreshCw :size="13" /> Coba lagi
              </button>
              <button v-if="currentStage === 'review'" class="rounded-lg border border-line px-2.5 py-1.5 text-[11px] text-muted" @click="goToStage('bible')">Lewati review</button>
              <button v-if="currentStage === 'bible' && !state.bible" class="rounded-lg border border-line px-2.5 py-1.5 text-[11px] text-muted" @click="fallbackBible">Susun dari data lokal</button>
              <button class="rounded-lg px-2.5 py-1.5 text-[11px] text-muted" @click="clearError">Tutup</button>
            </div>
          </div>
        </div>
      </div>
      <p v-if="notice" class="rounded-xl border border-amber-700 bg-amber-900/20 px-3 py-2 text-xs text-amber-200">{{ notice }}</p>

      <template v-if="isCreation">
        <section class="rounded-2xl bg-card p-4">
          <p class="text-[10px] uppercase tracking-wide text-brand-soft">{{ currentMeta.title }}</p>
          <p class="mt-1 text-sm text-muted">{{ currentMeta.subtitle }}</p>
          <p v-if="st.skipped" class="mt-2 text-xs text-amber-300">Stage ini dilewati. Kamu bisa mengisinya nanti.</p>
        </section>

        <section v-if="isStale(currentStage)" class="rounded-2xl border border-amber-700 bg-amber-900/20 p-4 text-xs text-amber-200">
          <p class="font-semibold">Stage sebelumnya berubah.</p>
          <p class="mt-1 text-amber-200/80">Keputusan di stage ini mungkin perlu ditinjau ulang. Kamu bisa edit manual atau minta saran baru.</p>
          <button class="mt-2 rounded-lg border border-amber-600 px-3 py-1.5 font-semibold" @click="regenerate">Regenerate saran</button>
        </section>

        <section class="space-y-2">
          <div class="flex items-center justify-between">
            <div>
              <p class="text-sm font-bold">Saran AI</p>
              <p class="text-[11px] text-muted">Pilih satu, gabungkan, atau tulis arahmu sendiri.</p>
            </div>
            <button class="flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-xs font-semibold disabled:opacity-50" :disabled="loading" @click="regenerate">
              <Loader2 v-if="loading" :size="14" class="animate-spin" />
              <RefreshCw v-else :size="14" />
              {{ loading ? 'Memprosesâ€¦' : 'Regenerate' }}
            </button>
            <button v-if="currentStage === 'characters'" class="flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-xs font-semibold disabled:opacity-50" :disabled="loading" @click="generateEnsemble">
              <Layers :size="14" /> Ensemble
            </button>
          </div>

          <div v-if="loading && !visibleSuggestions.length" class="space-y-2">
            <p class="text-[11px] text-muted">{{ busyLabel || 'Menyusun saranâ€¦' }}</p>
            <div v-for="n in 3" :key="n" class="h-28 animate-pulse rounded-2xl bg-card" />
          </div>

          <p v-else-if="!visibleSuggestions.length" class="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-xs text-muted">
            Belum ada saran. Klik Regenerate atau tulis arahan custom di bawah.
          </p>

          <article
            v-for="suggestion in visibleSuggestions"
            :key="suggestion.id"
            class="rounded-2xl border p-4 transition-colors"
            :class="st.acceptedId === suggestion.id ? 'border-brand bg-brand/10' : 'border-line bg-card'"
          >
            <div class="flex items-start gap-3">
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-2">
                  <h3 class="text-sm font-bold">{{ suggestion.title }}</h3>
                  <span v-if="st.acceptedId === suggestion.id" class="rounded-full bg-brand px-2 py-0.5 text-[9px] font-bold">DIPILIH</span>
                </div>
                <p class="mt-1 text-xs text-muted">{{ suggestion.description }}</p>
                <div v-if="suggestion.why" class="mt-2 rounded-lg bg-panel px-3 py-2">
                  <p class="text-[9px] uppercase tracking-wide text-muted">Kenapa cocok</p>
                  <p class="mt-0.5 text-[11px] text-white/80">{{ suggestion.why }}</p>
                </div>
                <div v-if="suggestion.implications" class="mt-1 rounded-lg bg-panel px-3 py-2">
                  <p class="text-[9px] uppercase tracking-wide text-muted">Implikasi</p>
                  <p class="mt-0.5 text-[11px] text-white/80">{{ suggestion.implications }}</p>
                </div>
                <p v-if="suggestion.hasPayload === false" class="mt-2 text-[10px] text-amber-300">Saran tanpa detail data â€” regenerate atau tulis arahan custom.</p>
              </div>
              <button class="icon-btn shrink-0" aria-label="Ignore suggestion" @click="ignoreSuggestion(suggestion.id)"><X :size="16" /></button>
            </div>
            <div class="mt-3 flex flex-wrap gap-2">
              <button v-if="currentStage === 'characters'" class="flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-xs font-semibold disabled:opacity-40" :disabled="suggestion.hasPayload === false" @click="addToCast(suggestion)">
                <Plus :size="14" /> {{ castAddLabel }}
              </button>
              <button v-else class="flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-xs font-semibold disabled:opacity-40" :disabled="suggestion.hasPayload === false" @click="accept(suggestion)">
                <Check :size="14" /> Pakai
              </button>
              <button v-if="currentStage !== 'characters'" class="flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-xs font-semibold disabled:opacity-40" :disabled="suggestion.hasPayload === false" @click="accept(suggestion, true)">
                <Wand2 :size="14" /> Pakai &amp; edit
              </button>
              <button
                class="flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold"
                :class="isCombining(suggestion.id) ? 'border-brand bg-brand/10 text-white' : 'border-line text-muted'"
                @click="toggleCombine(suggestion.id)"
              >
                <Plus :size="14" /> {{ isCombining(suggestion.id) ? 'Terpilih' : 'Gabung' }}
              </button>
            </div>
          </article>

          <button
            v-if="combineSelection.length >= 2"
            class="flex w-full items-center justify-center gap-2 rounded-xl border border-brand bg-brand/10 py-2.5 text-xs font-semibold"
            @click="combineSelected"
          >
            <Layers :size="15" /> Gabungkan {{ combineSelection.length }} saran
          </button>
        </section>

        <section class="rounded-2xl bg-card p-4">
          <p class="text-sm font-bold">Arahmu sendiri</p>
          <p class="mt-1 text-[11px] text-muted">Tulis apa yang kamu mau. AI akan menafsirkan dan mengisi stage ini.</p>
          <textarea
            v-model="customText"
            rows="3"
            placeholder="Contoh: Fokus ke konflik keluarga, tapi tetap ada misteri pelabuhan..."
            class="mt-2 w-full resize-none rounded-xl border border-line bg-panel px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-brand"
          />
          <button
            class="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-line py-2.5 text-xs font-semibold disabled:opacity-50"
            :disabled="loading || !st.custom.trim()"
            @click="useCustom"
          >
            <Loader2 v-if="loading" :size="15" class="animate-spin" />
            <Wand2 v-else :size="15" />
            {{ loading ? (busyLabel || 'Memprosesâ€¦') : 'Minta AI pakai arahan ini' }}
          </button>
        </section>

        <section id="stage-editor" class="rounded-2xl bg-card p-4">
          <div class="flex items-center justify-between">
            <p class="text-sm font-bold">Keputusan stage ini</p>
            <span class="text-[10px] text-muted">{{ stageDecision(currentStage) }}</span>
          </div>

          <CastNetworkEditor
            v-if="currentStage === 'characters'"
            v-model:tab="castTab"
            :data="st.data"
            class="mt-3"
            @touch="touch('characters')"
          />

          <template v-else>
            <div v-for="group in groupedFields" :key="group.name || 'main'" class="mt-3">
              <p v-if="group.name" class="mb-2 text-[11px] font-bold uppercase tracking-wide text-brand-soft">{{ group.name }}</p>
              <div class="space-y-3">
                <label v-for="field in group.fields" :key="field.key" class="block">
                  <span class="mb-1 block text-[11px] font-semibold text-white/80">{{ field.label }}</span>
                  <textarea
                    v-if="field.type === 'textarea' || field.type === 'list'"
                    :rows="field.rows || 3"
                    :value="fieldText(st.data, field)"
                    :placeholder="field.placeholder"
                    class="w-full resize-none rounded-xl border border-line bg-panel px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-brand"
                    @input="onFieldInput(currentStage, field, $event)"
                  />
                  <input
                    v-else
                    :value="fieldText(st.data, field)"
                    :placeholder="field.placeholder"
                    class="w-full rounded-xl border border-line bg-panel px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-brand"
                    @input="onFieldInput(currentStage, field, $event)"
                  />
                </label>
              </div>
            </div>
            <p v-if="!groupedFields.length" class="mt-2 text-xs text-muted">Belum ada field untuk stage ini.</p>
          </template>
        </section>

        <div class="sticky bottom-0 z-20 -mx-4 flex items-center gap-2 border-t border-line bg-ink/95 px-4 py-3 backdrop-blur">
          <button class="flex items-center gap-1.5 rounded-xl border border-line px-3 py-2.5 text-xs font-semibold disabled:opacity-40" :disabled="currentIndex === 0" @click="prevStage">
            <ChevronLeft :size="15" /> Back
          </button>
          <button class="flex items-center gap-1.5 rounded-xl border border-line px-3 py-2.5 text-xs font-semibold text-muted" @click="skipCurrent">
            <SkipForward :size="14" /> Skip
          </button>
          <button class="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand py-2.5 text-sm font-bold" @click="goNext">
            {{ currentStage === 'plot' ? 'Review konsistensi' : 'Continue' }} <ChevronRight :size="16" />
          </button>
        </div>
      </template>

      <template v-else-if="currentStage === 'review'">
        <section class="rounded-2xl bg-card p-4">
          <p class="text-[10px] uppercase tracking-wide text-brand-soft">Sebelum finalisasi</p>
          <h2 class="mt-1 text-lg font-bold">Consistency Review</h2>
          <p class="mt-1 text-sm text-muted">AI memeriksa kontradiksi, motivasi karakter, sejarah, plot hole, dan keselarasan opening. AI hanya memberi rekomendasi; kamu yang memutuskan.</p>
          <button class="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-brand py-2.5 text-sm font-bold disabled:opacity-50" :disabled="loading" @click="doReview">
            <Loader2 v-if="loading" :size="16" class="animate-spin" />
            <ShieldCheck v-else :size="16" />
            {{ loading ? (busyLabel || 'Memeriksaâ€¦') : state.review ? 'Review ulang' : 'Jalankan review' }}
          </button>
          <button class="mt-2 w-full rounded-xl border border-line py-2 text-[11px] text-muted" @click="goToStage('bible')">Lewati review dan lanjut</button>
        </section>

        <section v-if="state.review" class="space-y-3">
          <div class="rounded-2xl border border-line bg-card p-4">
            <p class="text-xs font-bold">Ringkasan</p>
            <p class="mt-1 text-sm text-muted">{{ state.review.summary || 'Tidak ada ringkasan.' }}</p>
            <p class="mt-2 text-[11px] text-muted">{{ state.review.issues.length }} temuan</p>
          </div>
          <div v-if="!state.review.issues.length" class="rounded-2xl border border-emerald-800 bg-emerald-900/20 p-4 text-sm text-emerald-300">
            Tidak ada masalah besar yang ditemukan.
          </div>
          <article v-for="(issue, index) in state.review.issues" :key="index" class="rounded-2xl border border-line bg-card p-4">
            <div class="flex items-center gap-2">
              <span
                class="rounded-full px-2 py-0.5 text-[9px] font-bold uppercase"
                :class="issue.severity === 'high' ? 'bg-red-900/50 text-red-300' : issue.severity === 'low' ? 'bg-emerald-900/40 text-emerald-300' : 'bg-amber-900/40 text-amber-300'"
              >{{ issue.severity }}</span>
              <span class="text-[10px] text-muted">{{ issue.stage }}</span>
            </div>
            <p class="mt-2 text-sm">{{ issue.problem }}</p>
            <p v-if="issue.recommendation" class="mt-2 rounded-lg bg-panel px-3 py-2 text-xs text-white/80">Saran: {{ issue.recommendation }}</p>
            <button class="mt-2 rounded-lg border border-line px-3 py-1.5 text-[11px] font-semibold" @click="reviewStage(issue)">Tinjau stage ini</button>
          </article>
        </section>

        <div class="sticky bottom-0 z-20 -mx-4 flex items-center gap-2 border-t border-line bg-ink/95 px-4 py-3 backdrop-blur">
          <button class="flex items-center gap-1.5 rounded-xl border border-line px-3 py-2.5 text-xs font-semibold" @click="prevStage"><ChevronLeft :size="15" /> Back</button>
          <button class="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand py-2.5 text-sm font-bold" @click="goToStage('bible')">
            Lanjut ke Story Bible <ChevronRight :size="16" />
          </button>
        </div>
      </template>

      <template v-else>
        <section class="rounded-2xl bg-card p-4">
          <p class="text-[10px] uppercase tracking-wide text-brand-soft">Finalisasi</p>
          <h2 class="mt-1 text-lg font-bold">Story Bible</h2>
          <p class="mt-1 text-sm text-muted">Fondasi lengkap untuk sesi roleplay. Kamu bisa mengedit semua bagian sebelum menyimpannya sebagai plot.</p>
          <button class="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-brand py-2.5 text-sm font-bold disabled:opacity-50" :disabled="loading" @click="doGenerateBible">
            <Loader2 v-if="loading" :size="16" class="animate-spin" />
            <BookOpen v-else :size="16" />
            {{ loading ? (busyLabel || 'Menyusunâ€¦') : state.bible ? 'Generate ulang Story Bible' : 'Generate Story Bible' }}
          </button>
          <button class="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-line py-2 text-[11px] text-muted disabled:opacity-50" :disabled="loading || openingGenerating || !state.plot" @click="generateFirstMessage">
            {{ openingGenerating ? 'Menulis first messageâ€¦' : 'Generate first message (narasi + karakter)' }}
          </button>
          <button v-if="!state.bible" class="mt-2 w-full rounded-xl border border-line py-2 text-[11px] text-muted disabled:opacity-50" :disabled="loading" @click="fallbackBible">
            Susun dari data lokal tanpa AI
          </button>
        </section>

        <p v-if="!state.bible" class="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-xs text-muted">
          Belum ada Story Bible. Jalankan review konsistensi lalu generate di sini.
        </p>

        <template v-else>
          <p v-if="isStale('bible')" class="rounded-2xl border border-amber-700 bg-amber-900/20 p-3 text-xs text-amber-200">
            Ada stage yang berubah setelah Story Bible dibuat. Generate ulang atau edit manual agar konsisten.
          </p>

          <section v-for="field in bibleTopFields" :key="field.key" class="rounded-2xl bg-card p-4">
            <p class="text-xs font-bold">{{ field.label }}</p>
            <textarea
              v-if="field.type === 'list'"
              :rows="field.rows || 4"
              :value="bibleText(field)"
              class="mt-2 w-full resize-none rounded-xl border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-brand"
              @input="onBibleInput(field, $event)"
            />
            <textarea
              v-else
              :rows="field.rows || 3"
              :value="bibleText(field)"
              class="mt-2 w-full resize-none rounded-xl border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-brand"
              @input="onBibleInput(field, $event)"
            />
          </section>

          <section class="rounded-2xl bg-card p-4">
            <div class="flex items-center justify-between">
              <p class="text-xs font-bold">5. Character database</p>
              <div class="flex items-center gap-2">
                <button class="text-[11px] text-brand-soft" @click="editBibleNetwork('characters')">Edit network</button>
                <button class="flex items-center gap-1 text-[11px] text-brand-soft" @click="addBibleCharacter"><Plus :size="13" /> Tambah</button>
              </div>
            </div>
            <div v-for="(character, index) in bibleChars" :key="index" class="mt-3 rounded-xl bg-panel p-3">
              <div class="flex items-center justify-between">
                <p class="text-[11px] font-bold">Karakter {{ index + 1 }}</p>
                <button class="text-[11px] text-muted" @click="removeBibleCharacter(index)"><Trash2 :size="13" /></button>
              </div>
              <div class="mt-2 grid grid-cols-2 gap-2">
                <input :value="character.name" placeholder="Nama" class="rounded-lg border border-line bg-card px-2.5 py-2 text-xs outline-none focus:border-brand" @input="updateBibleChar(index, 'name', $event)" />
                <input :value="character.role" placeholder="Role" class="rounded-lg border border-line bg-card px-2.5 py-2 text-xs outline-none focus:border-brand" @input="updateBibleChar(index, 'role', $event)" />
                <input :value="character.status" placeholder="Status" class="col-span-2 rounded-lg border border-line bg-card px-2.5 py-2 text-xs outline-none focus:border-brand" @input="updateBibleChar(index, 'status', $event)" />
              </div>
              <textarea :value="character.description" rows="6" placeholder="Personality, motivasi, tujuan, rahasia, cara bicara, pengetahuan..." class="mt-2 w-full resize-none rounded-lg border border-line bg-card px-2.5 py-2 text-xs outline-none focus:border-brand" @input="updateBibleChar(index, 'description', $event)" />
            </div>
          </section>

          <section class="rounded-2xl bg-card p-4">
            <div class="flex items-center justify-between">
              <p class="text-xs font-bold">6. Character relationships</p>
              <button class="text-[11px] text-brand-soft" @click="editBibleNetwork('relationships')">Edit network</button>
            </div>
            <p v-if="!(state.bible.relationships || []).length" class="mt-2 text-xs text-muted">Belum ada relasi.</p>
            <div v-for="rel in state.bible.relationships || []" :key="rel.id" class="mt-2 rounded-xl bg-panel px-3 py-2">
              <p class="text-xs font-semibold">{{ castName(rel.sourceId) }} â†’ {{ castName(rel.targetId) }} <span class="text-muted">Â· {{ rel.type || 'connection' }}</span></p>
              <p class="mt-0.5 text-[11px] text-muted">{{ rel.status || 'current' }}<span v-if="rel.hiddenFeelings"> Â· hidden: {{ rel.hiddenFeelings }}</span></p>
            </div>
          </section>

          <section class="rounded-2xl bg-card p-4">
            <div class="flex items-center justify-between">
              <p class="text-xs font-bold">Factions</p>
              <button class="text-[11px] text-brand-soft" @click="editBibleNetwork('factions')">Edit network</button>
            </div>
            <p v-if="!(state.bible.factions || []).length" class="mt-2 text-xs text-muted">Belum ada faksi.</p>
            <div v-for="faction in state.bible.factions || []" :key="faction.id" class="mt-2 rounded-xl bg-panel px-3 py-2">
              <p class="text-xs font-semibold">{{ faction.name }}</p>
              <p class="mt-0.5 text-[11px] text-muted">{{ faction.objectives || faction.description || 'No objectives' }}</p>
              <p class="mt-0.5 text-[10px] text-muted">Members: {{ (faction.members || []).map(castName).join(', ') || 'â€”' }}</p>
            </div>
          </section>

          <section class="rounded-2xl bg-card p-4">
            <div class="flex items-center justify-between">
              <p class="text-xs font-bold">Scenes</p>
              <button class="text-[11px] text-brand-soft" @click="editBibleNetwork('scenes')">Edit network</button>
            </div>
            <p v-if="!(state.bible.scenes || []).length" class="mt-2 text-xs text-muted">Belum ada scene blueprint.</p>
            <div v-for="scene in state.bible.scenes || []" :key="scene.id" class="mt-2 rounded-xl bg-panel px-3 py-2">
              <p class="text-xs font-semibold">{{ scene.title }} <span class="text-muted">Â· {{ scene.location || 'unknown location' }}</span></p>
              <p class="mt-0.5 text-[11px] text-muted">Present: {{ (scene.presentIds || []).map(castName).join(', ') || 'â€”' }}</p>
            </div>
          </section>

          <section id="bible-network" v-if="bibleNetworkOpen && state.bible" class="rounded-2xl bg-card p-4">
            <div class="flex items-center justify-between">
              <p class="text-xs font-bold">Cast network (Story Bible)</p>
              <button class="text-[11px] text-muted" @click="bibleNetworkOpen = false">Tutup</button>
            </div>
            <p class="mt-1 text-[11px] text-muted">Edit di sini langsung masuk ke Story Bible yang akan disimpan.</p>
            <div class="mt-3">
              <CastNetworkEditor :data="state.bible" v-model:tab="bibleCastTab" @touch="onBibleNetworkTouch" />
            </div>
          </section>

          <section v-for="field in bibleBottomFields" :key="field.key" class="rounded-2xl bg-card p-4">
            <p class="text-xs font-bold">{{ field.label }}</p>
            <textarea
              v-if="field.type === 'list'"
              :rows="field.rows || 4"
              :value="bibleText(field)"
              class="mt-2 w-full resize-none rounded-xl border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-brand"
              @input="onBibleInput(field, $event)"
            />
            <textarea
              v-else
              :rows="field.rows || 3"
              :value="bibleText(field)"
              class="mt-2 w-full resize-none rounded-xl border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-brand"
              @input="onBibleInput(field, $event)"
            />
          </section>

          <section class="rounded-2xl bg-card p-4">
            <p class="text-xs font-bold">Plot document</p>
            <div class="mt-2 space-y-2">
              <input :value="plotValue('title')" placeholder="Title" class="w-full rounded-xl border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-brand" @input="onPlotInput('title', $event)" />
              <input :value="plotValue('setting')" placeholder="Setting / location" class="w-full rounded-xl border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-brand" @input="onPlotInput('setting', $event)" />
              <select :value="plotValue('category')" class="w-full rounded-xl border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-brand" @change="onPlotInput('category', $event)">
                <option value="Story Chat">Story Chat</option>
                <option value="Featured">Featured</option>
                <option value="Visual Novel">Visual Novel</option>
              </select>
              <input :value="plotValue('tags')" placeholder="Tags (comma separated)" class="w-full rounded-xl border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-brand" @input="onPlotInput('tags', $event)" />
              <textarea :value="plotValue('description')" rows="3" placeholder="Description" class="w-full resize-none rounded-xl border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-brand" @input="onPlotInput('description', $event)" />
              <textarea :value="plotValue('openingLine')" rows="2" placeholder="Opening line" class="w-full resize-none rounded-xl border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-brand" @input="onPlotInput('openingLine', $event)" />
              <textarea :value="plotValue('episode')" rows="4" placeholder="Opening scene / episode" class="w-full resize-none rounded-xl border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-brand" @input="onPlotInput('episode', $event)" />
              <textarea :value="plotValue('about')" rows="4" placeholder="About / world lore" class="w-full resize-none rounded-xl border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-brand" @input="onPlotInput('about', $event)" />
            </div>
          </section>

          <div class="sticky bottom-0 z-20 -mx-4 flex items-center gap-2 border-t border-line bg-ink/95 px-4 py-3 backdrop-blur">
            <button class="flex items-center gap-1.5 rounded-xl border border-line px-3 py-2.5 text-xs font-semibold" @click="prevStage"><ChevronLeft :size="15" /> Back</button>
            <button
              class="flex flex-1 items-center justify-center gap-2 rounded-xl bg-brand py-2.5 text-sm font-bold disabled:opacity-60"
              :disabled="saving"
              @click="saveStoryBible"
            >
              <Loader2 v-if="saving" :size="16" class="animate-spin" />
              <Save v-else :size="16" />
              {{ saving ? 'Menyimpan...' : 'Simpan sebagai Plot' }}
            </button>
          </div>
        </template>
      </template>
    </div>

    <div v-if="loading" class="fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-full bg-brand px-3 py-2 text-[11px] font-semibold text-white shadow-lg" role="status" aria-live="polite">
      <Loader2 :size="14" class="animate-spin" /> {{ busyLabel || 'Memprosesâ€¦' }} Â· {{ elapsed }}s
    </div>

    <AppSheet v-model="showDecisions" title="Keputusan sebelumnya">
      <div class="max-h-[60vh] space-y-2 overflow-y-auto">
        <button
          v-for="stage in stages"
          :key="stage.id"
          class="w-full rounded-xl border border-line bg-panel p-3 text-left"
          @click="goToStage(stage.id); showDecisions = false"
        >
          <div class="flex items-center justify-between gap-2">
            <p class="text-xs font-bold">{{ stage.title }}</p>
            <span class="shrink-0 text-[10px] text-muted">{{ stageDecision(stage.id) }}</span>
          </div>
          <p class="mt-1 line-clamp-2 text-[11px] text-muted">{{ stageSummary(stage.id) || 'Belum ada keputusan.' }}</p>
        </button>
      </div>
    </AppSheet>
  </div>
</template>