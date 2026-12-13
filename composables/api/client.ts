// HTTP client RPC-over-POST ke Nitro.
// Dipecah dari useApi.ts: hanya urusan fetch, header token, error banner.

import type { SharedApiState } from './shared'

export interface ApiClient {
  api<T = any>(path: string, body: any, options?: { signal?: AbortSignal }): Promise<T>
  setError(message: string): void
  ping(): Promise<boolean>
}

export function createApiClient(shared: SharedApiState, setErrorCallback: (message: string) => void): ApiClient {
  const { base, apiToken } = shared

  function authHeaders(): Record<string, string> {
    return apiToken.value ? { 'X-Yume-Token': apiToken.value } : {}
  }

  function setError(message: string) {
    setErrorCallback(message)
  }

  async function ping(): Promise<boolean> {
    const res = await fetch(`${base.value.replace(/\/$/, '')}/version`, { headers: authHeaders(), credentials: 'include' })
    return res.ok
  }

  async function api<T = any>(path: string, body: any, options: { signal?: AbortSignal } = {}): Promise<T> {
    let res: Response
    try {
      res = await fetch(`${base.value.replace(/\/$/, '')}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify(body),
        signal: options.signal,
        // Cookie sesi (HttpOnly) dikirim agar login tetap berlaku lintas origin.
        credentials: 'include',
      })
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') throw e
      const message = `tidak dapat menghubungi server (${base.value || 'same-origin'}): ${e instanceof Error ? e.message : String(e)}. Jalankan "npm run dev".`
      setError(message)
      throw new Error(message)
    }

    if (!res.ok) {
      const raw = await res.text().catch(() => '')
      let message = `HTTP ${res.status}`
      if (raw) {
        try {
          const parsed = JSON.parse(raw)
          message = parsed?.detail || parsed?.error || message
        } catch {
          message = `${message}: ${raw.slice(0, 200)}`
        }
      }
      setError(message)
      throw new Error(message)
    }

    const text = await res.text()
    setError('')
    if (!text) return {} as T
    try {
      return JSON.parse(text) as T
    } catch {
      throw new Error(`respons server bukan JSON: ${text.slice(0, 160)}`)
    }
  }

  return { api, setError, ping }
}
