<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ImagePlus, Plus, Trash2 } from 'lucide-vue-next'
import { useApi } from '~/composables/useApi'
import { useToast } from '~/composables/useToast'
// @ts-ignore - pure JS metadata shared with the server engine
import { CAST_TABS, RELATIONSHIP_FIELDS, FACTION_FIELDS, removeCastCharacter } from '~~/packages/st-core/src/index.js'

const props = defineProps<{ data: any; tab: string }>()
const emit = defineEmits<{ 'update:tab': [string]; touch: [] }>()

const { uploadAvatar, getObjectDataUrl } = useApi()
const { show } = useToast()
const avatarCache = reactive<Record<string, string>>({})
const avatarInput = ref<HTMLInputElement | null>(null)
const uploadingIndex = ref(-1)
let pendingAvatarIndex = -1

const chars = computed<any[]>(() => Array.isArray(props.data?.characters) ? props.data.characters : [])
const relationships = computed<any[]>(() => Array.isArray(props.data?.relationships) ? props.data.relationships : [])
const factions = computed<any[]>(() => Array.isArray(props.data?.factions) ? props.data.factions : [])
const scenes = computed<any[]>(() => Array.isArray(props.data?.scenes) ? props.data.scenes : [])

const tabs = CAST_TABS as any[]
const relationshipKeys = (RELATIONSHIP_FIELDS as string[])
const factionKeys = (FACTION_FIELDS as string[])

function newId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

function label(key: string) {
  const spaced = key.replace(/([A-Z])/g, ' $1')
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

function touch() {
  emit('touch')
}

function avatarSrc(character: any) {
  const key = String(character?.avatar || '')
  return key ? avatarCache[key] || '' : ''
}

async function ensureAvatar(key: string) {
  if (!key || avatarCache[key]) return
  const url = await getObjectDataUrl(key).catch(() => '')
  if (url) avatarCache[key] = url
}

function ensureAvatars() {
  for (const character of chars.value) ensureAvatar(String(character?.avatar || ''))
}

onMounted(ensureAvatars)
watch(() => chars.value.map((character) => character.avatar || '').join('|'), ensureAvatars)

function pickAvatar(index: number) {
  pendingAvatarIndex = index
  avatarInput.value?.click()
}

// Cropper sebelum upload foto karakter (1:1).
const cropOpen = ref(false)
const cropSrc = ref('')
const cropSourceType = ref('')

function onAvatarFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (!props.data?.characters?.[pendingAvatarIndex]) return
  cropSrc.value = URL.createObjectURL(file)
  cropSourceType.value = file.type || ''
  cropOpen.value = true
}

function closeCropper() {
  cropOpen.value = false
  if (cropSrc.value.startsWith('blob:')) URL.revokeObjectURL(cropSrc.value)
  cropSrc.value = ''
}

async function onCropConfirm(file: File) {
  const index = pendingAvatarIndex
  closeCropper()
  const character = props.data?.characters?.[index]
  if (!character) return
  uploadingIndex.value = index
  try {
    const key = await uploadAvatar(file, `cast-${character.id || index}-${Date.now().toString(36)}`)
    character.avatar = key
    avatarCache[key] = URL.createObjectURL(file)
    touch()
    show('Foto karakter tersimpan', 'success')
  } catch (error) {
    show(error instanceof Error ? error.message : 'Gagal mengunggah foto', 'error')
  } finally {
    uploadingIndex.value = -1
  }
}

function clearAvatar(index: number) {
  const character = props.data?.characters?.[index]
  if (!character) return
  character.avatar = ''
  touch()
}

function blankCharacter() {
  return { id: newId('char'), name: '', role: '', status: 'active', description: '', avatar: '' }
}

function addCharacter() {
  if (!Array.isArray(props.data.characters)) props.data.characters = []
  props.data.characters.push(blankCharacter())
  touch()
}

function removeCharacter(index: number) {
  const character = props.data.characters?.[index]
  if (!character) return
  if (character.id) removeCastCharacter(props.data, character.id)
  else props.data.characters.splice(index, 1)
  touch()
}

