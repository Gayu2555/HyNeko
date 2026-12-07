<script setup lang="ts">
import { Menu, User, Gem, CirclePlus, Crown, History, ExternalLink, FileText, HelpCircle, MessageCircle, Coins, Settings } from 'lucide-vue-next'

const { profile, loadProfile } = useProfileBackend()
const { getObjectDataUrl } = useApi()
const avatarSrc = ref('')
const copied = ref(false)
const { show } = useToast()
const router = useRouter()
const pieces = usePieces()
const pieceLog = usePieceLog()
const autoTopUp = useAutoTopUp()
const { addPieces } = usePiecesWallet()

const subscribeOpen = ref(false)
const chargeOpen = ref(false)
const historyOpen = ref(false)
const topUpOpen = ref(false)
const policyOpen = ref(false)
const policyTitle = ref('')

async function share() {
  try {
    await navigator.clipboard.writeText(`${location.origin}/@${profile.value.id}`)
    copied.value = true
    setTimeout(() => (copied.value = false), 1500)
    show('Profile link copied', 'success')
  } catch {
    show('Clipboard not available', 'error')
  }
}

const plans = [
  { id: 'basic', name: 'Basic Pass', price: '$4.99 / month', pieces: '100 Pieces every month', perks: 'Ad-free browsing and a monthly Pieces refill.' },
  { id: 'plus', name: 'Plus Pass', price: '$9.99 / month', pieces: '250 Pieces every month', perks: 'Ad-free browsing, priority generation and more Pieces.' },
  { id: 'premium', name: 'Premium Pass', price: '$19.99 / month', pieces: '600 Pieces every month', perks: 'Everything in Plus plus early access to new features.' },
]

const bundles = [
  { amount: 100, price: '$1.99' },
  { amount: 500, price: '$7.99' },
  { amount: 1200, price: '$15.99' },
]

const topUpAmounts = [100, 250, 500, 1000]

const links = ['Privacy Policy', 'Terms of Service', 'Usage Policy', 'Cookie Policy', 'Partner Program', 'Customer Support']

const policyBodies: Record<string, string> = {
  'Privacy Policy': 'We only store the data you create inside this app: your profile, stories, chats and sourcebooks. API credentials stay on your device and are never uploaded to our servers.',
  'Terms of Service': 'By using Zeta you agree to use the generated content responsibly, keep ownership of the prompts you write, and accept that characters can produce unexpected results.',
  'Usage Policy': 'Content must not be used to harass people, to impersonate real individuals, or to generate illegal material. Accounts that break these rules may be suspended.',
  'Cookie Policy': 'We use local storage to remember your preferences, theme and session state. No tracking or advertising cookies are set by this app.',
  'Partner Program': 'Publish stories on Zeta and earn Pieces when other readers spend them on your work. Apply from your creator dashboard once you reach 1,000 readers.',
  'Customer Support': 'Reach us at contact@example.com or use the in-app help button. We answer within one business day, Monday to Friday.',
}

const socials = [
  { label: 'X', icon: '𝕏', url: 'https://x.com' },
  { label: 'Reddit', icon: 'R', url: 'https://reddit.com' },
  { label: 'Telegram', icon: 'T', url: 'https://telegram.org' },
]

function subscribe(plan: (typeof plans)[number]) {
  subscribeOpen.value = false
  addPieces(Number(plan.pieces.match(/\d+/)?.[0] || 0), `zeta ${plan.name}`)
  show(`${plan.name} activated`, 'success')
}

function charge(bundle: (typeof bundles)[number]) {
  chargeOpen.value = false
  addPieces(bundle.amount, `Top up ${bundle.amount} Pieces`)
  show(`+${bundle.amount} Pieces added`, 'success')
}

function setAutoTopUp() {
  autoTopUp.value = { ...autoTopUp.value }
  localStorage.setItem('yume_auto_topup', JSON.stringify(autoTopUp.value))
  show(autoTopUp.value.enabled ? `Auto top-up enabled (${autoTopUp.value.amount} Pieces)` : 'Auto top-up disabled', 'success')
}

function openPolicy(name: string) {
  policyTitle.value = name
  policyOpen.value = true
}

function openExternal(url: string) {
  window.open(url, '_blank', 'noopener,noreferrer')
}

onMounted(async () => {
  await loadProfile()
  try {
    avatarSrc.value = await getObjectDataUrl(profile.value.avatar)
  } catch {
    avatarSrc.value = ''
  }
})

