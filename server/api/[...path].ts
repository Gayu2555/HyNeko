import { defineEventHandler, getHeader, getRequestURL, setHeader, setResponseStatus } from 'h3'
import { getUserBySession } from '~~/packages/st-core/src/store.js'
import { MAX_BODY_BYTES, httpError, timingSafeStringEqual } from '../utils/security'
import { isAuthRequired, readApiToken, safeUser, tokenUserMap } from '../utils/helpers'
import { checkRateLimit, LLM_RATE_LIMIT, LLM_RATE_WINDOW_MS } from '../utils/rate-limit'
import { clientIp } from './handlers/auth'
import { readSessionToken, handleRegister, handleLogin, handleLogout, handleMe } from './handlers/auth'
import { handlePromptGenerate } from './handlers/prompt'
import { handleStoryArchitect, handleStoryAuto, handleStoryOpening } from './handlers/story'
import { handleChatSummarize, handleWorldPulse, handleWorldUpdate } from './handlers/world'
import { handleKeysDelete, handleKeysList, handleKeysSave, handleModelsList, handleProviderTest } from './handlers/provider'
import {
  handleDocCleanupChats,
  handleDocDelete,
  handleDocLike,
  handleDocList,
  handleDocListChats,
  handleDocListData,
  handleDocLoad,
  handleDocSave,
  handleObjectDelete,
  handleObjectGet,
  handleObjectPut,
} from './handlers/docs'

/** Endpoint akun tidak butuh autentikasi (register/login) atau mengurus sesinya sendiri. */
const AUTH_PATHS = new Set(['/api/auth/register', '/api/auth/login', '/api/auth/logout', '/api/auth/me'])

// isAuthRequired didefinisikan SEKALI di server/utils/helpers.ts dan
// dipakai router + /api/auth/me (lihat helpers.isAuthRequired).

/** Endpoint LLM mahal yang di-rate-limit per user/IP. */
const LLM_PATHS = new Set([
  '/api/prompt/generate',
  '/api/story/opening',
  '/api/story/architect',
  '/api/story/auto',
  '/api/chat/summarize',
  '/api/world/pulse',
  '/api/world/update',
  '/api/provider/test',
])

/**
 * Autentikasi: sesi login (cookie) > token API statis (env) > (opsional) 'default'.
 * - Cookie sesi valid  -> user pemilik sesi (data per-akun nyata).
 * - Token statis dikonfigurasi -> wajib token yang valid.
 * - YUME_REQUIRE_AUTH=1 tanpa sesi/token -> 401 (tidak pernah 'default').
 * - Tanpa konfigurasi apa pun -> 'default' untuk pengembangan lokal
 *   (perilaku lama, didokumentasikan sebagai mode tanpa-auth).
 */
async function resolveAuth(event: any) {
  const required = String(process.env.YUME_API_TOKEN || '').trim()
  const users = tokenUserMap()
  const fallbackUser = safeUser(process.env.YUME_DEFAULT_USER || 'default', 'default')

  // 1) Sesi login dari cookie HttpOnly.
  const sessionToken = readSessionToken(event)
  if (sessionToken) {
    const user = await getUserBySession(sessionToken)
    if (user) {
      event.context.yumeUser = user.id
      event.context.yumeAccount = user
      return user.id
    }
    // Cookie ada tapi sesi tidak valid: anggap belum login, jatuh ke aturan di bawah.
  }

  // 2) Token API statis (kompatibilitas dengan klien lama / script).
  const token = readApiToken(event)
  if (required) {
    if (!token || !timingSafeStringEqual(token, required)) throw httpError('token API tidak valid', 401)
    event.context.yumeUser = users[token] || fallbackUser
    return event.context.yumeUser
  }
  if (token) {
    if (!users[token]) throw httpError('token API tidak valid', 401)
    event.context.yumeUser = users[token]
    return event.context.yumeUser
  }

  // 3) Mode wajib-auth: tanpa sesi/token yang valid selalu 401.
  if (isAuthRequired()) {
    throw httpError('login diperlukan', 401)
  }

  // 4) Tanpa konfigurasi apa pun: user 'default' (pengembangan lokal tanpa login).
  if (!Object.keys(users).length) {
    event.context.yumeUser = fallbackUser
    return fallbackUser
  }
  throw httpError('token API tidak valid', 401)
}

// Tabel route: path -> handler. Setiap handler tinggal di file domainnya
// sendiri (server/api/handlers/*) sehingga mudah ditest per-endpoint.
const ROUTES: Record<string, (event: any) => Promise<any>> = {
  '/api/auth/register': handleRegister,
  '/api/auth/login': handleLogin,
  '/api/auth/logout': handleLogout,
  '/api/auth/me': handleMe,

  '/api/prompt/generate': handlePromptGenerate,

  '/api/story/opening': handleStoryOpening,
  '/api/story/architect': handleStoryArchitect,
  '/api/story/auto': handleStoryAuto,

  '/api/chat/summarize': handleChatSummarize,

  '/api/world/pulse': handleWorldPulse,
  '/api/world/update': handleWorldUpdate,

  '/api/provider/test': handleProviderTest,
  '/api/models/list': handleModelsList,
  '/api/keys/save': handleKeysSave,
  '/api/keys/list': handleKeysList,
  '/api/keys/delete': handleKeysDelete,

  '/api/object/put': handleObjectPut,
  '/api/object/get': handleObjectGet,
  '/api/object/delete': handleObjectDelete,

  '/api/doc/save': handleDocSave,
  '/api/doc/load': handleDocLoad,
  '/api/doc/delete': handleDocDelete,
  '/api/doc/list': handleDocList,
  '/api/doc/list-data': handleDocListData,
  '/api/doc/list-chats': handleDocListChats,
  '/api/doc/cleanup-chats': handleDocCleanupChats,
  '/api/doc/like': handleDocLike,
}

export default defineEventHandler(async (event) => {
  const path = getRequestURL(event).pathname
  setHeader(event, 'X-Content-Type-Options', 'nosniff')
  setHeader(event, 'Referrer-Policy', 'no-referrer')
  setHeader(event, 'Cache-Control', 'no-store')

  if (event.method !== 'POST') {
    setResponseStatus(event, 404)
    return { error: 'not found' }
  }

  // Endpoint akun mengurus autentikasinya sendiri.
  if (!AUTH_PATHS.has(path)) {
    try {
      await resolveAuth(event)
    } catch (error: any) {
      setResponseStatus(event, error.status || 401)
      return { error: error.message }
    }
  }

  // Rate-limit endpoint LLM mahal per user (fallback IP di mode tanpa-auth).
  if (LLM_PATHS.has(path)) {
    const key = String(event.context?.yumeUser || clientIp(event))
    const gate = checkRateLimit('llm', key, LLM_RATE_LIMIT, LLM_RATE_WINDOW_MS)
    if (!gate.allowed) {
      setHeader(event, 'Retry-After', String(gate.retryAfterSeconds))
      setResponseStatus(event, 429)
      return { error: 'terlalu banyak permintaan, coba lagi nanti' }
    }
  }

  const length = Number(getHeader(event, 'content-length') || 0)
  if (length > MAX_BODY_BYTES) {
    setResponseStatus(event, 413)
    return { error: 'payload terlalu besar' }
  }

  const handler = ROUTES[path]
  if (!handler) {
    setResponseStatus(event, 404)
    return { error: 'not found' }
  }
  try {
    return await handler(event)
  } catch (error: any) {
    setResponseStatus(event, error.status || 500)
    return { error: error.message }
  }
})
