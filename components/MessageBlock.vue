<script setup lang="ts">
import { computed, ref } from 'vue'
import { Pencil, Trash2 } from 'lucide-vue-next'
import type { ChatMessage } from '~/utils/types'
import type { Speaker } from '~/utils/chatRender'
import { parseInlineMarkdown, parseMessageSegments, splitInlineSegments, splitSpeakerBlocks } from '~/utils/chatRender'

const props = defineProps<{
  message: ChatMessage
  userName?: string
  userAvatar?: string
  charAvatar?: string
  speakers?: Speaker[]
  mainSpeaker?: string
  streaming?: boolean
  editing?: boolean
  editText?: string
  showName?: boolean
}>()

const emit = defineEmits<{
  'start-edit': []
  'update-text': [value: string]
  'update:edit-text': [value: string]
  save: []
  cancel: []
  delete: []
}>()

type SourceBlock = { speaker: string; prefix: string; text: string }
type RenderGroup = { speaker: string; blocks: (SourceBlock & { index: number })[]; rendered: ReturnType<typeof renderSegments> }

function renderSegments(text: string) {
  return splitInlineSegments(text, 'action').map((segment) => ({ ...segment, tokens: parseInlineMarkdown(segment.text) }))
}

const segments = computed(() => parseMessageSegments(props.message.text, props.message.role))
const renderedSegments = computed(() => segments.value.map((segment) => ({ ...segment, tokens: parseInlineMarkdown(segment.text) })))
const mainName = computed(() => String(props.mainSpeaker || props.message.name || '').trim())
const sourceBlocks = computed<SourceBlock[]>(() => {
  if (props.message.role !== 'character') return []
  return splitSpeakerBlocks(props.message.text, props.speakers || [], {
    main: mainName.value,
    streaming: props.streaming,
  }) as SourceBlock[]
})
const displayGroups = computed<RenderGroup[]>(() => {
  if (props.message.role !== 'character') return []
  /** @type {RenderGroup[]} */
  const groups: RenderGroup[] = []
  sourceBlocks.value.forEach((block, index) => {
    const entry = { ...block, index }
    const last = groups[groups.length - 1]
    if (last && last.speaker === block.speaker) last.blocks.push(entry)
    else groups.push({ speaker: block.speaker, blocks: [entry], rendered: [] })
  })
  return groups.map((group) => ({
    ...group,
    rendered: group.blocks.flatMap((block) => renderSegments(block.text)),
  }))
})
const emptyGroup = computed<RenderGroup[]>(() => [{
  speaker: mainName.value || props.message.name || '',
  blocks: [],
  rendered: renderedSegments.value,
}])
const visibleGroups = computed(() => (displayGroups.value.length ? displayGroups.value : emptyGroup.value))
const editingGroup = ref<number | null>(null)
const groupEditText = ref('')

function startGroupEdit(group: RenderGroup, index: number) {
  editingGroup.value = index
  groupEditText.value = group.blocks.map((block) => block.text).join('\n')
}

function cancelGroupEdit() {
  editingGroup.value = null
  groupEditText.value = ''
}

function applyBlocks(blocks: SourceBlock[]) {
  const text = blocks.map((block) => `${block.prefix}${block.text}`).join('\n').trim()
  if (!text) {
    emit('delete')
    return
  }
  emit('update-text', text)
}

function saveGroupEdit(group: RenderGroup, index: number) {
  if (editingGroup.value !== index) return
  const firstIndex = group.blocks[0]?.index ?? -1
  const dropped = new Set(group.blocks.map((block) => block.index))
  const next: SourceBlock[] = []
  sourceBlocks.value.forEach((block, blockIndex) => {
    if (blockIndex === firstIndex) next.push({ ...block, text: groupEditText.value.trim() })
    else if (!dropped.has(blockIndex)) next.push(block)
  })
  cancelGroupEdit()
  applyBlocks(next)
}

function deleteGroup(group: RenderGroup) {
  const dropped = new Set(group.blocks.map((block) => block.index))
  applyBlocks(sourceBlocks.value.filter((_, index) => !dropped.has(index)))
}
const userInitial = computed(() => (props.userName || 'U').trim().charAt(0).toUpperCase() || 'U')
const charInitial = computed(() => (props.message.name || 'C').trim().charAt(0).toUpperCase() || 'C')

