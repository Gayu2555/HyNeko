export type ToastTone = 'info' | 'success' | 'error'

export interface ToastItem {
  id: string
  text: string
  tone: ToastTone
}

/** Daftar notifikasi yang sedang tampil. */
export const useToastList = () => useState<ToastItem[]>('toast-list', () => [])

/** Notifikasi singkat untuk hasil aksi (ikon yang sebelumnya hanya dummy). */
export function useToast() {
  const toasts = useToastList()
  const show = (text: string, tone: ToastTone = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    toasts.value = [...toasts.value, { id, text, tone }]
    setTimeout(() => {
      toasts.value = toasts.value.filter((t) => t.id !== id)
    }, 2600)
  }
  return { toasts, show }
}