function updateCharacter(index: number, key: string, event: Event) {
  const value = (event.target as HTMLInputElement | HTMLTextAreaElement).value
  if (props.data.characters[index]) props.data.characters[index][key] = value
  touch()
}

function charName(id: string) {
  return chars.value.find((character) => character.id === id)?.name || id || 'Unassigned'
}

function blankRelationship() {
  return {
    id: newId('rel'), sourceId: chars.value[0]?.id || '', targetId: chars.value[1]?.id || '',
    type: '', history: '', status: '', emotionalDynamics: '', mutualFeelings: '',
    hiddenFeelings: '', sharedSecrets: '', conflicts: '', development: '',
  }
}

function addRelationship() {
  if (!Array.isArray(props.data.relationships)) props.data.relationships = []
  props.data.relationships.push(blankRelationship())
  touch()
}

function removeRelationship(index: number) {
  props.data.relationships.splice(index, 1)
  touch()
}

function updateRelationship(index: number, key: string, event: Event) {
  const value = (event.target as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).value
  if (props.data.relationships[index]) props.data.relationships[index][key] = value
  touch()
}

function blankFaction() {
  return {
    id: newId('faction'), name: '', description: '', objectives: '', leadership: '',
    members: [], hierarchy: '', resources: '', alliances: [], rivalries: [], internalConflicts: '',
  }
}

function addFaction() {
  if (!Array.isArray(props.data.factions)) props.data.factions = []
  props.data.factions.push(blankFaction())
  touch()
}

function removeFaction(index: number) {
  props.data.factions.splice(index, 1)
  touch()
}

function updateFaction(index: number, key: string, event: Event) {
  const value = (event.target as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).value
  if (props.data.factions[index]) props.data.factions[index][key] = value
  touch()
}

function updateFactionList(index: number, key: string, event: Event) {
  const value = (event.target as HTMLInputElement).value.split(',').map((item) => item.trim()).filter(Boolean)
  if (props.data.factions[index]) props.data.factions[index][key] = value
  touch()
}

function toggleMember(index: number, id: string) {
  const faction = props.data.factions[index]
  if (!faction) return
  const members = Array.isArray(faction.members) ? faction.members : []
  const at = members.indexOf(id)
  if (at >= 0) members.splice(at, 1)
  else members.push(id)
  faction.members = members
  touch()
}

function blankScene() {
  return {
    id: newId('scene'), title: '', location: '', presentIds: [], absentIds: [], activeIds: [],
    events: '', context: '', entryConditions: '', exitConditions: '',
  }
}

function addScene() {
  if (!Array.isArray(props.data.scenes)) props.data.scenes = []
  props.data.scenes.push(blankScene())
  touch()
}

function removeScene(index: number) {
  props.data.scenes.splice(index, 1)
  touch()
}

function updateScene(index: number, key: string, event: Event) {
  const value = (event.target as HTMLInputElement | HTMLTextAreaElement).value
  if (props.data.scenes[index]) props.data.scenes[index][key] = value
  touch()
}

function toggleScene(index: number, key: string, id: string) {
  const scene = props.data.scenes[index]
  if (!scene) return
  const list = Array.isArray(scene[key]) ? scene[key] : []
  const at = list.indexOf(id)
  if (at >= 0) list.splice(at, 1)
  else list.push(id)
  scene[key] = list
  touch()
}

const inputClass = 'w-full rounded-lg border border-line bg-card px-2.5 py-2 text-xs outline-none focus:border-brand'
const areaClass = 'w-full resize-none rounded-lg border border-line bg-card px-2.5 py-2 text-xs outline-none focus:border-brand'
</script>

