import { getHeader, readBody, setResponseStatus } from 'h3'
import { isDbReady } from '~~/packages/st-core/src/db.js'
import { isObjectStoreReady } from '~~/packages/st-core/src/object-store.js'
import { getApiKey } from '~~/packages/st-core/src/api-keys.js'
import { getDoc, saveDoc } from '~~/packages/st-core/src/store.js'
// @ts-ignore - implementasi kanonik parseJsonLoose di st-core (dulu disalin di sini)
import { parseJsonLoose as parseJsonLooseCore } from '~~/packages/st-core/src/index.js'
import { httpError } from './security'

/** Parse JSON longgar dari output LLM — delegasi ke implementasi kanonik st-core. */
export function parseJsonLoose(text: string) {
  return parseJsonLooseCore(text)
}

/** Helper bersama untuk semua handler domain di server/api/handlers/* */

export function requireDb(event: any) {
  if (isDbReady()) return true
  setResponseStatus(event, 503)
  return false
}

export function requireObjectStore(event: any) {
  if (isObjectStoreReady()) return true
  setResponseStatus(event, 503)
  return false
}

export async function readJson(event: any): Promise<any> {
  try {
    return (await readBody(event)) || {}
  } catch {
    throw httpError('body JSON tidak valid', 400)
  }
}

export function requireFields(body: any, fields: string[]) {
  for (const field of fields) {
    if (!body?.[field]) throw httpError(`${field} wajib diisi`, 400)
  }
}

export function denyApiKeyDoc(body: any) {
  if (String(body?.type || '') === 'api_key') {
    throw httpError('type api_key hanya dapat diakses lewat /api/keys/*', 403)
  }
}

export function readApiToken(event: any) {
  const header = String(getHeader(event, 'x-yume-token') || '').trim()
  if (header) return header.replace(/^Bearer\s+/i, '')
  const auth = String(getHeader(event, 'authorization') || '').trim()
  return /^Bearer\s+/i.test(auth) ? auth.replace(/^Bearer\s+/i, '') : ''
}

export function tokenUserMap(): Record<string, string> {
  const raw = String(process.env.YUME_TOKEN_USERS || '').trim()
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const out: Record<string, string> = {}
    for (const [token, user] of Object.entries(parsed)) {
      if (token && typeof user === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(user)) out[token] = user
    }
    return out
  } catch {
    return {}
  }
}

export function safeUser(value: unknown, fallback = 'default') {
  const user = String(value || '').trim()
  return /^[A-Za-z0-9_-]{1,64}$/.test(user) ? user : fallback
}

export function currentUser(event: any) {
  return safeUser(event.context?.yumeUser || process.env.YUME_DEFAULT_USER || 'default', 'default')
}

/**
 * SATU definisi "deployment mewajibkan login" — dipakai router
 * (`[...path].ts` resolveAuth) DAN `/api/auth/me` (handlers/auth.ts),
 * agar klien (route guard) dan server tidak divergen.
 */
export function isAuthRequired(): boolean {
  const flag = String(process.env.YUME_REQUIRE_AUTH || '').trim().toLowerCase()
  if (flag === '1' || flag === 'true') return true
  return Boolean(String(process.env.YUME_API_TOKEN || '').trim() || Object.keys(tokenUserMap()).length)
}

export async function resolveApiKey(user: string, provider: string, apiKey: string, useSavedKey = true) {
  if (apiKey) return apiKey
  if (useSavedKey === false) return ''
  try { return await getApiKey(user, provider) } catch { return '' }
}

export const CLOUD_PROVIDERS = ['openai', 'claude', 'anthropic', 'gemini', 'google', 'cohere', 'mistral', 'xai', 'openrouter', 'deepseek']

export async function resolveStoryProvider(body: any, user = 'default') {
  const provider = String(body.provider || 'openai')
  const apiKey = await resolveApiKey(user, provider, body.api_key || '', body.use_saved_key !== false)
  const customUrl = String(body.custom_url || '').trim()
  if (!apiKey && !customUrl && CLOUD_PROVIDERS.includes(provider)) {
    throw httpError(`API key provider "${provider}" belum ada. Simpan di Model Settings atau isi kolom API key.`, 400)
  }
  return { provider, apiKey, customUrl }
}

export function clipText(value: unknown, max = 400) {
  return String(value ?? '').trim().slice(0, max)
}

// describeWorld lama (format dunia kedua khusus /world/update) DIHAPUS.
// Satu format worldText kanonik: builder yang sama dengan directScene
// (scene-director.js). Untuk world tersimpan tanpa tick, handler
// memanggil directScene dengan advanceTurn:false.

/** Muat plot/world/npcs untuk satu sesi chat; tahan kegagalan DB. */
export async function loadChatDocuments(user: string, sessionKey: string) {
  let plotDoc: any = null
  let worldDoc: any = null
  let npcDoc: any = null
  try {
    plotDoc = await getDoc(user, 'plot', sessionKey)
    if (!plotDoc) plotDoc = await getDoc(user, 'story', sessionKey)
    worldDoc = await getDoc(user, 'world_state', sessionKey)
    npcDoc = await getDoc(user, 'npcs', sessionKey)
  } catch { /* DB belum siap: director tetap jalan tanpa persistensi */ }
  return { plotDoc, worldDoc, npcDoc }
}

/** Simpan world_state + npcs bila DB siap; kegagalan ditelan (state best-effort). */
export async function persistWorldState(user: string, sessionKey: string, world: any, npcs: any) {
  try {
    if (isDbReady()) {
      await saveDoc(user, 'world_state', sessionKey, world)
      await saveDoc(user, 'npcs', sessionKey, npcs)
    }
  } catch { /* abaikan kegagalan persistensi state */ }
}
