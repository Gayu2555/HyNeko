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
  retryLast, clearError, bindArchitectDraftIdentity, setField,
  prevStage, goToStage, addBibleCharacter, removeBibleCharacter,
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
        <p class="truncate text-[10px] text-muted">Langkah {{ currentIndex + 1 }} dari {{ stages.length }} · {{ currentMeta.title }}</p>
      </div>
      <Loader2 v-if="loading" :size="18" class="shrink-0 animate-spin text-brand-soft" />
      <button class="icon-btn" aria-label="Review decisions" @click="showDecisions = true"><Layers :size="20" /></button>
      <button class="icon-btn" aria-label="Reset draft" @click="discardDraft"><RotateCcw :size="19" /></button>
    </header>

    <div class="mx-auto max-w-[720px] space-y-3 p-4">
      <!-- Stepper ringkas: 4 titik + label pendek, satu baris. -->
      <nav class="flex items-start justify-between px-1" aria-label="Langkah wizard">
        <template v-for="(stage, index) in stages" :key="stage.id">
          <button
            class="flex w-16 flex-col items-center gap-1 text-center"
            :aria-current="currentStage === stage.id ? 'step' : undefined"
            @click="goToStage(stage.id)"
          >
            <span
              class="grid h-8 w-8 place-items-center rounded-full border text-[11px] font-bold transition-colors"
              :class="currentStage === stage.id
                ? 'border-brand bg-brand text-white'
                : isFilled(stage.id)
                  ? 'border-emerald-700 bg-emerald-900/40 text-emerald-300'
                  : 'border-line bg-panel text-muted'"
            >
              <Check v-if="isFilled(stage.id) && currentStage !== stage.id" :size="14" />
              <span v-else>{{ index + 1 }}</span>
            </span>
            <span
              class="text-[10px] leading-tight"
              :class="currentStage === stage.id ? 'font-bold text-white' : 'text-muted'"
            >{{ stage.title }}</span>
            <span v-if="isStale(stage.id)" class="h-1.5 w-1.5 rounded-full bg-amber-400" aria-label="Perlu ditinjau" />
          </button>
          <span v-if="index < stages.length - 1" class="mt-4 h-px flex-1 bg-line" aria-hidden="true" />
        </template>
      </nav>
      <div class="h-1 overflow-hidden rounded-full bg-panel">
        <div class="h-full rounded-full bg-brand transition-all" :style="{ width: `${progress.percent}%` }" />
      </div>

      <p v-if="restored" class="text-xs text-emerald-300">Draft sebelumnya dipulihkan otomatis.</p>

      <div v-if="loading" class="flex items-center gap-2 rounded-xl border border-brand/40 bg-brand/10 px-3 py-2.5 text-xs">
        <Loader2 :size="15" class="shrink-0 animate-spin" />
        <span class="min-w-0 flex-1 truncate font-semibold">{{ busyLabel || 'AI sedang bekerja…' }}</span>
        <span class="shrink-0 text-muted">{{ elapsed }}s</span>
      </div>
      <p v-if="loading && elapsed >= 45" class="text-[11px] text-amber-300">Masih memproses. Jika terlalu lama, cek provider/model di Model Settings, atau gunakan "Susun dari data lokal".</p>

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
              <button v-if="currentStage === 'bible' && !state.bible" class="rounded-lg border border-line px-2.5 py-1.5 text-[11px] text-muted" @click="fallbackBible">Susun dari data lokal</button>
              <button class="rounded-lg px-2.5 py-1.5 text-[11px] text-muted" @click="clearError">Tutup</button>
            </div>
          </div>
        </div>
      </div>
      <p v-if="notice" class="rounded-xl border border-amber-700 bg-amber-900/20 px-3 py-2 text-xs text-amber-200">{{ notice }}</p>

      <template v-if="isCreation">
        <section class="pt-1">
          <h2 class="text-lg font-bold">{{ currentMeta.title }}</h2>
          <p class="mt-0.5 text-sm text-muted">{{ currentMeta.subtitle }}</p>
          <p v-if="st.skipped" class="mt-1 text-xs text-amber-300">Langkah ini dilewati. Kamu bisa mengisinya nanti.</p>
        </section>

        <section v-if="isStale(currentStage)" class="rounded-xl border border-amber-700 bg-amber-900/20 p-3 text-xs text-amber-200">
          <p class="font-semibold">Langkah sebelumnya berubah.</p>
          <p class="mt-0.5 text-amber-200/80">Keputusan di langkah ini mungkin perlu ditinjau ulang.</p>
          <button class="mt-2 rounded-lg border border-amber-600 px-3 py-1.5 font-semibold" @click="regenerate">Minta saran baru</button>
        </section>

        <!-- Saran AI: kartu pilihan bersih, satu aksi utama per kartu. -->
        <section>
          <div class="flex items-center justify-between">
            <p class="text-sm font-bold">Pilih saran</p>
            <div class="flex items-center gap-1.5">
              <button v-if="currentStage === 'castplot'" class="flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-[11px] font-semibold disabled:opacity-50" :disabled="loading" @click="generateEnsemble">
                <Layers :size="13" /> Ensemble
              </button>
              <button class="flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-[11px] font-semibold disabled:opacity-50" :disabled="loading" @click="regenerate">
                <Loader2 v-if="loading" :size="13" class="animate-spin" />
                <RefreshCw v-else :size="13" />
                {{ loading ? 'Memproses…' : 'Saran baru' }}
              </button>
            </div>
          </div>

          <div v-if="loading && !visibleSuggestions.length" class="mt-2 space-y-2">
            <div v-for="n in 3" :key="n" class="h-24 animate-pulse rounded-2xl bg-card" />
          </div>

          <p v-else-if="!visibleSuggestions.length" class="mt-2 rounded-2xl border border-dashed border-line px-4 py-6 text-center text-xs text-muted">
            Belum ada saran. Klik "Saran baru" atau tulis arahmu di bawah.
          </p>

          <div class="mt-2 space-y-2">
            <article
              v-for="suggestion in visibleSuggestions"
              :key="suggestion.id"
              class="rounded-2xl border p-4 transition-colors"
              :class="st.acceptedId === suggestion.id ? 'border-brand bg-brand/10' : 'border-line bg-card'"
            >
              <div class="flex items-start gap-2">
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-2">
                    <h3 class="text-sm font-bold">{{ suggestion.title }}</h3>
                    <span v-if="st.acceptedId === suggestion.id" class="rounded-full bg-brand px-2 py-0.5 text-[9px] font-bold">DIPILIH</span>
                  </div>
                  <p v-if="suggestion.description" class="mt-1 text-xs leading-relaxed text-muted">{{ suggestion.description }}</p>
                  <p v-if="suggestion.why" class="mt-1.5 text-[11px] leading-relaxed text-white/70"><span class="font-semibold text-white/90">Kenapa:</span> {{ suggestion.why }}</p>
                  <p v-if="suggestion.implications" class="mt-0.5 text-[11px] leading-relaxed text-white/70"><span class="font-semibold text-white/90">Dampak:</span> {{ suggestion.implications }}</p>
                  <p v-if="suggestion.hasPayload === false" class="mt-1.5 text-[11px] text-amber-300">Saran tanpa detail — minta saran baru atau tulis arahanmu.</p>
                </div>
                <div class="flex shrink-0 items-center gap-1">
                  <button
                    class="grid h-8 w-8 place-items-center rounded-full border text-[11px] font-bold"
                    :class="isCombining(suggestion.id) ? 'border-brand bg-brand text-white' : 'border-line text-muted'"
                    :aria-label="isCombining(suggestion.id) ? 'Batalkan gabung' : 'Pilih untuk digabung'"
                    @click="toggleCombine(suggestion.id)"
                  >{{ isCombining(suggestion.id) ? '✓' : '+' }}</button>
                  <button class="icon-btn shrink-0" aria-label="Abaikan saran" @click="ignoreSuggestion(suggestion.id)"><X :size="15" /></button>
                </div>
              </div>
              <div class="mt-3 flex items-center gap-2">
                <button v-if="currentStage === 'castplot'" class="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand px-3 py-2.5 text-xs font-bold disabled:opacity-40" :disabled="suggestion.hasPayload === false" @click="addToCast(suggestion)">
                  <Plus :size="14" /> {{ castAddLabel }}
                </button>
                <template v-else>
                  <button class="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand px-3 py-2.5 text-xs font-bold disabled:opacity-40" :disabled="suggestion.hasPayload === false" @click="accept(suggestion)">
                    <Check :size="14" /> Pakai saran ini
                  </button>
                  <button class="rounded-xl border border-line px-3 py-2.5 text-xs font-semibold disabled:opacity-40" :disabled="suggestion.hasPayload === false" @click="accept(suggestion, true)">Edit</button>
                </template>
              </div>
            </article>
          </div>

          <button
            v-if="combineSelection.length >= 2"
            class="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-brand bg-brand/10 py-2.5 text-xs font-semibold"
            @click="combineSelected"
          >
            <Layers :size="15" /> Gabungkan {{ combineSelection.length }} saran
          </button>
        </section>

        <!-- Arah custom: input + satu tombol, tanpa kartu terpisah. -->
        <section class="rounded-2xl bg-card p-4">
          <p class="text-sm font-bold">Atau arahkan sendiri</p>
          <textarea
            v-model="customText"
            rows="2"
            placeholder="Contoh: Fokus ke konflik keluarga, tapi tetap ada misteri pelabuhan…"
            class="mt-2 w-full resize-none rounded-xl border border-line bg-panel px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-brand"
          />
          <button
            class="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-line py-2.5 text-xs font-semibold disabled:opacity-50"
            :disabled="loading || !st.custom.trim()"
            @click="useCustom"
          >
            <Loader2 v-if="loading" :size="15" class="animate-spin" />
            <Wand2 v-else :size="15" />
            {{ loading ? (busyLabel || 'Memproses…') : 'Minta AI pakai arahan ini' }}
          </button>
        </section>

        <!-- Editor manual: tertutup secara default, dibuka bila perlu. -->
        <details id="stage-editor" class="group rounded-2xl bg-card p-4" :open="Boolean(st.updatedAt && !st.suggestions.length)">
          <summary class="flex cursor-pointer list-none items-center justify-between">
            <span class="text-sm font-bold">Edit manual</span>
            <span class="text-[11px] text-muted">{{ stageDecision(currentStage) }}</span>
          </summary>

          <div class="mt-3">
            <CastNetworkEditor
              v-if="currentStage === 'castplot'"
              v-model:tab="castTab"
              :data="st.data"
              @touch="touch('castplot')"
            />
            <template v-if="currentStage === 'castplot'">
              <div class="mt-4 space-y-3">
                <p class="text-[11px] font-bold uppercase tracking-wide text-brand-soft">Plot</p>
                <label class="block">
                  <span class="mb-1 block text-[11px] font-semibold text-white/80">Narrative structure</span>
                  <input
                    :value="st.data.plotSetup?.structure || ''"
                    placeholder="Three-act, episodic, mystery loop..."
                    class="w-full rounded-xl border border-line bg-panel px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-brand"
                    @input="setField('castplot', 'plotSetup.structure', ($event.target as HTMLInputElement).value)"
                  />
                </label>
                <label class="block">
                  <span class="mb-1 block text-[11px] font-semibold text-white/80">Main story arc</span>
                  <textarea
                    :value="st.data.plotSetup?.mainArc || ''"
                    rows="4"
                    placeholder="The spine of the story from opening to resolution."
                    class="w-full resize-none rounded-xl border border-line bg-panel px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-brand"
                    @input="setField('castplot', 'plotSetup.mainArc', ($event.target as HTMLTextAreaElement).value)"
                  />
                </label>
                <label class="block">
                  <span class="mb-1 block text-[11px] font-semibold text-white/80">Plot details</span>
                  <textarea
                    :value="st.data.plotSetup?.details || ''"
                    rows="8"
                    placeholder="Tulis bebas: secondary arcs, major events, character arcs, conflicts, turning points, hooks, directions, ensemble/parallel storylines..."
                    class="w-full resize-none rounded-xl border border-line bg-panel px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-brand"
                    @input="setField('castplot', 'plotSetup.details', ($event.target as HTMLTextAreaElement).value)"
                  />
                </label>
              </div>
            </template>

            <template v-else>
              <div v-for="group in groupedFields" :key="group.name || 'main'" class="mt-1">
                <p v-if="group.name" class="mb-2 mt-3 text-[11px] font-bold uppercase tracking-wide text-brand-soft">{{ group.name }}</p>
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
              <p v-if="!groupedFields.length" class="mt-2 text-xs text-muted">Belum ada field untuk langkah ini.</p>
            </template>
          </div>
        </details>

        <div class="sticky bottom-0 z-20 -mx-4 flex items-center gap-2 border-t border-line bg-ink/95 px-4 py-3 backdrop-blur">
          <button class="flex items-center gap-1.5 rounded-xl border border-line px-3 py-2.5 text-xs font-semibold disabled:opacity-40" :disabled="currentIndex === 0" @click="prevStage">
            <ChevronLeft :size="15" /> Kembali
          </button>
          <button class="flex items-center gap-1.5 rounded-xl border border-line px-3 py-2.5 text-xs font-semibold text-muted" @click="skipCurrent">
            <SkipForward :size="14" /> Lewati
          </button>
          <button class="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand py-2.5 text-sm font-bold" @click="goNext">
            {{ currentStage === 'castplot' ? 'Ke Story Bible' : 'Lanjut' }} <ChevronRight :size="16" />
          </button>
        </div>
      </template>

      <template v-else>
        <section class="pt-1">
          <h2 class="text-lg font-bold">Story Bible</h2>
          <p class="mt-0.5 text-sm text-muted">Fondasi final untuk roleplay. Kamu bisa mengedit semua bagiannya sebelum disimpan.</p>
        </section>

        <div class="flex flex-wrap gap-2">
          <button class="flex flex-1 items-center justify-center gap-2 rounded-xl bg-brand px-3 py-2.5 text-sm font-bold disabled:opacity-50" :disabled="loading" @click="doGenerateBible">
            <Loader2 v-if="loading" :size="16" class="animate-spin" />
            <BookOpen v-else :size="16" />
            {{ loading ? (busyLabel || 'Menyusun…') : state.bible ? 'Generate ulang' : 'Generate Story Bible' }}
          </button>
          <button class="flex items-center justify-center gap-1.5 rounded-xl border border-line px-3 py-2 text-xs font-semibold disabled:opacity-50" :disabled="loading" @click="doReview">
            <Loader2 v-if="loading" :size="14" class="animate-spin" />
            <ShieldCheck v-else :size="14" />
            {{ state.review ? 'Review ulang' : 'Periksa konsistensi' }}
          </button>
        </div>
        <div class="flex gap-2">
          <button class="flex-1 rounded-xl border border-line py-2 text-[11px] text-muted disabled:opacity-50" :disabled="loading || openingGenerating || !state.plot" @click="generateFirstMessage">
            {{ openingGenerating ? 'Menulis first message…' : 'Generate first message' }}
          </button>
          <button v-if="!state.bible" class="flex-1 rounded-xl border border-line py-2 text-[11px] text-muted disabled:opacity-50" :disabled="loading" @click="fallbackBible">
            Susun dari data lokal
          </button>
        </div>

        <p v-if="!state.bible" class="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-xs text-muted">
          Belum ada Story Bible. Klik "Generate Story Bible" (atau "Susun dari data lokal") untuk membuat fondasi final di sini.
        </p>

        <section v-if="state.review" class="space-y-2">
          <div class="rounded-2xl border border-line bg-card p-4">
            <p class="text-xs font-bold">Hasil review konsistensi</p>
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
            <p v-if="issue.recommendation" class="mt-1 rounded-lg bg-panel px-3 py-2 text-xs text-white/80">Saran: {{ issue.recommendation }}</p>
            <button class="mt-2 rounded-lg border border-line px-3 py-1.5 text-[11px] font-semibold" @click="reviewStage(issue)">Tinjau langkah ini</button>
          </article>
        </section>

        <template v-else>
          <p v-if="isStale('bible')" class="rounded-2xl border border-amber-700 bg-amber-900/20 p-3 text-xs text-amber-200">
            Ada langkah yang berubah setelah Story Bible dibuat. Generate ulang atau edit manual agar konsisten.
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
              <p class="text-xs font-semibold">{{ castName(rel.sourceId) }} → {{ castName(rel.targetId) }} <span class="text-muted">· {{ rel.type || 'connection' }}</span></p>
              <p class="mt-0.5 text-[11px] text-muted">{{ rel.status || 'current' }}<span v-if="rel.hiddenFeelings"> · hidden: {{ rel.hiddenFeelings }}</span></p>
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
              <p class="mt-0.5 text-[10px] text-muted">Members: {{ (faction.members || []).map(castName).join(', ') || '—' }}</p>
            </div>
          </section>

          <section class="rounded-2xl bg-card p-4">
            <div class="flex items-center justify-between">
              <p class="text-xs font-bold">Scenes</p>
              <button class="text-[11px] text-brand-soft" @click="editBibleNetwork('scenes')">Edit network</button>
            </div>
            <p v-if="!(state.bible.scenes || []).length" class="mt-2 text-xs text-muted">Belum ada scene blueprint.</p>
            <div v-for="scene in state.bible.scenes || []" :key="scene.id" class="mt-2 rounded-xl bg-panel px-3 py-2">
              <p class="text-xs font-semibold">{{ scene.title }} <span class="text-muted">· {{ scene.location || 'unknown location' }}</span></p>
              <p class="mt-0.5 text-[11px] text-muted">Present: {{ (scene.presentIds || []).map(castName).join(', ') || '—' }}</p>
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
            <button class="flex items-center gap-1.5 rounded-xl border border-line px-3 py-2.5 text-xs font-semibold" @click="prevStage"><ChevronLeft :size="15" /> Kembali</button>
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
      <Loader2 :size="14" class="animate-spin" /> {{ busyLabel || 'Memproses…' }} · {{ elapsed }}s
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
