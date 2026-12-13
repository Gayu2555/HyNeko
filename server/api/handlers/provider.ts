import { setResponseStatus } from 'h3'
import { isOpenAICompatible, resolveBaseUrl } from '~~/packages/st-core/src/index.js'
import { deleteApiKey, listApiKeys, saveApiKey } from '~~/packages/st-core/src/api-keys.js'
import { completeText } from '../../utils/llm'
import { httpError, safeUrl } from '../../utils/security'
import { pinnedFetch } from '../../utils/pinned-fetch'
import { currentUser, readJson, requireDb, resolveApiKey } from '../../utils/helpers'

export async function handleProviderTest(event: any) {
  try {
    const body = await readJson(event)
    const provider = String(body.provider || 'openai')
    const apiKey = await resolveApiKey(currentUser(event), provider, body.api_key || '', body.use_saved_key !== false)
    const text = await completeText({
      provider,
      customUrl: String(body.custom_url || ''),
      apiKey,
      model: String(body.model || 'gpt-4o-mini'),
      maxTokens: 8,
      temperature: 0,
    }, [{ role: 'user', content: 'Reply with OK.' }])
    if (!text) return { ok: false, error: 'tidak ada respons dari provider (cek URL, key, model)' }
    return { ok: true, text: text.slice(0, 60) }
  } catch (error: any) {
    setResponseStatus(event, error.status || 502)
    return { ok: false, error: error.message }
  }
}

export async function handleModelsList(event: any) {
  try {
    const body = await readJson(event)
    const provider = String(body.provider || 'openai')
    if (!isOpenAICompatible(provider)) throw httpError('daftar model router hanya untuk provider OpenAI-compatible', 400)
    const apiKey = await resolveApiKey(currentUser(event), provider, body.api_key || '', body.use_saved_key !== false)
    const base = resolveBaseUrl(provider, body.custom_url || '')
    if (!base) throw httpError('Custom URL router wajib diisi', 400)
    const response = await pinnedFetch(`${safeUrl(base)}/models`, {
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
      signal: AbortSignal.timeout(20000),
    })
    if (!response.ok) {
      const detail = await response.text().catch(() => '')
      console.error(`[models] router ${response.status}: ${detail.slice(0, 800)}`)
      throw httpError('router tidak dapat dihubungi', 502)
    }
    const data = await response.json()
    const raw = Array.isArray(data) ? data : data?.data || data?.models || []
    const models = raw
      .map((entry: any) => typeof entry === 'string'
        ? { id: entry, name: entry }
        : { id: String(entry.id || entry.name || entry.model || ''), name: String(entry.name || entry.id || ''), provider: String(entry.provider || entry.owned_by || '') })
      .filter((entry: any) => entry.id)
    return { models }
  } catch (error: any) {
    setResponseStatus(event, error.status || 502)
    return { error: error.message }
  }
}

export async function handleKeysSave(event: any) {
  if (!requireDb(event)) return { error: 'database belum siap (periksa env PostgreSQL)' }
  const body = await readJson(event)
  return await saveApiKey(currentUser(event), body.provider, body.api_key ?? body.apiKey, body.label)
}

export async function handleKeysList(event: any) {
  if (!requireDb(event)) return { error: 'database belum siap (periksa env PostgreSQL)' }
  await readJson(event)
  return await listApiKeys(currentUser(event))
}

export async function handleKeysDelete(event: any) {
  if (!requireDb(event)) return { error: 'database belum siap (periksa env PostgreSQL)' }
  const body = await readJson(event)
  return await deleteApiKey(currentUser(event), body.provider)
}
