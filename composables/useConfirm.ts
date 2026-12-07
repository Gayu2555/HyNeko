import { reactive } from 'vue'

export type ConfirmTone = 'default' | 'danger'

export interface ConfirmOptions {
  title?: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  tone?: ConfirmTone
}

interface ConfirmState {
  open: boolean
  title: string
  message: string
  confirmLabel: string
  cancelLabel: string
  tone: ConfirmTone
}

const state = reactive<ConfirmState>({
  open: false,
  title: 'Konfirmasi',
  message: '',
  confirmLabel: 'Lanjut',
  cancelLabel: 'Batal',
  tone: 'default',
})

let resolver: ((value: boolean) => void) | null = null

export function confirmDialog(input: ConfirmOptions | string): Promise<boolean> {
  if (resolver) {
    resolver(false)
    resolver = null
  }
  const options: ConfirmOptions = typeof input === 'string' ? { message: input } : input
  state.open = true
  state.title = options.title || 'Konfirmasi'
  state.message = options.message
  state.confirmLabel = options.confirmLabel || 'Lanjut'
  state.cancelLabel = options.cancelLabel || 'Batal'
  state.tone = options.tone || 'default'
  return new Promise((resolve) => {
    resolver = resolve
  })
}

export function useConfirm() {
  return {
    state,
    accept() {
      if (!state.open) return
      state.open = false
      resolver?.(true)
      resolver = null
    },
    cancel() {
      if (!state.open) return
      state.open = false
      resolver?.(false)
      resolver = null
    },
  }
}