function showGroupName(index: number) {
  return index === 0 ? props.showName !== false : true
}

function speakerEntry(speaker: string) {
  return (props.speakers || []).find((entry) =>
    entry.name === speaker || (entry.aliases || []).includes(speaker))
}

function avatarFor(speaker: string) {
  if (!speaker || speaker.toLowerCase() === mainName.value.toLowerCase()) return props.charAvatar
  return speakerEntry(speaker)?.avatar || ''
}

function initialFor(speaker: string) {
  return (speaker || props.message.name || 'C').trim().charAt(0).toUpperCase() || 'C'
}

/** Cast resmi (punya entri speakers berflag official, atau karakter utama pesan). */
function isOfficialSpeaker(speaker: string) {
  if (!speaker || speaker.toLowerCase() === mainName.value.toLowerCase()) return true
  const entry = speakerEntry(speaker)
  // Entri tanpa info official (kompatibilitas pemanggil lama) dianggap resmi
  // BILA punya PP; spawn NPC eksplisit official:false tidak pernah lingkaran.
  if (!entry) return false
  if (entry.official === false) return false
  return true
}

function onEditInput(event: Event) {
  emit('update:edit-text', (event.target as HTMLTextAreaElement).value)
}

const segmentClass: Record<string, string> = {
  speech: 'text-white/95',
  action: 'italic text-[#a8a8a8]',
  text: 'text-white/85',
}
</script>

