<script setup lang="ts">
import { ChevronRight, Gem, LogOut, MessageSquarePlus, Trash2, UserRound, SlidersHorizontal, Bookmark, Camera, Zap, History } from 'lucide-vue-next'

const open = defineModel<boolean>({ default: false })
const emit = defineEmits(['new', 'delete', 'leave', 'bookmarks', 'capture', 'charge', 'continue', 'profile', 'response-options'])
const profile = useProfile()
const pieces = usePieces()
const { show } = useToast()
const responseOptions = ref(false)

const run = async (ev: 'new' | 'delete' | 'leave' | 'bookmarks' | 'capture') => {
  if (ev === 'delete') {
    const ok = await confirmDialog({
      title: 'Hapus chat?',
      message: 'Chat ini akan dihapus permanen dan tidak bisa dikembalikan.',
      confirmLabel: 'Hapus',
      cancelLabel: 'Batal',
      tone: 'danger',
    })
    if (!ok) return
  }
  open.value = false
  emit(ev)
}

function toggleResponseOptions() {
  responseOptions.value = !responseOptions.value
  emit('response-options', responseOptions.value)
  show(responseOptions.value ? 'Response options enabled' : 'Response options disabled')
}
</script>

<template>
  <Transition
    enter-active-class="transition duration-200" enter-from-class="opacity-0" leave-active-class="transition duration-150" leave-to-class="opacity-0"
  >
    <div v-if="open" class="fixed inset-0 z-50 flex justify-end bg-black/50" @click.self="open = false">
      <aside class="flex h-full w-[78%] max-w-[360px] flex-col bg-[#212121]" aria-label="Chat menu">
        <div class="m-3 flex items-center justify-between rounded-xl bg-[#2c2c2c] p-3">
          <span class="flex items-center gap-2 font-bold"><Gem :size="16" class="text-violet-400" /> {{ pieces }}</span>
          <button class="flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-bold" @click="open = false; emit('charge')">
            <Zap :size="14" fill="currentColor" /> Charge
          </button>
        </div>

        <div class="min-h-0 flex-1 overflow-y-auto px-5 text-[15px] font-semibold">
          <button class="block w-full py-3 text-left" @click="run('new')">
            <span class="flex items-center gap-2"><MessageSquarePlus :size="16" class="text-muted" /> Save Chat / New Chat</span>
            <span class="mt-0.5 block text-xs font-normal text-muted">You can save your current progress and start again</span>
          </button>
          <button class="flex w-full items-center justify-between py-3" @click="open = false; emit('continue')">
            <span class="flex items-center gap-2"><History :size="16" class="text-muted" /> Continue Past Chats</span>
            <ChevronRight :size="16" class="text-muted" />
          </button>
          <button class="flex w-full items-center justify-between py-3 text-red-400" @click="run('delete')">
            <span class="flex items-center gap-2"><Trash2 :size="16" /> Delete Chat</span>
          </button>

          <div class="my-2 border-t border-line" />
          <button class="flex w-full items-center justify-between py-3" @click="open = false; emit('profile')">
            <span class="flex items-center gap-2"><UserRound :size="16" class="text-muted" /> Chat Profile</span>
            <span class="flex items-center gap-1 text-sm font-normal text-muted">{{ profile.nickname }} <ChevronRight :size="16" /></span>
          </button>
          <button class="flex w-full items-center justify-between py-3" @click="toggleResponseOptions">
            <span class="flex items-center gap-2"><SlidersHorizontal :size="16" class="text-muted" /> Response Options</span>
            <span class="flex items-center gap-1 text-sm font-normal" :class="responseOptions ? 'text-emerald-400' : 'text-muted'">
              {{ responseOptions ? 'Enabled' : 'Disabled' }} <ChevronRight :size="16" />
            </span>
          </button>

          <div class="my-2 border-t border-line" />
          <button class="flex w-full items-center gap-2 py-3 text-left" @click="run('bookmarks')">
            <Bookmark :size="16" class="text-muted" /> Bookmarks
          </button>
          <button class="flex w-full items-center gap-2 py-3 text-left" @click="run('capture')">
            <Camera :size="16" class="text-muted" /> Capture Chat
          </button>
        </div>

        <button class="flex items-center gap-3 bg-[#2a2a2a] px-5 py-4 text-left font-semibold text-[#aaa]" @click="run('leave')">
          <LogOut :size="18" /> Leave Chatroom
        </button>
      </aside>
    </div>
  </Transition>
</template>
