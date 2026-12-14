<script setup lang="ts">
// Panel pengaturan model BERSAMA: dipakai halaman /me/settings (penuh)
// dan panel settings inline di /chat/[id] (ringkas) dalam satu file.
// Dulu kedua tempat menduplikasi ~120 baris dengan bug preset:
// OpenRouter/DeepSeek/LM Studio menetapkan provider='openai' di chat.
// Preset kini terpusat di sini dengan provider yang benar di semua tempat.

const props = withDefaults(defineProps<{
  /** 'full' = halaman settings; 'compact' = panel inline di chat. */
  variant?: 'full' | 'compact'
  /** Tampilkan backend URL + API token (chat saja). */
  showConnection?: boolean
}>(), { variant: 'full', showConnection: false })

const { base, apiToken, opts, persist, listModels, testProvider, saveApiKey, listApiKeys, deleteApiKey } = useApi()
const { show } = useToast()

const savedKeys = ref<{ provider: string; hint: string; label: string; updatedAt: number; decryptable?: boolean }[]>([])
const savedKey = computed(() => savedKeys.value.find((entry) => entry.provider === opts.provider) || null)
const apiKeyInput = ref('')

const providers = ['openai', 'openai-compatible', 'claude', 'anthropic-compatible', 'gemini', 'cohere', 'mistral', 'xai', 'openrouter', 'deepseek', 'router']
const providerLabels: Record<string, string> = {
  openai: 'OpenAI',
  'openai-compatible': 'OpenAI Compatible (proxy)',
  claude: 'Anthropic / Claude',
  'anthropic-compatible': 'Anthropic Compatible (proxy)',
  gemini: 'Gemini',
  cohere: 'Cohere',
  mistral: 'Mistral',
  xai: 'xAI',
  openrouter: 'OpenRouter (router)',
  deepseek: 'DeepSeek',
  router: 'Custom Router (OpenAI-compatible)',
}
const providerLabel = (value: string) => providerLabels[value] || value
const availableModels = ref<{ id: string; name: string; provider?: string }[]>([])
const modelsLoading = ref(false)
const modelsMessage = ref('')
const connectionState = ref<'idle' | 'testing' | 'connected' | 'failed'>('idle')
const connectionMessage = ref('')
const instructs = ['none', 'alpaca', 'vicuna', 'llama3', 'chatml', 'zephyr', 'mistral', 'openchat', 'orca', 'phind', 'deepseek', 'synatra']
const reasonings = ['Think XML', 'Think Markdown', 'DeepSeek R1', 'Details', 'None']

const isFull = computed(() => props.variant === 'full')

async function refreshKeys() {
  try {
    savedKeys.value = await listApiKeys()
  } catch { /* banner global */ }
}

/** Preset terpusat — provider SELALU cocok dengan namanya. */
function applyPreset(name: 'openai' | 'anthropic' | 'openrouter' | 'deepseek' | 'lmstudio' | 'openai-compatible' | 'anthropic-compatible' | 'router') {
  if (name === 'openai') {
    opts.provider = 'openai'
    opts.customUrl = 'https://api.openai.com/v1'
    opts.model = 'gpt-4o-mini'
  } else if (name === 'anthropic') {
    opts.provider = 'claude'
    opts.customUrl = 'https://api.anthropic.com/v1'
    opts.model = 'claude-3-5-sonnet-latest'
  } else if (name === 'openrouter') {
    opts.provider = 'openrouter'
    opts.customUrl = 'https://openrouter.ai/api/v1'
    opts.model = 'openai/gpt-4o-mini'
  } else if (name === 'deepseek') {
    opts.provider = 'deepseek'
    opts.customUrl = 'https://api.deepseek.com/v1'
    opts.model = 'deepseek-chat'
  } else if (name === 'openai-compatible') {
    opts.provider = 'openai-compatible'
  } else if (name === 'anthropic-compatible') {
    opts.provider = 'anthropic-compatible'
  } else if (name === 'router') {
    opts.provider = 'router'
  } else {
    // lmstudio: router lokal OpenAI-compatible via LM Studio.
    opts.provider = 'router'
    opts.customUrl = 'http://127.0.0.1:1234/v1'
  }
}

async function loadRouterModels() {
  modelsLoading.value = true
  modelsMessage.value = ''
  try {
    const result = await listModels(opts.provider, opts.customUrl, opts.apiKey || apiKeyInput.value)
    availableModels.value = result.models || []
    modelsMessage.value = availableModels.value.length
      ? `${availableModels.value.length} model ditemukan`
      : 'Router tidak mengembalikan model'
  } catch (e) {
    availableModels.value = []
    modelsMessage.value = e instanceof Error ? e.message : 'Gagal memuat model'
  } finally {
    modelsLoading.value = false
  }
}

