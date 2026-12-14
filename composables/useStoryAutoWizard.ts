// Logika halaman wizard Auto Create Plot (pages/story/auto.vue).
// Diekstrak dari god-page: halaman kini hanya template + binding.
// State AI tetap di useStoryArchitect (singleton); composable ini hanya
// mengorkestrasi interaksi wizard: saran, combine, navigasi, bible, simpan.

import { computed, nextTick, ref, watch } from 'vue'
// @ts-ignore - pure JS metadata shared with the server engine
import { STORY_STAGES, STAGE_FIELDS, BIBLE_FIELDS, normalizeBible, plotFieldsFromBible } from '~~/packages/st-core/src/index.js'
import type { StoryIssue, StorySuggestion } from '~/composables/useApi'

export function useStoryAutoWizard() {
  const router = useRouter()
  const { show } = useToast()
  const { saveDoc, opts, generateOpening } = useApi()
  const { profile } = useProfileBackend()
  const {
    state, loading, error,
    stageState, isFilled,
    setField, setList, touch,
    applySuggestion, addSuggestionToCast, combineSuggestions, dismissSuggestion,
    skipStage, suggest, interpretCustom, runReview, generateBible, generateBibleFallback,
    clearSkip,
    setBibleField, setBibleList, setBibleCharacter,
    setPlotField, reset, goToStage, nextStage,
  } = useStoryArchitect()

  const stages = STORY_STAGES as any[]
  const currentStage = computed(() => state.currentStage)
  const currentMeta = computed(() => stages.find((s) => s.id === currentStage.value) || stages[0])
  const currentIndex = computed(() => Math.max(0, stages.findIndex((s) => s.id === currentStage.value)))
  const isCreation = computed(() => Boolean(currentMeta.value?.suggests))
  const st = computed(() => stageState(currentStage.value))
  const showDecisions = ref(false)
  const combineSelection = ref<string[]>([])
  const castTab = ref('characters')
  const bibleNetworkOpen = ref(false)
  const bibleCastTab = ref('characters')
  const saving = ref(false)
  const openingGenerating = ref(false)
  const aiReady = ref(false)

  const currentFields = computed<any[]>(() => STAGE_FIELDS[currentStage.value] || [])
  const groupedFields = computed(() => {
    const groups: { name: string; fields: any[] }[] = []
    const ungrouped = currentFields.value.filter((field) => !field.group)
    if (ungrouped.length) groups.push({ name: '', fields: ungrouped })
    for (const field of currentFields.value.filter((f) => f.group)) {
      let group = groups.find((g) => g.name === field.group)
      if (!group) {
        group = { name: field.group, fields: [] }
        groups.push(group)
      }
      group.fields.push(field)
    }
    return groups
  })

  const CAST_TAB_KIND: Record<string, string> = {
    characters: 'character',
    relationships: 'relationship',
    factions: 'faction',
    scenes: 'scene',
  }
  const visibleSuggestions = computed(() => {
    const list = st.value.suggestions.filter((s) => !st.value.dismissed.includes(s.id))
    if (currentStage.value !== 'characters') return list
    const kind = CAST_TAB_KIND[castTab.value]
    return list.filter((s) => !s.kind || s.kind === 'ensemble' || s.kind === kind)
  })
  const bibleFields = BIBLE_FIELDS as any[]
  const bibleTopFields = computed(() => bibleFields.filter((field) => ['storyOverview', 'corePremise', 'worldLore', 'historicalBackground'].includes(field.key)))
  const bibleBottomFields = computed(() => bibleFields.filter((field) => !['storyOverview', 'corePremise', 'worldLore', 'historicalBackground'].includes(field.key)))
  const bibleChars = computed<any[]>(() => state.bible?.characters || [])
  const customText = computed({
    get: () => st.value.custom,
    set: (value: string) => { st.value.custom = value },
  })
  const castAddLabel = computed(() => ({
    characters: 'Tambah karakter',
    relationships: 'Tambah relasi',
    factions: 'Tambah faksi',
    scenes: 'Tambah scene',
  }[castTab.value] || 'Tambah ke cast'))

  function editBibleNetwork(tab = 'characters') {
    bibleCastTab.value = tab
    bibleNetworkOpen.value = true
    nextTick(() => document.getElementById('bible-network')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  function onBibleNetworkTouch() {
    if (!state.bible) return
    state.bibleUpdatedAt = Date.now()
    touch('bible')
  }

  watch(currentStage, () => { combineSelection.value = [] })
  watch(castTab, () => { combineSelection.value = [] })

  const autoTried = new Set<string>()
  watch(() => state.id, () => { autoTried.clear() })
  async function maybeAutoSuggest() {
    if (!isCreation.value || !aiReady.value) return
    const id = currentStage.value
    if (autoTried.has(id)) return
    if (st.value.suggestions.length || isFilled(id) || loading.value) return
    autoTried.add(id)
    await suggest(id, 3)
  }
  watch([currentStage, () => st.value.suggestions.length], () => { maybeAutoSuggest() })

  function fieldText(data: any, field: any) {
    const value = field.key.split('.').reduce((node: any, key: string) => (node ? node[key] : undefined), data)
    return Array.isArray(value) ? value.join('\n') : String(value ?? '')
  }

  function onFieldInput(stageId: string, field: any, event: Event) {
    const value = (event.target as HTMLInputElement | HTMLTextAreaElement).value
    if (field.type === 'list') setList(stageId, field.key, value)
    else setField(stageId, field.key, value)
  }

  function isCombining(id: string) {
    return combineSelection.value.includes(id)
  }

  function toggleCombine(id: string) {
    const index = combineSelection.value.indexOf(id)
    if (index >= 0) combineSelection.value.splice(index, 1)
    else combineSelection.value.push(id)
  }

  async function accept(suggestion: StorySuggestion, edit = false) {
    if (suggestion.hasPayload === false) {
      show('Saran ini tidak punya detail data. Coba Regenerate atau tulis arahan custom.', 'error')
      return
    }
    if (isFilled(currentStage.value) && st.value.acceptedId !== suggestion.id) {
      const ok = await confirmDialog({
        title: 'Ganti keputusan stage?',
        message: 'Saran ini akan mengganti isi stage yang sudah kamu setujui. Editan manual akan hilang.',
        confirmLabel: 'Ganti',
        tone: 'danger',
      })
      if (!ok) return
    }
    applySuggestion(currentStage.value, suggestion)
    combineSelection.value = []
    show('Saran diterapkan', 'success')
    if (edit) nextTick(() => document.getElementById('stage-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  function combineSelected() {
    const selected = visibleSuggestions.value.filter((s) => combineSelection.value.includes(s.id))
    if (selected.length < 2) return
    combineSuggestions(currentStage.value, selected)
    combineSelection.value = []
    show(`${selected.length} saran digabung`, 'success')
    nextTick(() => document.getElementById('stage-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  function addToCast(suggestion: StorySuggestion, edit = false) {
    if (suggestion.hasPayload === false) {
      show('Saran ini tidak punya detail. Coba Regenerate.', 'error')
      return
    }
    const label = { characters: 'Karakter', relationships: 'Relasi', factions: 'Faksi', scenes: 'Scene' }[castTab.value] || 'Data'
    if (addSuggestionToCast(suggestion)) show(`${label} ditambahkan ke cast`, 'success')
    else show('Tidak ada data baru untuk ditambahkan', 'info')
    if (edit) nextTick(() => document.getElementById('stage-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  function ignoreSuggestion(id: string) {
    dismissSuggestion(currentStage.value, id)
    combineSelection.value = combineSelection.value.filter((entry) => entry !== id)
  }

  async function regenerate() {
    combineSelection.value = []
    const ok = await suggest(currentStage.value, 3, castTab.value)
    if (ok) show('Saran diperbarui', 'success')
    else if (!error.value) error.value = 'AI tidak mengembalikan saran. Coba lagi atau ganti model.'
  }

  async function generateEnsemble() {
    combineSelection.value = []
    const ok = await suggest('characters', 2, 'ensemble')
    if (ok) show('Saran ensemble dibuat', 'success')
    else if (!error.value) error.value = 'AI tidak mengembalikan ensemble. Coba lagi.'
  }

  async function useCustom() {
    const ok = await interpretCustom(currentStage.value, castTab.value)
    if (ok) {
      combineSelection.value = []
      show('Arahan kamu diterapkan', 'success')
      nextTick(() => document.getElementById('stage-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    }
  }

  function skipCurrent() {
    skipStage(currentStage.value)
    combineSelection.value = []
    goNext()
  }

  function goNext() {
    if (currentStage.value === 'plot') goToStage('review')
    else if (currentStage.value === 'review') goToStage('bible')
    else if (currentIndex.value < stages.length - 1) nextStage()
  }

  async function exitWizard() {
    const ok = await confirmDialog({
      title: 'Keluar dari wizard?',
      message: 'Draft tetap tersimpan di perangkat ini, jadi kamu bisa melanjutkannya nanti.',
      confirmLabel: 'Keluar',
    })
    if (ok) router.push('/')
  }

  async function discardDraft() {
    const ok = await confirmDialog({
      title: 'Hapus draft?',
      message: 'Semua stage, saran, dan Story Bible yang belum disimpan akan hilang permanen.',
      confirmLabel: 'Hapus draft',
      tone: 'danger',
    })
    if (!ok) return
    reset()
    show('Draft dihapus', 'success')
    router.push('/')
  }

  function reviewStage(issue: StoryIssue) {
    const target = stages.some((s) => s.id === issue.stage) ? issue.stage : 'plot'
    stageState(target).custom = issue.recommendation || issue.problem
    goToStage(target)
    show('Rekomendasi dimasukkan ke arahan custom', 'info')
  }

  async function doReview() {
    if (st.value.skipped) clearSkip('review')
    const ok = await runReview()
    if (ok) show('Review konsistensi selesai', 'success')
    else if (!error.value) error.value = 'AI tidak mengembalikan hasil review. Coba lagi atau lewati review.'
  }

  async function doGenerateBible() {
    if (state.bible) {
      const ok = await confirmDialog({
        title: 'Generate ulang Story Bible?',
        message: 'Story Bible saat ini akan diganti dengan hasil generate baru. Editan manual akan hilang.',
        confirmLabel: 'Generate ulang',
        tone: 'danger',
      })
      if (!ok) return
    }
    const ok = await generateBible()
    if (ok) show('Story Bible dibuat', 'success')
    else if (!error.value) error.value = 'AI tidak mengembalikan Story Bible. Coba lagi atau susun dari data lokal.'
  }

  function fallbackBible() {
    if (generateBibleFallback()) show('Story Bible disusun dari data lokal', 'success')
  }

  function bibleText(field: any) {
    const value = state.bible?.[field.key]
    return Array.isArray(value) ? value.join('\n') : String(value ?? '')
  }

  function updateBibleChar(index: number, key: string, event: Event) {
    setBibleCharacter(index, key, (event.target as HTMLInputElement | HTMLTextAreaElement).value)
  }

  function onBibleInput(field: any, event: Event) {
    const value = (event.target as HTMLInputElement | HTMLTextAreaElement).value
    if (field.type === 'list') setBibleList(field.key, value)
    else setBibleField(field.key, value)
  }

  function plotValue(key: string) {
    const value = state.plot?.[key]
    return Array.isArray(value) ? value.join(', ') : String(value ?? '')
  }

  function onPlotInput(key: string, event: Event) {
    setPlotField(key, (event.target as HTMLInputElement | HTMLTextAreaElement).value)
  }

  function slugify(input: string) {
    return input.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'story'
  }

  function castName(id: string) {
    return state.bible?.characters?.find((character: any) => character.id === id)?.name || id
  }

  async function generateFirstMessage() {
    if (openingGenerating.value) return
    if (!state.plot) {
      show('Susun Plot Setup dulu sebelum membuat first message.', 'error')
      return
    }
    openingGenerating.value = true
    try {
      const characters = (state.bible?.characters || []).map((character: any) => ({
        name: character?.name,
        role: character?.role,
        description: character?.description,
      }))
      const characterName = characters.find((character: any) => character.name)?.name
      const result = await generateOpening({
        title: state.plot.title,
        description: state.plot.description,
        setting: state.plot.setting,
        narrator: state.plot.narrator,
        about: state.plot.about,
        characters,
        characterName: characterName || '',
      })
      if (result?.error) throw new Error(result.error)
      const narration = String(result?.narration || '').trim()
      const dialogue = String(result?.dialogue || result?.openingLine || '').trim()
      if (!narration && !dialogue) throw new Error('AI tidak mengembalikan first message')
      const speaker = characterName || 'Character'
      state.plot.firstMessage = { narration, dialogue }
      state.plot.openingLine = dialogue
      // Format episode kanonik editor: narasi *...* dan dialog "Nama: ...".
      // Jangan tulis {{user}} di sini: dialog first message milik karakter,
      // bukan pemain. Baris pemain di episode ditulis {{user}}: ... oleh
      // editor manual bila diperlukan (parseEpisode di usePlotStory.ts).
      const narrationLine = narration ? `*${narration.replace(/\*/g, '')}*` : ''
      state.plot.episode = [narrationLine, dialogue ? `${speaker}: ${dialogue}` : ''].filter(Boolean).join('\n')
      show('First message dibuat: narasi + dialog karakter', 'success')
    } catch (e) {
      show(e instanceof Error ? e.message : 'Gagal membuat first message', 'error')
    } finally {
      openingGenerating.value = false
    }
  }

  async function saveStoryBible() {
    if (!state.bible || saving.value) return
    const bible = normalizeBible(state.bible)
    const draft = state.plot || {}
    const hasContent = [
      bible.storyOverview,
      bible.corePremise,
      bible.worldLore,
      bible.historicalBackground,
      bible.mainPlot,
      bible.openingScenario,
    ].some((value) => String(value || '').trim()) || bible.characters.length > 0
    if (!hasContent) {
      show('Isi minimal satu bagian Story Bible sebelum menyimpan.', 'error')
      return
    }
    const fields = plotFieldsFromBible(bible, draft)
    const id = String(draft.id || `${slugify(fields.title)}-${Date.now().toString(36)}`)
    const cast = bible.characters
      .map((c: any) => ({
        id: String(c?.id || '').trim(),
        name: String(c?.name || '').trim(),
        role: String(c?.role || '').trim(),
        status: String(c?.status || c?.currentStatus || 'active').trim(),
        description: String(c?.description || c?.personality || '').trim().slice(0, 1200),
        avatar: String(c?.avatar || '').trim(),
        images: 0,
      }))
      .filter((c: any) => c.name)
    const aboutParts = [
      fields.about,
      bible.roleplayInstructions ? `Roleplay instructions:\n${bible.roleplayInstructions}` : '',
    ].filter(Boolean)
    const plot = {
      ...draft,
      ...fields,
      firstMessage: draft.firstMessage || null,
      id,
      about: aboutParts.join('\n\n').slice(0, 2400),
      characters: cast,
      castNetwork: {
        characters: bible.characters,
        relationships: bible.relationships,
        factions: bible.factions,
        scenes: bible.scenes,
      },
      storyBible: bible,
      cover: draft.cover || 'from-indigo-500 via-violet-600 to-slate-900',
      published: false,
      creator: draft.creator || {
        name: profile.value.nickname || 'Anonymous',
        handle: `@${profile.value.id || 'me'}`,
      },
      updated: Date.now(),
    }
    saving.value = true
    try {
      await saveDoc('plot', id, plot)
      state.bible = bible
      state.plot = plot
      state.bibleUpdatedAt = Date.now()
      show('Story Bible disimpan sebagai plot. Lengkapi quests di tab Prompt editor sebelum publish.', 'success')
      // Bersihkan draft wizard: tanpa ini membuka wizard lagi me-restore
      // draft lama yang sudah tersimpan sebagai plot.
      reset()
      // Arahkan ke tab Prompt editor manual: quests deklaratif hanya bisa
      // diisi di sana (engine tidak mengarang quest). Wizard sengaja tidak
      // mengisi field quests — lihat To-Do.md:35.
      router.push(`/plots/new?id=${id}&tab=Prompt`)
    } catch (e) {
      show(e instanceof Error ? e.message : 'Gagal menyimpan Story Bible', 'error')
    } finally {
      saving.value = false
    }
  }

  function stageSummary(id: string) {
    const data = state.stages[id]?.data || {}
    let text = ''
    if (id === 'description') text = data.concept || [data.genre, data.setting].filter(Boolean).join(' · ')
    else if (id === 'core') text = data.premise || data.mainConflict || ''
    else if (id === 'beginning') text = data.hook || data.openingSituation || ''
    else if (id === 'backstory') text = data.world?.history || data.story?.precedingEvents || ''
    else if (id === 'characters') {
      const names = (data.characters || []).map((c: any) => c.name).filter(Boolean).join(', ')
      const extra = `${(data.relationships || []).length} relasi · ${(data.factions || []).length} faksi · ${(data.scenes || []).length} scene`
      text = names ? `${names} · ${extra}` : extra
    }
    else if (id === 'plot') text = data.mainArc || data.structure || ''
    else if (id === 'review') text = state.review?.summary || ''
    else if (id === 'bible') text = state.bible?.storyOverview || ''
    return String(text || '').replace(/\s+/g, ' ').slice(0, 160)
  }

  function stageDecision(id: string) {
    if (id === 'review') return state.review ? 'Review selesai' : 'Belum dijalankan'
    if (id === 'bible') return state.bible ? 'Siap disimpan' : 'Belum dibuat'
    const entry = state.stages[id]
    if (!entry) return ''
    if (entry.skipped) return 'Dilewati'
    if (entry.decision === 'accepted') return 'Saran diterima'
    if (entry.decision === 'combined') return 'Saran digabung'
    if (entry.decision === 'custom') return 'Arahan custom'
    if (entry.decision === 'edited') return 'Diedit manual'
    return entry.updatedAt ? 'Terisi' : 'Belum diisi'
  }

  return {
    // state
    stages, currentStage, currentMeta, currentIndex, isCreation, st,
    showDecisions, combineSelection, castTab, bibleNetworkOpen, bibleCastTab,
    saving, openingGenerating, aiReady,
    currentFields, groupedFields, visibleSuggestions,
    bibleFields, bibleTopFields, bibleBottomFields, bibleChars,
    customText, castAddLabel,
    // actions
    editBibleNetwork, onBibleNetworkTouch, maybeAutoSuggest,
    fieldText, onFieldInput, isCombining, toggleCombine,
    accept, combineSelected, addToCast, ignoreSuggestion,
    regenerate, generateEnsemble, useCustom, skipCurrent, goNext,
    exitWizard, discardDraft, reviewStage, doReview,
    doGenerateBible, fallbackBible, bibleText, updateBibleChar, onBibleInput,
    plotValue, onPlotInput, slugify, castName,
    generateFirstMessage, saveStoryBible, stageSummary, stageDecision,
  }
}
