import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { splitSpeakerBlocks } from '../packages/st-core/src/chat-render.js'

// Penjaga render multi-character gaya referensi:
// - cast resmi dengan PP tampil fotonya (avatarFor mengembalikan URL)
// - NPC spawn (official:false, tanpa PP) tetap bubble tanpa lingkaran inisial
// - label "Nama:" di awal baris memecah bubble per pembicara

const read = (rel) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8')

test('speaker labels split into per-speaker bubbles', () => {
  const text = [
    'She tilted her head, feigning innocence perfectly.',
    'Must what, Mie-sama? You must... what?',
    'Yumi: She traced a finger down her stomach.',
    'Yumi: You must finish? Is that what you were trying to say?',
    'Airi: Eyes lighting up:',
    'Airi: Oh! Maybe she wants another one.',
  ].join('\n')
  const speakers = [
    { name: 'Yumi', avatar: 'https://img/yumi.png', official: true },
    { name: 'Airi', avatar: 'https://img/airi.png', official: true },
    { name: 'Petugas Stasiun', official: false },
  ]
  const blocks = splitSpeakerBlocks(text, speakers, { main: 'Mie' })
  const names = blocks.map((b) => b.speaker)
  assert.ok(names.includes('Yumi'), `Yumi harus terpisah: ${JSON.stringify(names)}`)
  assert.ok(names.includes('Airi'), `Airi harus terpisah: ${JSON.stringify(names)}`)
})

test('official flag: spawn NPC has no avatar, official cast keeps PP', () => {
  // Logika sesi chat (termasuk cast resmi/PP) kini di composable.
  const chat = read('composables/useChatSession.ts')
  assert.match(chat, /official: entry\.official/)
  assert.match(chat, /PP hanya untuk cast resmi/)
  // applyDocContext memuat PP dari doc.characters (sumber editor), bukan hanya bible.
  assert.match(chat, /doc\?\.characters/)
  assert.match(chat, /getObjectDataUrl\(String\(entry\.avatar\)\)/)
})

test('MessageBlock: no initial-circle for spawn NPC, PP image for official', () => {
  const src = read('components/MessageBlock.vue')
  assert.match(src, /isOfficialSpeaker/)
  assert.match(src, /v-else-if="isOfficialSpeaker\(group\.speaker\)"/)
  assert.match(src, /avatarFor\(group\.speaker\)/)
  // Bubble NPC tanpa PP tetap dirender (grup selalu punya bubble).
  assert.match(src, /bg-\[#2b2b2b\]/)
})

test('narration style matches reference (no bubble, ≡ marker)', () => {
  const src = read('components/MessageBlock.vue')
  assert.match(src, /aria-hidden="true">≡</)
  assert.ok(!src.includes('rounded-2xl bg-card px-4 py-3 text-[15px] italic leading-relaxed text-[#8f8f8f]"'))
})
