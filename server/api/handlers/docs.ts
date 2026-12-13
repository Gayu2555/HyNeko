import { setResponseStatus } from 'h3'
import { deleteObject, getObject, putObject, scopedObjectKey } from '~~/packages/st-core/src/object-store.js'
import { countLikes, deleteChatsWithoutPlot, deleteDoc, getDoc, getDocWithMeta, listChatsMeta, listData, listDocs, relatedDocTypes, saveDoc, toggleLike } from '~~/packages/st-core/src/store.js'
import { httpError, validKey, validateUpload } from '../../utils/security'
import { currentUser, denyApiKeyDoc, readJson, requireDb, requireFields, requireObjectStore } from '../../utils/helpers'

export async function handleObjectPut(event: any) {
  if (!requireObjectStore(event)) return { error: 'object storage belum siap (periksa env AWS_* / MinIO)' }
  const body = await readJson(event)
  const { buf, contentType } = validateUpload(body)
  const key = scopedObjectKey(currentUser(event), body.key)
  await putObject(key, buf, contentType)
  return { ok: true }
}

export async function handleObjectGet(event: any) {
  if (!requireObjectStore(event)) return { error: 'object storage belum siap (periksa env AWS_* / MinIO)' }
  const body = await readJson(event)
  if (!validKey(body.key)) throw httpError('key tidak valid', 400)
  // Baca HANYA dari namespace milik user yang terautentikasi.
  // Objek lama (key mentah) tanpa namespace hanya dapat dibaca user
  // 'default' — fallback mentah untuk user lain justru membuka akses
  // lintas pengguna, jadi sengaja tidak disediakan.
  const obj = await getObject(scopedObjectKey(currentUser(event), body.key))
  return obj ? { data: obj.toString('base64') } : {}
}

export async function handleObjectDelete(event: any) {
  if (!requireObjectStore(event)) return { error: 'object storage belum siap (periksa env AWS_* / MinIO)' }
  const body = await readJson(event)
  if (!validKey(body.key)) throw httpError('key tidak valid', 400)
  const user = currentUser(event)
  await deleteObject(scopedObjectKey(user, body.key))
  return { ok: true }
}

export async function handleDocSave(event: any) {
  if (!requireDb(event)) return { error: 'database belum siap (periksa env PostgreSQL)' }
  const body = await readJson(event)
  requireFields(body, ['type', 'id'])
  denyApiKeyDoc(body)
  const expected = body.expected_updated_at === undefined ? undefined : Number(body.expected_updated_at)
  const result = await saveDoc(currentUser(event), body.type, body.id, body.data, expected)
  return { ok: true, updatedAt: result?.updatedAt }
}

export async function handleDocLoad(event: any) {
  if (!requireDb(event)) return { error: 'database belum siap (periksa env PostgreSQL)' }
  const body = await readJson(event)
  requireFields(body, ['type', 'id'])
  denyApiKeyDoc(body)
  if (body.with_meta) {
    const row = await getDocWithMeta(currentUser(event), body.type, body.id)
    return row ? { data: row.data, updatedAt: row.updatedAt } : { data: {}, updatedAt: 0 }
  }
  return (await getDoc(currentUser(event), body.type, body.id)) ?? {}
}

export async function handleDocDelete(event: any) {
  if (!requireDb(event)) return { error: 'database belum siap (periksa env PostgreSQL)' }
  const body = await readJson(event)
  requireFields(body, ['type', 'id'])
  denyApiKeyDoc(body)
  const user = currentUser(event)
  // Hapus berantai: plot/story -> chat + metadata + world state; chat ->
  // metadata + world state. Tanpa ini chat tetap muncul di daftar.
  for (const related of relatedDocTypes(body.type)) {
    await deleteDoc(user, related, body.id).catch(() => {})
  }
  await deleteDoc(user, body.type, body.id)
  return { ok: true }
}

export async function handleDocList(event: any) {
  if (!requireDb(event)) return { error: 'database belum siap (periksa env PostgreSQL)' }
  const body = await readJson(event)
  requireFields(body, ['type'])
  denyApiKeyDoc(body)
  return await listDocs(currentUser(event), body.type)
}

/** Seluruh dokumen satu type + updatedAt + liked dalam satu query (anti N+1). */
export async function handleDocListData(event: any) {
  if (!requireDb(event)) return { error: 'database belum siap (periksa env PostgreSQL)' }
  const body = await readJson(event)
  requireFields(body, ['type'])
  denyApiKeyDoc(body)
  return await listData(currentUser(event), body.type)
}

export async function handleDocListChats(event: any) {
  if (!requireDb(event)) return { error: 'database belum siap (periksa env PostgreSQL)' }
  const body = await readJson(event)
  void body
  return await listChatsMeta(currentUser(event))
}

export async function handleDocCleanupChats(event: any) {
  if (!requireDb(event)) return { error: 'database belum siap (periksa env PostgreSQL)' }
  return { deleted: await deleteChatsWithoutPlot(currentUser(event)) }
}

export async function handleDocLike(event: any) {
  if (!requireDb(event)) return { error: 'database belum siap (periksa env PostgreSQL)' }
  const body = await readJson(event)
  requireFields(body, ['id'])
  denyApiKeyDoc(body)
  const user = currentUser(event)
  const plotId = String(body.id)
  const type = body.type === 'story' ? 'story' : 'plot'
  // Like disimpan di dokumen terpisah; dokumen plot tidak pernah ditulis,
  // sehingga suntingan plot yang belum disimpan tidak bisa tertimpa.
  const result = await toggleLike(user, plotId)
  const plotDoc = await getDoc(user, type, plotId).catch(() => null)
  return { liked: result.liked, likes: countLikes(plotDoc, result.liked) }
}