async function saveKey() {
  const key = (apiKeyInput.value || opts.apiKey || '').trim()
  if (!key) {
    show('Isi API key dulu', 'error')
    return
  }
  try {
    const result = await saveApiKey(opts.provider, key)
    apiKeyInput.value = ''
    opts.apiKey = ''
    await refreshKeys()
    show(`API key tersimpan: ${result.hint}`, 'success')
  } catch (e) {
    show(e instanceof Error ? e.message : 'Gagal menyimpan API key', 'error')
  }
}

async function removeKey() {
  try {
    await deleteApiKey(opts.provider)
    await refreshKeys()
    show('API key dihapus dari database', 'success')
  } catch (e) {
    show(e instanceof Error ? e.message : 'Gagal menghapus API key', 'error')
  }
}

async function saveSettings() {
  persist()
  connectionState.value = 'testing'
  connectionMessage.value = 'Menyimpan & menguji koneksi...'
  try {
    // Fallback ke key yang sedang diketik: di panel penuh opts.apiKey selalu
    // kosong (field sesi), dan test tanpa fallback bergantung penuh pada
    // dekripsi DB — sumber 401 "missing authorization" semu.
    const result = await testProvider(opts.provider, opts.customUrl, opts.model, opts.apiKey || apiKeyInput.value)
    if (result.ok) {
      connectionState.value = 'connected'
      connectionMessage.value = `Terhubung · ${result.text || 'OK'}`
      show('Model settings saved — terhubung', 'success')
    } else {
      connectionState.value = 'failed'
      connectionMessage.value = result.error || 'Gagal terhubung'
      show('Model settings saved — gagal terhubung', 'error')
    }
  } catch (e) {
    connectionState.value = 'failed'
    connectionMessage.value = e instanceof Error ? e.message : 'Gagal terhubung'
    show('Model settings saved — gagal terhubung', 'error')
  }
}

onMounted(refreshKeys)
</script>

