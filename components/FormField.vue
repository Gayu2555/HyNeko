<script setup lang="ts">
const props = defineProps<{
  modelValue: string
  label: string
  placeholder?: string
  rows?: number
  max?: number
  note?: string
}>()
const emit = defineEmits<{ 'update:modelValue': [v: string] }>()
const onInput = (e: Event) => emit('update:modelValue', (e.target as HTMLInputElement).value)
const cls = 'w-full rounded-xl border border-line bg-panel p-3 text-sm outline-none placeholder:text-muted focus:border-brand'
</script>

<template>
  <label class="block">
    <span class="mb-2 flex items-center justify-between text-sm font-bold">
      <span>{{ label }} <span v-if="note" class="font-normal text-muted">({{ note }})</span></span>
      <span v-if="max" class="text-xs font-normal text-muted">{{ modelValue.length }}/{{ max }}</span>
    </span>
    <textarea v-if="rows" :rows="rows" :maxlength="max" :value="modelValue" :placeholder="placeholder" :class="[cls, 'resize-none']" @input="onInput" />
    <input v-else :maxlength="max" :value="modelValue" :placeholder="placeholder" :class="cls" @input="onInput" />
  </label>
</template>
