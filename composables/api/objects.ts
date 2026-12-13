// Object storage (MinIO/S3) + cache data-URL gambar.
// Dipecah dari useApi.ts. Dulu getObjectDataUrl mengunduh base64 penuh
// di setiap panggilan dari 7 tempat tanpa cache bersama. Kini hasil
// di-cache per key seumur sesi aplikasi (invalidate saat put/delete
// dan saat key berganti pengguna — dimensi cache menyertakan sesi).

import type { ApiClient } from './client'

export interface ObjectsApi {
  putObject(key: string, dataBase64: string, contentType?: string): Promise<any>
  getObject(key: string): Promise<{ data?: string }>
  deleteObject(key: string): Promise<any>
  getObjectDataUrl(key: string): Promise<string>
  uploadAvatar(file: File, name: string): Promise<string>
  invalidateObjectCache(key?: string): void
}

const AVATAR_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif'])
const MAX_AVATAR_BYTES = 15 * 1024 * 1024

// Cache module-level: key object -> data URL. Dimensi sesi disertakan
// agar setelah logout/login pengguna lain tidak membaca cache orang lain.
const dataUrlCache = new Map<string, string>()
let cacheSessionKey = ''

function currentCacheKey(objectKey: string): string {
  return `${cacheSessionKey}::${objectKey}`
}

export function invalidateObjectCache(key?: string) {
  if (key) dataUrlCache.delete(currentCacheKey(key))
  else dataUrlCache.clear()
}

/** Panggil saat sesi berganti (login/logout) agar cache tidak bocor antar-akun. */
export function resetObjectCacheForSession(sessionId: string) {
  cacheSessionKey = String(sessionId || '')
  dataUrlCache.clear()
}

export function createObjectsApi(client: ApiClient): ObjectsApi {
  const { api } = client

  const putObject = (key: string, dataBase64: string, contentType = 'application/octet-stream') =>
    api('/api/object/put', { key, data: dataBase64, contentType }).then((result) => {
      invalidateObjectCache(key)
      return result
    })
  const getObject = (key: string) =>
    api<{ data?: string }>('/api/object/get', { key })
  const deleteObject = (key: string) =>
    api('/api/object/delete', { key }).then((result) => {
      invalidateObjectCache(key)
      return result
    })

  async function getObjectDataUrl(key: string): Promise<string> {
    if (!key) return ''
    if (/^(data:|blob:|https?:)/.test(key)) return key
    const cacheKey = currentCacheKey(key)
    const cached = dataUrlCache.get(cacheKey)
    if (cached) return cached
    const { data } = await getObject(key)
    if (!data) return ''
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
    let type = 'image/png'
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) type = 'image/jpeg'
    else if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) type = 'image/gif'
    else if (bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) type = 'image/webp'
    const url = `data:${type};base64,${data}`
    dataUrlCache.set(cacheKey, url)
    return url
  }

  async function uploadAvatar(file: File, name: string) {
    if (!AVATAR_TYPES.has(file.type)) throw new Error('tipe gambar tidak diizinkan')
    if (file.size > MAX_AVATAR_BYTES) throw new Error('ukuran gambar maksimal 15 MB')
    const bytes = new Uint8Array(await file.arrayBuffer())
    let binary = ''
    const chunk = 0x8000
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
    }
    const base64 = btoa(binary)
    const key = `avatars/${name.replace(/[^A-Za-z0-9._-]/g, '_')}`
    await putObject(key, base64, file.type)
    return key
  }

  return { putObject, getObject, deleteObject, getObjectDataUrl, uploadAvatar, invalidateObjectCache }
}
