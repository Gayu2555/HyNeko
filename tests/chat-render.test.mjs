import test from 'node:test'
import assert from 'node:assert/strict'
import { parseMessageSegments, parseInlineMarkdown, parseSpeakerMessage, splitInlineSegments, splitSpeakerBlocks, splitSpeakerLabel, splitSpeakerTurns } from '../packages/st-core/src/chat-render.js'

test('narration is rendered as full-width text without bubble kinds', () => {
  const segments = parseMessageSegments('Rain taps the window.\n\nA kettle whistles.', 'narration')
  assert.deepEqual(segments.map((s) => s.kind), ['text', 'text'])
  assert.equal(segments[0].text, 'Rain taps the window.')
})

test('character message separates dialogue, action, and plain description', () => {
  const segments = parseMessageSegments('She smiles. "Hello," she says. *She waves.*', 'character')
  const kinds = segments.map((s) => s.kind)
  assert.deepEqual(kinds, ['action', 'speech', 'action', 'action'])
  assert.equal(segments[1].text, 'Hello,')
  assert.equal(segments[3].text, 'She waves.')
})

test('unquoted character narration stays visually distinct as action', () => {
  const segments = parseMessageSegments('Dewi menjawab pendek, tanpa menoleh.', 'character')
  assert.deepEqual(segments.map((s) => s.kind), ['action'])
})

test('curly quotes are detected as speech', () => {
  const segments = splitInlineSegments('“Come in,” she says.', 'text')
  assert.deepEqual(segments.map((s) => s.kind), ['speech', 'text'])
})

test('user action is italic while user text stays normal', () => {
  const segments = parseMessageSegments('I nod. *I close the door.*', 'user')
  assert.deepEqual(segments.map((s) => s.kind), ['text', 'action'])
})

test('inline markdown keeps bold and code without v-html', () => {
  const tokens = parseInlineMarkdown('**bold** and `code`')
  assert.deepEqual(tokens, [
    { text: 'bold', bold: true },
    { text: ' and ' },
    { text: 'code', code: true },
  ])
})

test('inline markdown supports italic and strikethrough', () => {
  assert.deepEqual(parseInlineMarkdown('*soft* ~~old~~'), [
    { text: 'soft', italic: true },
    { text: ' ' },
    { text: 'old', strike: true },
  ])
})

const cast = [
  { name: 'Dewi', aliases: ['Dewi'] },
  { name: 'Dian', aliases: ['Dian'] },
]

test('speaker labels split a reply into per-speaker turns', () => {
  const turns = splitSpeakerTurns('Dewi: "Ibu di dapur."\nDian: *masuk* "Aku pulang."', cast, { main: 'Dewi' })
  assert.deepEqual(turns.map((t) => t.speaker), ['Dewi', 'Dian'])
  assert.equal(turns[0].text, '"Ibu di dapur."')
  assert.equal(turns[1].text, '*masuk* "Aku pulang."')
})

test('markdown-wrapped labels are tolerated', () => {
  const turns = splitSpeakerTurns('**Dewi:** "Halo."\n**Dian**: *duduk*', cast, { main: 'Dewi' })
  assert.deepEqual(turns.map((t) => t.speaker), ['Dewi', 'Dian'])
})

test('full name and unique first-name alias both match', () => {
  const speakers = [{ name: 'Dewi Kartika', aliases: ['Dewi'] }]
  assert.equal(splitSpeakerTurns('Dewi: "Halo."', speakers, { main: 'Dewi Kartika' })[0].speaker, 'Dewi Kartika')
  assert.equal(splitSpeakerTurns('Dewi Kartika: "Halo."', speakers, { main: 'Dewi Kartika' })[0].speaker, 'Dewi Kartika')
})

test('longest name wins when labels collide', () => {
  const speakers = [{ name: 'Dewi' }, { name: 'Dewi Kartika' }]
  assert.equal(splitSpeakerTurns('Dewi Kartika: "Halo."', speakers)[0].speaker, 'Dewi Kartika')
  assert.equal(splitSpeakerTurns('Dewi: "Halo."', speakers)[0].speaker, 'Dewi')
})

test('unknown labels stay as plain text under the main speaker', () => {
  const turns = splitSpeakerTurns('Donny: "Halo."', cast, { main: 'Dewi' })
  assert.equal(turns.length, 1)
  assert.equal(turns[0].speaker, 'Dewi')
  assert.match(turns[0].text, /Donny: "Halo\."/)
})

test('unlabeled text is attributed to the main speaker', () => {
  const turns = splitSpeakerTurns('*Dewi menutup pintu.*', cast, { main: 'Dewi' })
  assert.deepEqual(turns, [{ speaker: 'Dewi', text: '*Dewi menutup pintu.*' }])
})

test('partial label is held while streaming but kept otherwise', () => {
  const streaming = splitSpeakerTurns('Dewi: "Halo."\nDew', cast, { main: 'Dewi', streaming: true })
  assert.deepEqual(streaming.map((t) => t.speaker), ['Dewi'])
  const settled = splitSpeakerTurns('Dewi: "Halo."\nDew', cast, { main: 'Dewi' })
  assert.equal(settled[0].text.endsWith('Dew'), true)
})

test('consecutive turns from the same speaker are grouped for rendering', () => {
  const groups = parseSpeakerMessage('Dewi: *duduk*\nDewi: "Halo."\nDian: *melambai*', cast, { main: 'Dewi' })
  assert.deepEqual(groups.map((g) => g.speaker), ['Dewi', 'Dian'])
  assert.deepEqual(groups[0].segments.map((s) => s.kind), ['action', 'speech'])
})

test('speaker blocks can be rebuilt after a per-bubble edit', () => {
  const text = 'Dewi: *duduk*\nDian: "Halo."'
  const blocks = splitSpeakerBlocks(text, cast, { main: 'Dewi' })
  assert.deepEqual(blocks.map((b) => b.speaker), ['Dewi', 'Dian'])
  assert.deepEqual(blocks.map((b) => b.prefix), ['Dewi: ', 'Dian: '])
  const rebuilt = blocks.map((b) => `${b.prefix}${b.text}`).join('\n')
  assert.equal(rebuilt, text)
})

test('speaker label helper returns prefix and body', () => {
  const parsed = splitSpeakerLabel('**Dewi:** "Halo."', cast)
  assert.equal(parsed.speaker, 'Dewi')
  assert.equal(parsed.body, '"Halo."')
})
