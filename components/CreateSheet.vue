<script setup lang="ts">
import { Sparkles, BookOpen, AlignLeft, Lightbulb } from 'lucide-vue-next'

const open = useCreateSheet()
const router = useRouter()
const options = [
  { icon: Lightbulb, title: 'Create Story with AI', desc: 'Describe it in up to 400 characters; AI suggests ideas, then builds the backstory.', to: '/story/auto' },
  { icon: Sparkles, title: 'Create Plot', desc: 'Build characters and map out your story', to: '/plots/new' },
  { icon: BookOpen, title: 'Create Sourcebook', desc: 'Register the settings your story needs along with keywords, and AI will pull them in when they come up in chat', to: '/sourcebooks/new' },
  { icon: AlignLeft, title: 'Write a Post', desc: 'Share news and thoughts with your followers', to: '/feed/new' },
]
const pick = (to: string) => { open.value = false; router.push(to) }
onMounted(() => window.addEventListener('keydown', (e) => e.key === 'Escape' && (open.value = false)))
</script>

<template>
  <Transition
    enter-active-class="transition duration-200" enter-from-class="opacity-0" leave-active-class="transition duration-150" leave-to-class="opacity-0"
  >
    <div v-if="open" class="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm" @click.self="open = false">
      <div class="w-full max-w-[480px] rounded-t-3xl bg-card p-4 pb-8" role="dialog" aria-label="What do you want to create?">
        <div class="mx-auto mb-4 h-1 w-10 rounded bg-[#555]" />
        <h2 class="mb-4 px-1 text-xl font-bold">What do you want to create?</h2>
        <button v-for="o in options" :key="o.title" class="mb-2 flex w-full items-center gap-4 rounded-xl bg-[#2c2c2c] px-4 py-4 text-left" @click="pick(o.to)">
          <component :is="o.icon" :size="22" class="shrink-0" />
          <div>
            <p class="font-bold">{{ o.title }}</p>
            <p class="mt-0.5 text-xs text-muted">{{ o.desc }}</p>
          </div>
        </button>
      </div>
    </div>
  </Transition>
</template>
