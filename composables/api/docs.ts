// Dokumen generik + persistensi chat + akun.
// Dipecah dari useApi.ts. Catatan multi-user: parameter `user` SENGAJA
// tidak lagi dikirim dari klien — server menentukan user dari sesi
// login/token statis (resolveAuth) dan mengabaikan field body lama.
// Hardcode 'default' sebelumnya hanya menutupi bug sesi tidak valid.

import type { ApiClient } from './client'
import type { AccountUser } from './shared'

export interface DocsApi {
  saveChat(id: string, messages: any[]): Promise<any>
  loadChat(id: string): Promise<any[]>
  listChats(): Promise<string[]>
  deleteChat(id: string): Promise<any>
  saveChatMeta(id: string, meta: { title?: string; summary?: string; summaryUpto?: number }): Promise<any>
  loadChatMeta(id: string): Promise<{ title?: string; summary?: string; summaryUpto?: number }>
  saveChatTitle(id: string, title: string): Promise<any>
  loadChatTitle(id: string): Promise<{ title?: string; summary?: string; summaryUpto?: number }>
  listChatsMeta(): Promise<{ id: string; title: string; preview?: string; coverClass?: string; coverImage?: string; avatar?: string }[]>
  cleanupChatsWithoutPlot(): Promise<any>
  saveDoc(type: string, id: string, data: any, expectedUpdatedAt?: number): Promise<{ ok: boolean; updatedAt?: number }>
  loadDoc(type: string, id: string): Promise<any>
  loadDocWithMeta(type: string, id: string): Promise<{ data: any; updatedAt: number }>
  listDocs(type: string): Promise<string[]>
  listData(type: string): Promise<{ id: string; data: any; updatedAt: number; liked?: boolean }[]>
  deleteDoc(type: string, id: string): Promise<any>
  toggleLike(type: string, id: string): Promise<{ liked: boolean; likes: number }>
  registerAccount(input: { email: string; username: string; password: string; birthDate: string }): Promise<{ user: AccountUser; inheritedDefault: boolean }>
  loginAccount(email: string, password: string): Promise<{ user: AccountUser }>
  logoutAccount(): Promise<{ ok: boolean }>
  fetchMe(): Promise<{ user: AccountUser | null; loggedIn: boolean; authRequired?: boolean }>
}

export function createDocsApi(client: ApiClient, bumpChatRevision: () => void): DocsApi {
  const { api } = client

  const saveChat = async (id: string, messages: any[]) => {
    const result = await api('/api/doc/save', { type: 'chat', id, data: messages })
    bumpChatRevision()
    return result
  }
  const loadChat = (id: string) =>
    api<any[]>('/api/doc/load', { type: 'chat', id })
  const listChats = () =>
    api<string[]>('/api/doc/list', { type: 'chat' })
  const deleteChat = async (id: string) => {
    const result = await api('/api/doc/delete', { type: 'chat', id })
    bumpChatRevision()
    return result
  }

  const saveChatMeta = async (id: string, meta: { title?: string; summary?: string; summaryUpto?: number }) => {
    const result = await api('/api/doc/save', { type: 'chat_meta', id, data: meta })
    bumpChatRevision()
    return result
  }
  const loadChatMeta = (id: string) =>
    api<{ title?: string; summary?: string; summaryUpto?: number }>('/api/doc/load', { type: 'chat_meta', id })
  const saveChatTitle = async (id: string, title: string) => {
    const existing = await loadChatMeta(id).catch(() => ({} as { title?: string; summary?: string; summaryUpto?: number }))
    return saveChatMeta(id, { ...existing, title })
  }
  const loadChatTitle = loadChatMeta
  const listChatsMeta = () =>
    api<{ id: string; title: string; preview?: string; coverClass?: string; coverImage?: string; avatar?: string }[]>('/api/doc/list-chats', {})
  const cleanupChatsWithoutPlot = async () => {
    const result = await api<{ deleted: number }>('/api/doc/cleanup-chats', {})
    bumpChatRevision()
    return result
  }

  const saveDoc = (type: string, id: string, data: any, expectedUpdatedAt?: number) =>
    api<{ ok: boolean; updatedAt?: number }>('/api/doc/save', {
      type, id, data,
      ...(expectedUpdatedAt ? { expected_updated_at: expectedUpdatedAt } : {}),
    })
  const loadDoc = (type: string, id: string) =>
    api<any>('/api/doc/load', { type, id })
  const loadDocWithMeta = (type: string, id: string) =>
    api<{ data: any; updatedAt: number }>('/api/doc/load', { type, id, with_meta: true })
  const listDocs = (type: string) =>
    api<string[]>('/api/doc/list', { type })
  // Satu request untuk seluruh koleksi + status like (anti N+1).
  const listData = (type: string) =>
    api<{ id: string; data: any; updatedAt: number; liked?: boolean }[]>('/api/doc/list-data', { type })
  const deleteDoc = async (type: string, id: string) => {
    const result = await api('/api/doc/delete', { type, id })
    if (type === 'plot' || type === 'story' || type === 'chat') bumpChatRevision()
    return result
  }
  const toggleLike = (type: string, id: string) =>
    api<{ liked: boolean; likes: number }>('/api/doc/like', { type, id })

  const registerAccount = (input: { email: string; username: string; password: string; birthDate: string }) =>
    api<{ user: AccountUser; inheritedDefault: boolean }>('/api/auth/register', input)
  const loginAccount = (email: string, password: string) =>
    api<{ user: AccountUser }>('/api/auth/login', { email, password })
  const logoutAccount = () => api<{ ok: boolean }>('/api/auth/logout', {})
  const fetchMe = () => api<{ user: AccountUser | null; loggedIn: boolean; authRequired?: boolean }>('/api/auth/me', {})

  return {
    saveChat, loadChat, listChats, deleteChat,
    saveChatMeta, loadChatMeta, saveChatTitle, loadChatTitle,
    listChatsMeta, cleanupChatsWithoutPlot,
    saveDoc, loadDoc, loadDocWithMeta, listDocs, listData, deleteDoc, toggleLike,
    registerAccount, loginAccount, logoutAccount, fetchMe,
  }
}