const menuItems = computed(() => [
  { label: 'Edit Profile', icon: User, onSelect: () => router.push('/me/edit') },
  { label: 'Model Settings', icon: Settings, onSelect: () => router.push('/me/settings') },
  { label: 'Share Profile', icon: ExternalLink, onSelect: share },
  { label: 'My Chats', icon: MessageCircle, onSelect: () => router.push('/chats') },
  { label: 'My Plots', icon: FileText, onSelect: () => router.push('/plots') },
  { label: 'Pieces History', icon: History, onSelect: () => (historyOpen.value = true) },
  { label: 'Auto Top-Up', icon: CirclePlus, onSelect: () => (topUpOpen.value = true) },
])
</script>

<template>
  <div class="pb-6">
    <header class="flex items-center justify-between border-b border-line px-4 py-3">
      <h1 class="text-xl font-bold">My Page</h1>
      <IconMenu :items="menuItems" :icon="Menu" :size="24" label="Account menu" button-class="text-white" />
    </header>

    <div class="space-y-3 p-4">
      <!-- profil -->
      <section class="rounded-2xl bg-card p-4">
        <div class="flex items-center gap-4">
          <div class="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-full bg-[#444] text-[#999]">
            <img v-if="avatarSrc" :src="avatarSrc" alt="" class="h-full w-full object-cover" />
            <User v-else :size="34" fill="currentColor" />
          </div>
          <div class="min-w-0">
            <p class="truncate text-base font-bold">{{ profile.nickname }}</p>
            <p class="truncate text-xs text-muted">@{{ profile.id }}</p>
          </div>
        </div>
        <p class="mt-4 text-sm text-muted"><b class="text-white">0</b> Following <b class="ml-2 text-white">0</b> Followers</p>
        <div class="mt-4 grid grid-cols-2 gap-2">
          <button class="rounded-lg bg-[#3a3a3a] py-2.5 text-sm font-semibold" @click="share">{{ copied ? 'Link copied' : 'Share Profile' }}</button>
          <NuxtLink to="/me/edit" class="rounded-lg bg-[#3a3a3a] py-2.5 text-center text-sm font-semibold">Edit Profile</NuxtLink>
        </div>
        <NuxtLink to="/me/settings" class="mt-2 block rounded-lg border border-line py-2.5 text-center text-sm font-semibold text-brand-soft">Model &amp; API Settings</NuxtLink>
      </section>

      <!-- pass -->
      <section class="flex items-center justify-between rounded-2xl bg-gradient-to-br from-card to-[#2a2347] p-4">
        <div>
          <p class="flex items-center gap-1.5 font-bold"><Crown :size="16" class="text-violet-300" /> zeta pass</p>
          <p class="mt-1 text-xs text-muted">Go ad-free and receive<br>200 Pieces monthly!</p>
        </div>
        <button class="rounded-lg bg-brand px-4 py-2.5 text-sm font-bold" @click="subscribeOpen = true">Subscribe</button>
      </section>

      <!-- pieces -->
      <section class="rounded-2xl bg-card p-4">
        <div class="flex items-center justify-between">
          <div>
            <p class="text-xs text-muted">My Pieces</p>
            <p class="mt-1 flex items-center gap-1.5 font-bold"><Gem :size="16" class="text-violet-400" /> {{ pieces }}</p>
          </div>
          <div class="flex gap-2">
            <button class="rounded-lg bg-[#3a3a3a] px-4 py-2.5 text-sm font-semibold" @click="historyOpen = true">History</button>
            <button class="rounded-lg bg-brand px-4 py-2.5 text-sm font-bold" @click="chargeOpen = true">Charge</button>
          </div>
        </div>
        <div class="mt-4 flex items-center justify-between border-t border-line pt-4">
          <div>
            <p class="text-xs text-muted">Auto Top-Up</p>
            <p class="mt-1 flex items-center gap-1.5 font-bold">
              <CirclePlus :size="16" class="text-violet-400" />
              <span v-if="autoTopUp.enabled">On — refill {{ autoTopUp.amount }} Pieces</span>
              <span v-else class="text-muted">More Convenient Piece Refills!</span>
            </p>
          </div>
          <button
            class="relative h-6 w-11 shrink-0 rounded-full transition-colors"
            :class="autoTopUp.enabled ? 'bg-brand' : 'bg-[#3a3a3a]'"
            role="switch"
            :aria-checked="autoTopUp.enabled"
            aria-label="Toggle auto top-up"
            @click="autoTopUp.enabled = !autoTopUp.enabled; setAutoTopUp()"
          >
            <span class="absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all" :class="autoTopUp.enabled ? 'left-[22px]' : 'left-0.5'" />
          </button>
        </div>
        <button class="mt-3 w-full rounded-lg bg-brand py-2.5 text-sm font-bold" @click="topUpOpen = true">Auto Top-Up</button>
      </section>
    </div>

    <!-- footer (isi dengan data perusahaanmu) -->
    <footer class="mt-4 border-t border-line px-5 pt-6 text-xs text-muted">
      <p class="text-2xl font-black tracking-tight text-[#666]">zeta</p>
      <p class="mt-4 font-semibold">Your Company, Inc.</p>
      <p class="mt-2">Email: contact@example.com</p>
      <p class="mt-4 leading-6">
        <button v-for="l in links" :key="l" class="mr-3 inline-block cursor-pointer hover:text-white" @click="openPolicy(l)">{{ l }}</button>
      </p>
      <div class="mt-4 flex gap-3">
        <button
          v-for="s in socials"
          :key="s.label"
          class="grid h-9 w-9 place-items-center rounded-full bg-[#2c2c2c] text-sm font-bold hover:bg-[#3a3a3a]"
          :aria-label="s.label"
          @click="openExternal(s.url)"
        >
          {{ s.icon }}
        </button>
      </div>
    </footer>

    <!-- Subscribe -->
    <AppSheet v-model="subscribeOpen" title="Choose your zeta pass">
      <div class="space-y-2">
        <button
          v-for="plan in plans"
          :key="plan.id"
          class="flex w-full items-center justify-between rounded-xl border border-line bg-panel p-3 text-left hover:border-brand"
          @click="subscribe(plan)"
        >
          <div>
            <p class="font-bold">{{ plan.name }}</p>
            <p class="text-xs text-muted">{{ plan.pieces }} · {{ plan.perks }}</p>
          </div>
          <span class="shrink-0 text-sm font-bold text-brand-soft">{{ plan.price }}</span>
        </button>
      </div>
    </AppSheet>

    <!-- Charge -->
    <AppSheet v-model="chargeOpen" title="Charge Pieces">
      <div class="space-y-2">
        <button
          v-for="b in bundles"
          :key="b.amount"
          class="flex w-full items-center justify-between rounded-xl border border-line bg-panel p-3 text-left hover:border-brand"
          @click="charge(b)"
        >
          <span class="flex items-center gap-2 font-semibold"><Coins :size="16" class="text-violet-400" /> {{ b.amount }} Pieces</span>
          <span class="text-sm font-bold text-brand-soft">{{ b.price }}</span>
        </button>
      </div>
      <p class="mt-3 text-center text-[11px] text-muted">Balance: {{ pieces }} Pieces</p>
    </AppSheet>

    <!-- Pieces history -->
    <AppSheet v-model="historyOpen" title="Pieces History">
      <p v-if="!pieceLog.length" class="py-6 text-center text-sm text-muted">No Pieces transactions yet.</p>
      <ul v-else class="max-h-[50vh] space-y-1 overflow-y-auto">
        <li v-for="e in pieceLog" :key="e.id" class="flex items-center justify-between rounded-lg bg-panel px-3 py-2 text-sm">
          <span class="min-w-0 truncate">{{ e.label }}</span>
          <span class="shrink-0 font-bold" :class="e.amount >= 0 ? 'text-emerald-400' : 'text-red-400'">
            {{ e.amount >= 0 ? '+' : '' }}{{ e.amount }}
          </span>
        </li>
      </ul>
    </AppSheet>

    <!-- Auto top-up -->
    <AppSheet v-model="topUpOpen" title="Auto Top-Up">
      <p class="mb-3 text-sm text-muted">Refill your Pieces automatically when the balance runs low.</p>
      <div class="grid grid-cols-4 gap-2">
        <button
          v-for="amount in topUpAmounts"
          :key="amount"
          class="rounded-xl border py-3 text-sm font-semibold"
          :class="autoTopUp.amount === amount ? 'border-brand bg-brand/20 text-white' : 'border-line bg-panel text-muted'"
          @click="autoTopUp.amount = amount; setAutoTopUp()"
        >
          {{ amount }}
        </button>
      </div>
      <button
        class="mt-4 w-full rounded-lg py-2.5 text-sm font-bold"
        :class="autoTopUp.enabled ? 'bg-[#3a3a3a]' : 'bg-brand'"
        @click="autoTopUp.enabled = !autoTopUp.enabled; setAutoTopUp()"
      >
        {{ autoTopUp.enabled ? 'Turn Off Auto Top-Up' : 'Turn On Auto Top-Up' }}
      </button>
    </AppSheet>

    <!-- Policy -->
    <AppSheet v-model="policyOpen" :title="policyTitle">
      <p class="text-sm leading-6 text-muted">{{ policyBodies[policyTitle] }}</p>
      <div class="mt-4 flex gap-2">
        <button class="flex-1 rounded-lg bg-[#3a3a3a] py-2.5 text-sm font-semibold" @click="openPolicy('Customer Support')">
          <HelpCircle :size="14" class="mr-1 inline" /> Get help
        </button>
        <button class="flex-1 rounded-lg bg-brand py-2.5 text-sm font-bold" @click="policyOpen = false">Close</button>
      </div>
    </AppSheet>
  </div>
</template>