<template>
  <div class="space-y-3">
    <div v-if="showConnection" class="grid grid-cols-2 gap-2">
      <label class="flex flex-col gap-1"><span class="text-xs text-muted">Backend URL</span>
        <input v-model="base" class="rounded-lg border border-line bg-panel px-3 py-2 text-sm outline-none" />
      </label>
      <label class="flex flex-col gap-1"><span class="text-xs text-muted">API Token (opsional)</span>
        <input v-model="apiToken" type="password" autocomplete="off" class="rounded-lg border border-line bg-panel px-3 py-2 text-sm outline-none" @change="persist" />
      </label>
    </div>

    <div class="flex flex-wrap gap-1">
      <span class="mr-1 self-center text-[10px] text-muted">Preset:</span>
      <button type="button" class="rounded border border-line px-2 py-1 text-[10px]" @click="applyPreset('openai')">OpenAI</button>
      <button type="button" class="rounded border border-line px-2 py-1 text-[10px]" @click="applyPreset('anthropic')">Anthropic</button>
      <button type="button" class="rounded border border-line px-2 py-1 text-[10px]" @click="applyPreset('openrouter')">OpenRouter</button>
      <button type="button" class="rounded border border-line px-2 py-1 text-[10px]" @click="applyPreset('deepseek')">DeepSeek</button>
      <button type="button" class="rounded border border-line px-2 py-1 text-[10px]" @click="applyPreset('openai-compatible')">OpenAI Proxy</button>
      <button type="button" class="rounded border border-line px-2 py-1 text-[10px]" @click="applyPreset('anthropic-compatible')">Anthropic Proxy</button>
      <button type="button" class="rounded border border-line px-2 py-1 text-[10px]" @click="applyPreset('router')">Custom Router</button>
      <button type="button" class="rounded border border-line px-2 py-1 text-[10px]" @click="applyPreset('lmstudio')">LM Studio</button>
    </div>

    <label class="flex flex-col gap-1"><span class="text-xs text-muted">Provider</span>
      <select v-model="opts.provider" class="rounded-lg border border-line bg-panel px-3 py-2 text-sm outline-none">
        <option v-for="p in providers" :key="p" :value="p">{{ providerLabel(p) }}</option>
      </select>
    </label>

    <label class="flex flex-col gap-1"><span class="text-xs text-muted">Model</span>
      <input v-model="opts.model" list="router-models" placeholder="Pilih model router atau ketik manual" class="rounded-lg border border-line bg-panel px-3 py-2 text-sm outline-none" />
      <datalist id="router-models">
        <option v-for="m in availableModels" :key="m.id" :value="m.id">{{ m.name }}</option>
      </datalist>
    </label>
    <div class="flex flex-wrap items-center gap-2">
      <button type="button" class="rounded-lg border border-line px-3 py-2 text-xs font-semibold disabled:opacity-50" :disabled="modelsLoading" @click="loadRouterModels">
        {{ modelsLoading ? 'Memuat model...' : 'Muat model router' }}
      </button>
      <span v-if="modelsMessage" class="text-[10px] text-muted">{{ modelsMessage }}</span>
    </div>

    <label class="flex flex-col gap-1"><span class="text-xs text-muted">Custom URL (kosong = default provider)</span>
      <input v-model="opts.customUrl" :placeholder="opts.provider === 'anthropic-compatible' ? 'https://proxy.example/v1' : 'https://openrouter.ai/api/v1'" class="rounded-lg border border-line bg-panel px-3 py-2 text-sm outline-none" />
    </label>
    <p v-if="opts.provider === 'openai-compatible' || opts.provider === 'router'" class="text-[10px] text-muted">Mode router OpenAI-compatible: isi Custom URL milikmu (OpenRouter, OrcaRouter, LM Studio, gateway, dll), lalu klik “Muat model router”.</p>
    <p v-else-if="opts.provider === 'anthropic-compatible'" class="text-[10px] text-muted">Mode proxy Anthropic-compatible: isi Custom URL proxy yang menerima format /v1/messages.</p>

    <div class="grid grid-cols-2 gap-2">
      <label class="flex flex-col gap-1"><span class="text-xs text-muted">Context size</span><input v-model.number="opts.contextSize" type="number" min="512" step="256" class="rounded-lg border border-line bg-panel px-3 py-2 text-sm outline-none" /></label>
      <label class="flex flex-col gap-1"><span class="text-xs text-muted">Max output</span><input v-model.number="opts.maxTokens" type="number" min="1" step="64" class="rounded-lg border border-line bg-panel px-3 py-2 text-sm outline-none" /></label>
      <label class="flex flex-col gap-1"><span class="text-xs text-muted">Temperature</span><input v-model.number="opts.temperature" type="number" min="0" max="2" step="0.1" class="rounded-lg border border-line bg-panel px-3 py-2 text-sm outline-none" /></label>
      <label class="flex flex-col gap-1"><span class="text-xs text-muted">Director</span>
        <select v-model.number="opts.directorIntensity" class="rounded-lg border border-line bg-panel px-3 py-2 text-sm outline-none">
          <option :value="0">Low</option><option :value="1">Normal</option><option :value="2">High</option>
        </select>
      </label>
    </div>

    <div class="rounded-xl border border-line bg-panel p-3">
      <p class="text-xs font-bold">Advanced sampling</p>
      <p class="mt-1 text-[10px] text-muted">OpenAI-style untuk OpenAI/OpenRouter/DeepSeek. llama.cpp pakai repeat_penalty 1.05–1.12; vLLM pakai repetition_penalty. Jangan naikkan frequency & presence bersamaan.</p>
      <div class="mt-2 grid grid-cols-2 gap-2">
        <label class="flex flex-col gap-1"><span class="text-[10px] text-muted">Penalty mode</span>
          <select v-model="opts.penaltyMode" class="rounded-lg border border-line bg-card px-2 py-1.5 text-xs outline-none" @change="persist">
            <option value="auto">Auto</option>
            <option value="openai">OpenAI-style</option>
            <option value="llama">llama.cpp (repeat_penalty)</option>
            <option value="vllm">vLLM (repetition_penalty)</option>
            <option value="off">Off</option>
          </select>
        </label>
        <label class="flex flex-col gap-1"><span class="text-[10px] text-muted">top_p</span><input v-model.number="opts.topP" type="number" min="0" max="1" step="0.01" class="rounded-lg border border-line bg-card px-2 py-1.5 text-xs outline-none" @change="persist" /></label>
        <label class="flex flex-col gap-1"><span class="text-[10px] text-muted">frequency_penalty</span><input v-model.number="opts.frequencyPenalty" type="number" min="-2" max="2" step="0.1" class="rounded-lg border border-line bg-card px-2 py-1.5 text-xs outline-none" @change="persist" /></label>
        <label class="flex flex-col gap-1"><span class="text-[10px] text-muted">presence_penalty</span><input v-model.number="opts.presencePenalty" type="number" min="-2" max="2" step="0.1" class="rounded-lg border border-line bg-card px-2 py-1.5 text-xs outline-none" @change="persist" /></label>
        <label class="flex flex-col gap-1"><span class="text-[10px] text-muted">repeat_penalty</span><input v-model.number="opts.repeatPenalty" type="number" min="0.8" max="2" step="0.01" class="rounded-lg border border-line bg-card px-2 py-1.5 text-xs outline-none" @change="persist" /></label>
        <label class="flex flex-col gap-1"><span class="text-[10px] text-muted">Stop sequences</span><textarea v-model="opts.stop" rows="2" placeholder="Satu per baris, maks 4" class="resize-none rounded-lg border border-line bg-card px-2 py-1.5 text-xs outline-none" @change="persist"></textarea></label>
      </div>
    </div>

    <label class="flex items-center gap-2 text-xs">
      <input v-model="opts.autoUpdateWorld" type="checkbox" class="accent-brand" @change="persist" />
      <span>Auto-update world state after each reply</span>
    </label>

    <label class="flex items-center gap-2 text-xs">
      <input v-model="opts.dynamicSampling" type="checkbox" class="accent-brand" @change="persist" />
      <span>Sampling dinamis mengikuti fase cerita (temperature tidak dipaksa turun)</span>
    </label>

    <label class="flex items-center gap-2 text-xs">
      <input v-model="opts.multiSpeaker" type="checkbox" class="accent-brand" @change="persist" />
      <span>Multi-speaker bubbles — model menulis label <code>Nama:</code> per giliran (NPC dapat bubble sendiri)</span>
    </label>

    <label v-if="isFull" class="flex items-center gap-2 text-xs">
      <input v-model="opts.nsfw" type="checkbox" class="accent-brand" @change="persist" />
      <span>NSFW Ready — taruh prompt NSFW paling atas</span>
    </label>

    <label class="flex flex-col gap-1">
      <span class="text-xs text-muted">Glosarium (nama/istilah wajib konsisten; satu per baris)</span>
      <textarea v-model="opts.glossary" rows="4" placeholder="Ari: panggilan tetap untuk Arun&#10;Lonceng Tenggelam: nama artefak, jangan diterjemahkan" class="resize-none rounded-lg border border-line bg-panel px-3 py-2 text-sm outline-none" @change="persist"></textarea>
    </label>

    <div class="grid grid-cols-2 gap-2">
      <label class="flex flex-col gap-1"><span class="text-xs text-muted">Instruct</span>
        <select v-model="opts.instructPreset" class="rounded-lg border border-line bg-panel px-3 py-2 text-sm outline-none">
          <option v-for="i in instructs" :key="i" :value="i">{{ i }}</option>
        </select>
      </label>
      <label class="flex flex-col gap-1"><span class="text-xs text-muted">Reasoning</span>
        <select v-model="opts.reasoningName" class="rounded-lg border border-line bg-panel px-3 py-2 text-sm outline-none">
          <option v-for="r in reasonings" :key="r" :value="r">{{ r }}</option>
        </select>
      </label>
    </div>

    <section class="space-y-2 rounded-2xl bg-card p-4">
      <p class="text-sm font-bold">API Key (BYOK)</p>
      <p class="text-[11px] text-muted">Disimpan terenkripsi di database. Hanya hint yang ditampilkan.</p>
      <input v-model="apiKeyInput" type="password" autocomplete="off" placeholder="Masukkan API key" class="w-full rounded-lg border border-line bg-panel px-3 py-2 text-sm outline-none" />
      <input v-model="opts.apiKey" type="password" autocomplete="off" placeholder="Atau pakai sekali untuk sesi ini (tidak disimpan)" class="w-full rounded-lg border border-line bg-panel px-2 py-1.5 text-xs outline-none" />
      <div class="flex flex-wrap items-center gap-2 text-xs">
        <button type="button" class="rounded-lg bg-brand px-3 py-2 font-bold" @click="saveKey">Simpan ke DB</button>
        <button v-if="savedKey" type="button" class="rounded-lg border border-line px-3 py-2 text-red-300" @click="removeKey">Hapus key</button>
        <span v-if="savedKey && savedKey.decryptable === true" class="text-emerald-400">Tersimpan: {{ savedKey.hint }}</span>
        <span v-else-if="savedKey && savedKey.decryptable === false" class="text-red-300">Tersimpan tapi TIDAK terbaca: {{ savedKey.hint }} — secret server tidak cocok, simpan ulang key-nya</span>
        <span v-else-if="savedKey" class="text-muted">Tersimpan: {{ savedKey.hint }} (status baca belum diketahui)</span>
        <span v-else class="text-muted">Belum ada key tersimpan untuk provider ini</span>
      </div>
    </section>

    <button type="button" class="w-full rounded-xl bg-brand py-3 text-sm font-bold disabled:opacity-50" :disabled="connectionState === 'testing'" @click="saveSettings">
      {{ connectionState === 'testing' ? 'Menyimpan & menguji...' : 'Save Model Settings' }}
    </button>
    <p
      v-if="connectionState !== 'idle'"
      class="rounded-xl border px-3 py-2 text-xs"
      :class="connectionState === 'connected' ? 'border-emerald-700 bg-emerald-900/30 text-emerald-300' : connectionState === 'failed' ? 'border-red-700 bg-red-900/30 text-red-300' : 'border-line bg-card text-muted'"
    >
      {{ connectionMessage }}
    </p>
  </div>
</template>