<template>
  <div class="space-y-3">
    <div class="flex gap-1.5 overflow-x-auto">
      <button
        v-for="entry in tabs"
        :key="entry.id"
        class="shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold"
        :class="tab === entry.id ? 'bg-brand text-white' : 'bg-panel text-muted'"
        @click="emit('update:tab', entry.id)"
      >
        {{ entry.label }}
        <span class="opacity-70">
          {{ entry.id === 'characters' ? chars.length : entry.id === 'relationships' ? relationships.length : entry.id === 'factions' ? factions.length : scenes.length }}
        </span>
      </button>
    </div>

    <!-- CHARACTERS -->
    <template v-if="tab === 'characters'">
      <p v-if="!chars.length" class="rounded-xl border border-dashed border-line px-3 py-5 text-center text-xs text-muted">Belum ada karakter. Tambah manual atau pakai saran AI.</p>
      <article v-for="(character, index) in chars" :key="character.id || index" class="rounded-xl bg-panel p-3">
        <div class="flex items-center justify-between gap-2">
          <p class="text-xs font-bold">{{ character.name || `Karakter ${index + 1}` }}</p>
          <button class="text-muted" @click="removeCharacter(index)"><Trash2 :size="13" /></button>
        </div>
        <div class="mt-2 flex items-center gap-2.5">
          <button
            type="button"
            class="relative h-16 w-14 shrink-0 overflow-hidden rounded-lg border border-dashed border-line bg-card"
            :aria-label="`Unggah foto ${character.name || 'karakter'}`"
            @click="pickAvatar(index)"
          >
            <img v-if="avatarSrc(character)" :src="avatarSrc(character)" alt="" class="h-full w-full object-cover" />
            <span v-else class="flex h-full flex-col items-center justify-center gap-0.5 text-[9px] text-muted">
              <ImagePlus :size="15" />
              Foto
            </span>
            <span v-if="uploadingIndex === index" class="absolute inset-0 grid place-items-center bg-black/60 text-[9px] text-white">…</span>
          </button>
          <div class="min-w-0 flex-1 text-[10px] leading-snug text-muted">
            <p class="font-semibold text-white/80">Foto karakter</p>
            <p>JPG/PNG/WebP, maks 15 MB. Dipakai di chat dan kartu cerita.</p>
            <button v-if="character.avatar" class="mt-1 text-red-400" @click="clearAvatar(index)">Hapus foto</button>
          </div>
        </div>
        <div class="mt-2 grid grid-cols-2 gap-2">
          <input :value="character.name" placeholder="Nama" :class="inputClass" @input="updateCharacter(index, 'name', $event)" />
          <input :value="character.role" placeholder="Role (protagonist, rival, supporting...)" :class="inputClass" @input="updateCharacter(index, 'role', $event)" />
          <input :value="character.status" placeholder="Status (active, off-screen...)" :class="[inputClass, 'col-span-2']" @input="updateCharacter(index, 'status', $event)" />
        </div>
        <textarea :value="character.description" rows="8" placeholder="Tulis bebas: personality, motivasi, tujuan, rahasia, cara bicara, pengetahuan, latar belakang, detail fisik opsional..." :class="[areaClass, 'mt-2']" @input="updateCharacter(index, 'description', $event)" />
      </article>
      <button class="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-line py-2.5 text-xs text-muted" @click="addCharacter"><Plus :size="14" /> Tambah karakter</button>
    </template>

    <!-- RELATIONSHIPS -->
    <template v-else-if="tab === 'relationships'">
      <p v-if="!relationships.length" class="rounded-xl border border-dashed border-line px-3 py-5 text-center text-xs text-muted">Belum ada relasi. Relasi bersifat directional.</p>
      <article v-for="(relationship, index) in relationships" :key="relationship.id || index" class="rounded-xl bg-panel p-3">
        <div class="flex items-center justify-between gap-2">
          <p class="text-xs font-bold">{{ charName(relationship.sourceId) }} → {{ charName(relationship.targetId) }}</p>
          <button class="text-muted" @click="removeRelationship(index)"><Trash2 :size="13" /></button>
        </div>
        <div class="mt-2 grid grid-cols-2 gap-2">
          <select :value="relationship.sourceId" :class="inputClass" @change="updateRelationship(index, 'sourceId', $event)">
            <option value="">Source…</option>
            <option v-for="character in chars" :key="character.id" :value="character.id">{{ character.name || character.id }}</option>
          </select>
          <select :value="relationship.targetId" :class="inputClass" @change="updateRelationship(index, 'targetId', $event)">
            <option value="">Target…</option>
            <option v-for="character in chars" :key="character.id" :value="character.id">{{ character.name || character.id }}</option>
          </select>
          <input :value="relationship.type" placeholder="Type (trust, rival, debt...)" :class="inputClass" @input="updateRelationship(index, 'type', $event)" />
          <input :value="relationship.status" placeholder="Current status" :class="inputClass" @input="updateRelationship(index, 'status', $event)" />
        </div>
        <details class="mt-2">
          <summary class="cursor-pointer text-[11px] text-muted">Detail relasi</summary>
          <div class="mt-2 space-y-2">
            <label v-for="key in relationshipKeys.filter((k) => !['type', 'status'].includes(k))" :key="key" class="block">
              <span class="mb-1 block text-[10px] text-muted">{{ label(key) }}</span>
              <textarea :value="relationship[key]" rows="2" :placeholder="label(key)" :class="areaClass" @input="updateRelationship(index, key, $event)" />
            </label>
          </div>
        </details>
      </article>
      <button class="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-line py-2.5 text-xs text-muted" @click="addRelationship"><Plus :size="14" /> Tambah relasi</button>
    </template>

    <!-- FACTIONS -->
    <template v-else-if="tab === 'factions'">
      <p v-if="!factions.length" class="rounded-xl border border-dashed border-line px-3 py-5 text-center text-xs text-muted">Belum ada faksi/kelompok.</p>
      <article v-for="(faction, index) in factions" :key="faction.id || index" class="rounded-xl bg-panel p-3">
        <div class="flex items-center justify-between gap-2">
          <p class="text-xs font-bold">{{ faction.name || `Faksi ${index + 1}` }}</p>
          <button class="text-muted" @click="removeFaction(index)"><Trash2 :size="13" /></button>
        </div>
        <input :value="faction.name" placeholder="Nama faksi" :class="[inputClass, 'mt-2']" @input="updateFaction(index, 'name', $event)" />
        <textarea :value="faction.description" rows="2" placeholder="Deskripsi" :class="[areaClass, 'mt-2']" @input="updateFaction(index, 'description', $event)" />
        <textarea :value="faction.objectives" rows="2" placeholder="Objectives" :class="[areaClass, 'mt-2']" @input="updateFaction(index, 'objectives', $event)" />
        <div class="mt-2 grid grid-cols-2 gap-2">
          <select :value="faction.leadership" :class="inputClass" @change="updateFaction(index, 'leadership', $event)">
            <option value="">Leadership…</option>
            <option v-for="character in chars" :key="character.id" :value="character.id">{{ character.name || character.id }}</option>
          </select>
          <input :value="(faction.alliances || []).join(', ')" placeholder="Alliances (comma)" :class="inputClass" @input="updateFactionList(index, 'alliances', $event)" />
        </div>
        <input :value="(faction.rivalries || []).join(', ')" placeholder="Rivalries (comma)" :class="[inputClass, 'mt-2']" @input="updateFactionList(index, 'rivalries', $event)" />
        <div class="mt-2">
          <p class="mb-1 text-[10px] text-muted">Members</p>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="character in chars" :key="character.id"
              class="rounded-full px-2 py-1 text-[10px]"
              :class="(faction.members || []).includes(character.id) ? 'bg-brand text-white' : 'bg-card text-muted'"
              @click="toggleMember(index, character.id)"
            >{{ character.name || character.id }}</button>
          </div>
        </div>
        <details class="mt-2">
          <summary class="cursor-pointer text-[11px] text-muted">Detail faksi</summary>
          <div class="mt-2 space-y-2">
            <label v-for="key in factionKeys.filter((k) => !['description', 'objectives'].includes(k))" :key="key" class="block">
              <span class="mb-1 block text-[10px] text-muted">{{ label(key) }}</span>
              <textarea :value="faction[key]" rows="2" :placeholder="label(key)" :class="areaClass" @input="updateFaction(index, key, $event)" />
            </label>
          </div>
        </details>
      </article>
      <button class="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-line py-2.5 text-xs text-muted" @click="addFaction"><Plus :size="14" /> Tambah faksi</button>
    </template>

    <!-- SCENES -->
    <template v-else>
      <p v-if="!scenes.length" class="rounded-xl border border-dashed border-line px-3 py-5 text-center text-xs text-muted">Belum ada blueprint scene.</p>
      <article v-for="(scene, index) in scenes" :key="scene.id || index" class="rounded-xl bg-panel p-3">
        <div class="flex items-center justify-between gap-2">
          <p class="text-xs font-bold">{{ scene.title || `Scene ${index + 1}` }}</p>
          <button class="text-muted" @click="removeScene(index)"><Trash2 :size="13" /></button>
        </div>
        <input :value="scene.title" placeholder="Judul scene" :class="[inputClass, 'mt-2']" @input="updateScene(index, 'title', $event)" />
        <input :value="scene.location" placeholder="Lokasi" :class="[inputClass, 'mt-2']" @input="updateScene(index, 'location', $event)" />
        <p class="mt-2 text-[10px] text-muted">Present</p>
        <div class="flex flex-wrap gap-1.5">
          <button v-for="character in chars" :key="`p-${character.id}`" class="rounded-full px-2 py-1 text-[10px]" :class="(scene.presentIds || []).includes(character.id) ? 'bg-emerald-700 text-white' : 'bg-card text-muted'" @click="toggleScene(index, 'presentIds', character.id)">{{ character.name || character.id }}</button>
        </div>
        <p class="mt-2 text-[10px] text-muted">Absent</p>
        <div class="flex flex-wrap gap-1.5">
          <button v-for="character in chars" :key="`a-${character.id}`" class="rounded-full px-2 py-1 text-[10px]" :class="(scene.absentIds || []).includes(character.id) ? 'bg-zinc-700 text-white' : 'bg-card text-muted'" @click="toggleScene(index, 'absentIds', character.id)">{{ character.name || character.id }}</button>
        </div>
        <p class="mt-2 text-[10px] text-muted">Active participants</p>
        <div class="flex flex-wrap gap-1.5">
          <button v-for="character in chars" :key="`x-${character.id}`" class="rounded-full px-2 py-1 text-[10px]" :class="(scene.activeIds || []).includes(character.id) ? 'bg-brand text-white' : 'bg-card text-muted'" @click="toggleScene(index, 'activeIds', character.id)">{{ character.name || character.id }}</button>
        </div>
        <textarea :value="scene.events" rows="2" placeholder="Current events" :class="[areaClass, 'mt-2']" @input="updateScene(index, 'events', $event)" />
        <textarea :value="scene.context" rows="2" placeholder="Scene context" :class="[areaClass, 'mt-2']" @input="updateScene(index, 'context', $event)" />
        <div class="mt-2 grid grid-cols-2 gap-2">
          <textarea :value="scene.entryConditions" rows="2" placeholder="Entry conditions" :class="areaClass" @input="updateScene(index, 'entryConditions', $event)" />
          <textarea :value="scene.exitConditions" rows="2" placeholder="Exit conditions" :class="areaClass" @input="updateScene(index, 'exitConditions', $event)" />
        </div>
      </article>
      <button class="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-line py-2.5 text-xs text-muted" @click="addScene"><Plus :size="14" /> Tambah scene</button>
    </template>

    <input ref="avatarInput" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" class="hidden" @change="onAvatarFile" />

    <AppSheet v-model="cropOpen" title="Crop foto karakter">
      <ImageCropper
        v-if="cropOpen && cropSrc"
        :src="cropSrc"
        :source-type="cropSourceType"
        :aspect="1"
        :max-size="800"
        title="Crop foto karakter"
        @confirm="onCropConfirm"
        @cancel="closeCropper"
      />
    </AppSheet>
  </div>
</template>
