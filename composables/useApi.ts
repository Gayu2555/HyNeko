// API client ke Nitro — facade tipis di atas modul terpecah:
//   api/shared.ts   tipe domain + singleton state
//   api/client.ts   fetch RPC + error banner
//   api/settings.ts opsi prompt dari localStorage + persist
//   api/docs.ts     dokumen generik + chat + akun (tanpa hardcode user)
//   api/objects.ts  object storage + cache data-URL
//   api/stream.ts   streaming SSE + panggilan LLM sekali-jalan
// Semua panggilan lama `useApi()` tetap kompatibel.

import { ref } from 'vue'
import { createApiClient } from './api/client'
import { createDocsApi } from './api/docs'
import { createObjectsApi, resetObjectCacheForSession } from './api/objects'
import { createInitialOpts, createSettingsActions } from './api/settings'
import { createStreamApi } from './api/stream'
import { getSharedState, loadBlocks, stripReasoningText, type ContextUsage, type SharedApiState, type WorldStateView } from './api/shared'

export { stripReasoningText } from './api/shared'

// Guard sekali-pasang untuk watcher cache sesi (module-level, bukan per-panggilan).
let sessionCacheWatchInstalled = false
export type {
  AccountUser,
  ArchitectResult,
  ContextUsage,
  OpeningResult,
  PromptBlock,
  PromptOptions,
  StoryDraft,
  StoryIdea,
  StoryIssue,
  StorySuggestion,
  WorldStateView,
} from './api/shared'

function initShared(): SharedApiState {
  const storedBase = localStorage.getItem('yume_api_base')
  const isLegacyBase = /^https?:\/\/[^/]+:(?:8000|8001)\/?$/.test(storedBase || '')
  const initialBase = storedBase && !isLegacyBase ? storedBase : ''
  const base = ref(initialBase)
  const apiToken = ref(localStorage.getItem('yume_api_token') || '')
  localStorage.removeItem('yume_apikey')
  const opts = createInitialOpts()
  const blocks = ref(loadBlocks())
  const loading = ref(false)
  return { base, apiToken, opts, blocks, loading }
}

export function useApi() {
  const shared = getSharedState(initShared)
  const { base, apiToken, opts, blocks, loading } = shared

  const apiError = useState<string>('api-error', () => '')
  const contextUsage = useState<ContextUsage | null>('yume-context-usage', () => null)
  const worldState = useState<WorldStateView | null>('yume-world-state', () => null)
  // Sinyal live untuk daftar chat/drawer: naik setiap ada save/delete chat.
  const chatRevision = useState<number>('yume-chat-revision', () => 0)
  const bumpChatRevision = () => { chatRevision.value += 1 }
  const setError = (message: string) => { apiError.value = message }

  const client = createApiClient(shared, setError)
  const settings = createSettingsActions(shared)
  const docs = createDocsApi(client, bumpChatRevision)
  const objects = createObjectsApi(client)
  const stream = createStreamApi(shared, client, contextUsage, worldState, settings.persist)

  // Cache gambar terikat sesi: setelah login/logout, URL cache milik
  // pengguna sebelumnya tidak boleh terbaca pengguna berikutnya.
  // Watcher didaftarkan SEKALI (guard module-level): useApi() dipanggil
  // juga di luar setup (useAuth), dan watch tanpa scope akan menumpuk.
  const account = useState<{ id: string } | null>('auth-account', () => null)
  if (!sessionCacheWatchInstalled) {
    sessionCacheWatchInstalled = true
    watch(account, (value) => {
      resetObjectCacheForSession(value?.id || '')
    })
  }

  return {
    base,
    apiToken,
    loading,
    apiError,
    contextUsage,
    worldState,
    chatRevision,
    opts,
    blocks,
    ping: client.ping,
    api: client.api,
    ...docs,
    ...stream,
    ...objects,
    persist: settings.persist,
    moveBlock: settings.moveBlock,
    resetBlocks: settings.resetBlocks,
  }
}
