import test from 'node:test'
import assert from 'node:assert/strict'
import { buildRepetitionHint, dedupeHistory, firstSentence, hasRepeatedOpening, isNearDuplicate, pickOpeningDirective, similarity } from '../packages/st-core/src/repetition-guard.js'

const repeated = [
  'Dian menurunkan tas dari bahu dan meletakkannya di lantai lorong, agak jauh dari kaki. Ia tidak langsung menjawab.',
  'Dian menurunkan tas dari bahu dan meletakkannya di lantai lorong, sedikit lebih keras dari yang perlu. Ia tidak langsung menjawab.',
  'Dian melepas sepatu di ambang pintu, tas masih tergantung di bahu. Ia tidak langsung menjawab.',
]

test('near-duplicate openings are detected', () => {
  assert.equal(isNearDuplicate(repeated[0], repeated[1]), true)
  assert.ok(similarity(firstSentence(repeated[0]), firstSentence(repeated[1])) > 0.5)
})

test('repetition hint stays positive and never quotes old openings into the prompt', () => {
  const history = repeated.map((content) => ({ role: 'assistant', content }))
  const hint = buildRepetitionHint(history)
  assert.ok(hint.openings.length >= 1)
  assert.match(hint.text, /OPENING VARIATION/)
  assert.ok(!hint.text.includes('menurunkan tas'))
})

test('repetition guard stays off when every opening is distinct', () => {
  const history = [
    { role: 'assistant', content: 'Dewi menuangkan teh ke cangkir.' },
    { role: 'assistant', content: 'Arun menutup buku dan berdiri.' },
    { role: 'assistant', content: 'Angin menggoyang lampu di lorong.' },
  ]
  const hint = buildRepetitionHint(history)
  assert.equal(hint.text, '')
})

test('reroll detector compares the first 5 words with recent replies', () => {
  const prior = ['Dian menurunkan tas dari bahu dan meletakkannya di lantai lorong.']
  assert.equal(hasRepeatedOpening('Dian menurunkan tas dari bahu lalu diam.', prior), true)
  assert.equal(hasRepeatedOpening('Dewi menuangkan teh ke cangkir.', prior), false)
})

test('opening directives vary deterministically by seed', () => {
  assert.notEqual(pickOpeningDirective(0), pickOpeningDirective(0.9))
})

test('ancient duplicates outside the recent window do not latch the guard on', () => {
  const fresh = [
    'Dewi menuangkan teh ke cangkir.',
    'Arun menutup buku dan berdiri.',
    'Angin menggoyang lampu di lorong.',
    'Mira menghitung uang di meja.',
    'Hujan mengetuk jendela dapur.',
    'Suara sepeda motor lewat di depan rumah.',
    'Kucing melompat ke atas kursi.',
    'Siti menyalakan kompor.',
    'Bambang mengangkat telepon.',
    'Nania membuka pintu belakang.',
    'Sita meletakkan piring di rak.',
    'Donny mengikat tali sepatu.',
    'Lampu berkedip sekali lalu padam.',
    'Aroma kopi memenuhi ruangan.',
    'Radio menyala dengan suara rendah.',
    'Pintu pagar berderit pelan.',
    'Anjing menggonggong di kejauhan.',
    'Daun kering jatuh ke teras.',
    'Jam dinding berdetak pelan.',
    'Bayangan memanjang di lantai.',
  ]
  const history = [
    { role: 'assistant', content: repeated[0] },
    { role: 'assistant', content: repeated[1] },
    ...fresh.map((content) => ({ role: 'assistant', content })),
  ]
  const hint = buildRepetitionHint(history)
  assert.equal(hint.text, '')
})

test('dedupeHistory removes older near-duplicate assistant replies but keeps users', () => {
  const history = [
    { role: 'user', content: 'Aku pulang.' },
    { role: 'assistant', content: repeated[0] },
    { role: 'user', content: 'Terus?' },
    { role: 'assistant', content: repeated[1] },
    { role: 'assistant', content: 'Dewi mengangkat wajah dan akhirnya menjawab pelan.' },
  ]
  const deduped = dedupeHistory(history)
  const assistants = deduped.filter((m) => m.role === 'assistant')
  assert.equal(assistants.length, 2)
  assert.equal(deduped.filter((m) => m.role === 'user').length, 2)
})

test('dedupe is scoped per speaker', () => {
  const history = [
    { role: 'assistant', name: 'Dewi', content: repeated[0] },
    { role: 'assistant', name: 'Dian', content: repeated[0] },
    { role: 'assistant', name: 'Dewi', content: repeated[1] },
  ]
  const deduped = dedupeHistory(history)
  const dewi = deduped.filter((m) => m.name === 'Dewi')
  const dian = deduped.filter((m) => m.name === 'Dian')
  assert.equal(dewi.length, 1)
  assert.equal(dian.length, 1)
})

test('different openings are not falsely deduped', () => {
  assert.equal(isNearDuplicate('Dian menurunkan tas dari bahu.', 'Dewi menuangkan teh ke cangkir.'), false)
})

const cast = [{ name: 'Dewi' }, { name: 'Dian' }]

test('speaker labels are ignored when detecting repeated openings', () => {
  const prior = ['Dewi: Dian menurunkan tas dari bahu dan meletakkannya di lantai lorong.']
  assert.equal(hasRepeatedOpening('Dian: Dian menurunkan tas dari bahu lalu diam.', prior, 5, cast), true)
  assert.equal(isNearDuplicate('Dewi: *menutup pintu.*', 'Dewi: *menuang teh.*', cast), false)
})

test('dedupe keeps the speaker label when trimming a duplicate', () => {
  const rest = 'Ia kemudian berjalan ke dapur dan menuangkan air ke dalam cangkir tanpa berkata apa-apa.'
  const history = [
    { role: 'assistant', name: 'Dewi', content: `Dewi: Dian menurunkan tas dari bahu dan meletakkannya di lantai lorong dengan hati-hati. ${rest}` },
    { role: 'assistant', name: 'Dewi', content: `Dewi: Dian menurunkan tas dari bahu dan meletakkannya di lantai lorong dengan cepat. ${rest}` },
  ]
  const deduped = dedupeHistory(history, cast)
  assert.equal(deduped.length, 2)
  assert.match(deduped[0].content, /^Dewi: Ia kemudian/)
  assert.ok(!deduped[0].content.includes('Dian menurunkan tas'))
})