<template>
  <!-- Narasi: tanpa bubble, italic abu, ikon ≡ kecil di kiri (gaya referensi). -->
  <div v-if="message.role === 'narration'" class="flex gap-2 px-1 text-[15px] italic leading-relaxed text-[#a3a3a3]">
    <span class="mt-1 shrink-0 select-none text-[13px] leading-none text-[#666]" aria-hidden="true">≡</span>
    <div class="min-w-0">
      <p v-for="(segment, index) in renderedSegments" :key="index" class="whitespace-pre-wrap">
        <span
          v-for="(token, tokenIndex) in segment.tokens"
          :key="tokenIndex"
          :class="{ 'font-bold': token.bold, 'italic': token.italic, 'font-mono text-[0.9em]': token.code }"
        >{{ token.text }}</span>
      </p>
    </div>
  </div>

  <div v-else-if="message.role === 'character'" class="space-y-2.5">
    <div v-if="editing" class="group flex gap-2.5">
      <img v-if="charAvatar" :src="charAvatar" alt="" class="h-9 w-9 shrink-0 rounded-full object-cover" />
      <div v-else class="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-rose-200 to-amber-300 text-xs font-bold text-black/70">{{ charInitial }}</div>
      <div class="min-w-0 max-w-[85%]">
        <p v-if="showName !== false" class="mb-1 text-xs text-muted">{{ message.name || 'Character' }}</p>
        <div class="flex flex-col gap-1">
          <textarea :value="editText" rows="3" class="rounded border border-line bg-card px-2 py-1 text-[15px] outline-none" @input="onEditInput" />
          <div class="flex gap-1">
            <button class="rounded bg-brand px-2 py-0.5 text-[10px]" @click="emit('save')">Simpan</button>
            <button class="rounded border border-line px-2 py-0.5 text-[10px]" @click="emit('cancel')">Batal</button>
          </div>
        </div>
      </div>
    </div>

    <template v-else>
      <div v-for="(group, groupIndex) in visibleGroups" :key="groupIndex" class="group flex gap-2.5">
        <!-- PP hanya untuk cast resmi yang punya foto. NPC spawn tanpa PP:
             TANPA lingkaran sama sekali (bubble tetap tampil, tanpa ident) —
             bukan lingkaran inisial. -->
        <img v-if="avatarFor(group.speaker)" :src="avatarFor(group.speaker)" alt="" class="h-9 w-9 shrink-0 rounded-full object-cover" />
        <div v-else-if="isOfficialSpeaker(group.speaker)" class="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-rose-200 to-amber-300 text-xs font-bold text-black/70">{{ initialFor(group.speaker) }}</div>
        <div class="min-w-0 max-w-[85%]">
          <p v-if="showGroupName(groupIndex)" class="mb-1 text-[13px] text-[#bdbdbd]">{{ group.speaker || message.name || 'Character' }}</p>
          <div class="relative rounded-2xl rounded-tl-md bg-[#2b2b2b] px-4 py-3 text-[15px] leading-relaxed">
            <div v-if="editingGroup === groupIndex" class="flex flex-col gap-1">
              <textarea v-model="groupEditText" rows="3" class="rounded border border-line bg-ink px-2 py-1 text-[15px] outline-none" />
              <div class="flex gap-1">
                <button class="rounded bg-brand px-2 py-0.5 text-[10px]" @click="saveGroupEdit(group, groupIndex)">Simpan</button>
                <button class="rounded border border-line px-2 py-0.5 text-[10px]" @click="cancelGroupEdit">Batal</button>
              </div>
            </div>
            <div v-else class="space-y-2">
              <p
                v-for="(segment, index) in group.rendered"
                :key="index"
                class="whitespace-pre-wrap"
                :class="segmentClass[segment.kind] || segmentClass.text"
              >
                <span
                  v-for="(token, tokenIndex) in segment.tokens"
                  :key="tokenIndex"
                  :class="{ 'font-bold': token.bold, 'italic': token.italic, 'line-through': token.strike, 'font-mono text-[0.9em]': token.code }"
                >{{ token.text }}</span>
              </p>
            </div>
            <div v-if="editingGroup !== groupIndex" class="absolute right-1 top-1 hidden gap-1 group-hover:flex">
              <button class="rounded bg-black/40 p-1" aria-label="Edit bubble" @click="startGroupEdit(group, groupIndex)"><Pencil :size="12" /></button>
              <button class="rounded bg-black/40 p-1 text-red-400" aria-label="Delete bubble" @click="deleteGroup(group)"><Trash2 :size="12" /></button>
            </div>
          </div>
        </div>
      </div>
    </template>
  </div>

  <div v-else class="group flex justify-end gap-2.5">
    <div class="min-w-0 max-w-[85%]">
      <p v-if="showName !== false" class="mb-1 text-right text-[13px] text-[#8ab4ff]">{{ message.name || userName || 'You' }}</p>
      <div v-if="editing" class="flex flex-col gap-1">
        <textarea :value="editText" rows="3" class="rounded border border-line bg-card px-2 py-1 text-[15px] outline-none" @input="onEditInput" />
        <div class="flex justify-end gap-1">
          <button class="rounded bg-brand px-2 py-0.5 text-[10px]" @click="emit('save')">Simpan</button>
          <button class="rounded border border-line px-2 py-0.5 text-[10px]" @click="emit('cancel')">Batal</button>
        </div>
      </div>
      <div v-else class="relative rounded-2xl rounded-tr-md bg-[#5b5bd6] px-4 py-3 text-[15px] leading-relaxed">
        <div class="space-y-2">
          <p
            v-for="(segment, index) in renderedSegments"
            :key="index"
            class="whitespace-pre-wrap"
            :class="segment.kind === 'action' ? 'italic text-white/70' : 'text-white'"
          >
            <span
              v-for="(token, tokenIndex) in segment.tokens"
              :key="tokenIndex"
              :class="{ 'font-bold': token.bold, 'italic': token.italic, 'font-mono text-[0.9em]': token.code }"
            >{{ token.text }}</span>
          </p>
        </div>
        <div class="absolute -left-1 top-1 hidden gap-1 group-hover:flex">
          <button class="rounded bg-black/40 p-1" aria-label="Edit message" @click="emit('start-edit')"><Pencil :size="12" /></button>
          <button class="rounded bg-black/40 p-1 text-red-400" aria-label="Delete message" @click="emit('delete')"><Trash2 :size="12" /></button>
        </div>
      </div>
    </div>
    <img v-if="userAvatar" :src="userAvatar" alt="" class="h-9 w-9 shrink-0 rounded-full object-cover" />
    <div v-else class="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-indigo-400 to-fuchsia-500 text-xs font-bold">{{ userInitial }}</div>
  </div>
</template>
