<script setup lang="ts">
definePageMeta({ middleware: ['auth'], auth: true })
import { X, Plus, Trash2 } from 'lucide-vue-next'

const router = useRouter()
const { saveDoc } = useApi()
const { show } = useToast()
const form = reactive({ title: '', description: '', entries: [{ keyword: '', content: '' }] })
const canSave = computed(() => form.title.trim().length > 0)

async function save() {
  if (!canSave.value) return
  const id = form.title.trim().toLowerCase().replace(/\s+/g, '-')
  const data = {
    id,
    title: form.title.trim(),
    description: form.description.trim(),
    entries: form.entries
      .map((e) => ({ keyword: e.keyword.trim(), content: e.content.trim() }))
      .filter((e) => e.keyword),
  }
  try {
    await saveDoc('sourcebook', id, data)
    show('Sourcebook saved', 'success')
    router.replace('/sourcebooks')
  } catch (e) {
    show(e instanceof Error ? e.message : 'Gagal menyimpan sourcebook', 'error')
  }
}
</script>

<template>
  <div class="flex min-h-full flex-col lg:mx-auto lg:w-full lg:max-w-3xl">
    <header class="flex items-center gap-2 px-4 py-3">
      <button class="icon-btn text-white" aria-label="Close" @click="router.push('/sourcebooks')"><X :size="24" /></button>
      <h1 class="flex-1 text-xl font-bold">Sourcebook</h1>
      <button class="rounded-lg px-4 py-2 text-sm font-semibold" :class="canSave ? 'bg-brand' : 'bg-card text-muted'" :disabled="!canSave" @click="save">Save</button>
    </header>

    <div class="space-y-5 p-4">
      <FormField v-model="form.title" label="Title" placeholder="Name this sourcebook." :max="45" />
      <FormField v-model="form.description" label="Description" placeholder="What does it cover?" :rows="3" />

      <h2 class="pt-2 text-base font-bold">Entries</h2>
      <p class="-mt-4 text-xs text-muted">When a keyword comes up in chat, its content is added to the AI’s context.</p>
      <div v-for="(e, i) in form.entries" :key="i" class="space-y-4 rounded-2xl bg-card p-4">
        <div class="flex items-center justify-between text-sm font-bold">
          Entry {{ i + 1 }}
          <button v-if="form.entries.length > 1" class="text-muted" aria-label="Remove entry" @click="form.entries.splice(i, 1)"><Trash2 :size="16" /></button>
        </div>
        <FormField v-model="e.keyword" label="Keyword" placeholder="e.g. Gogo Village" :max="30" />
        <FormField v-model="e.content" label="Content" placeholder="What should the AI know?" :rows="4" />
      </div>
      <button class="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-line py-3 text-sm text-muted" @click="form.entries.push({ keyword: '', content: '' })">
        <Plus :size="16" /> Add entry
      </button>
    </div>
  </div>
</template>
