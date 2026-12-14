import test from 'node:test'
import assert from 'node:assert/strict'
import { directScene, applyStateUpdates, dynamicSampling, parseStateBlock, stripStateBlock, trimNarration, worldSnapshot } from '../packages/st-core/src/index.js'

const plot = {
  title: 'Harbor Watch',
  description: 'A missing ship throws the harbor into conflict.',
  conflict: 'A missing ship throws the harbor into conflict.',
  setting: 'the Rusty Anchor inn',
  castNetwork: {
    characters: [
      { id: 'arun', name: 'Arun', role: 'lead', status: 'active', description: 'A tired watch captain.' },
      { id: 'mira', name: 'Mira', role: 'smuggler', status: 'active', description: 'A smuggler with a debt.' },
    ],
    relationships: [{ sourceId: 'mira', targetId: 'arun', type: 'rival', status: 'wary' }],
    factions: [
      { id: 'watch', name: 'Harbor Watch', members: ['arun'], alliances: ['Merchant Guild'], rivalries: ['Drowned Choir'] },
      { id: 'guild', name: 'Merchant Guild', members: ['mira'], alliances: ['Harbor Watch'], rivalries: [] },
      { id: 'choir', name: 'Drowned Choir', members: [], alliances: [], rivalries: ['Harbor Watch'] },
    ],
    scenes: [{ id: 's1', title: 'The inn', location: 'the Rusty Anchor inn', presentIds: ['arun'], absentIds: [], activeIds: [] }],
  },
}

test('cast faction alliances and rivalries are resolved and visible to the prompt', () => {
  const result = directScene({ chatId: 'test-cast', plot, history: [], intensity: 1 })
  const watch = result.world.factions.find((f) => f.name === 'Harbor Watch')
  assert.ok(watch)
  assert.deepEqual(watch.alliances.map((a) => a.name), ['Merchant Guild'])
  assert.deepEqual(watch.rivalries.map((r) => r.name), ['Drowned Choir'])
  assert.match(result.worldText, /allies: Merchant Guild/)
  assert.match(result.worldText, /rivals: Drowned Choir/)
  assert.ok(result.compact.factions.find((f) => f.name === 'Harbor Watch').alliances.includes('Merchant Guild'))
})

test('pulse narration cannot be parsed as state JSON without <state>', () => {
  assert.equal(parseStateBlock('{"tension":5}'), null)
  const wrapped = parseStateBlock('Rain falls. <state>{"tension":2}</state>')
  assert.equal(wrapped.tension, 2)
  assert.equal(parseStateBlock('{"tension":5}', true).tension, 5)
})

test('trimNarration keeps complete sentences and caps word salad', () => {
  const text = 'Rain taps the window. Dewi sets the kettle down. The room is warm. Nothing else happens. This sentence should be dropped.'
  const trimmed = trimNarration(text, 80)
  assert.ok(trimmed.length <= 82)
  assert.match(trimmed, /^Rain taps the window\./)
  assert.equal(trimNarration('single fragment with no punctuation ' + 'x'.repeat(700)).endsWith('…'), true)
})

test('dynamic sampling nudges with story phase without forcing temperature down', () => {
  const calm = dynamicSampling({ tension: 0, conflict: '', mood: 'warm' }, { temperature: 0.8 })
  const climax = dynamicSampling({ tension: 5, conflict: 'a siege', mood: 'tense' }, { temperature: 0.8 })
  assert.ok(calm.temperature >= 0.7, `calm temp too low: ${calm.temperature}`)
  assert.ok(climax.temperature > calm.temperature)
  assert.equal(calm.phase, 'calm')
  assert.equal(climax.phase, 'climax')
  assert.ok(calm.topP <= 0.98 && calm.topP >= 0.85)
})

test('dynamic sampling clamps extreme temperature to the instructive ceiling', () => {
  const hot = dynamicSampling({ tension: 2, conflict: 'x', mood: '' }, { temperature: 1.2 })
  assert.ok(hot.temperature <= 1.0, `hot temp above ceiling: ${hot.temperature}`)
  assert.equal(hot.temperatureClamped, true)
  assert.equal(hot.requestedTemperature, 1.2)
  const normal = dynamicSampling({ tension: 0, conflict: '', mood: 'warm' }, { temperature: 0.8 })
  assert.equal(normal.temperatureClamped, false)
  assert.equal(normal.requestedTemperature, 0.8)
})

test('persona name is excluded from NPCs', () => {
  const playerPlot = {
    title: 'Rumah',
    setting: 'lorong rumah',
    castNetwork: {
      characters: [
        { id: 'dewi', name: 'Dewi', role: 'mother' },
        { id: 'dian', name: 'Dian', role: 'daughter' },
        { id: 'donny', name: 'Donny', role: 'friend' },
      ],
      relationships: [], factions: [], scenes: [],
    },
  }
  const result = directScene({
    chatId: 'test-player-exclusion',
    plot: playerPlot,
    history: [{ role: 'user', content: 'Dian pulang dan menaruh tas.' }],
    characterName: 'Dewi',
    playerName: 'Dian',
    playerPersona: 'Aku Dian, 20 tahun.',
  })
  assert.ok(!result.npcText.includes('Dian,'))
  assert.ok(!result.compact.present.some((npc) => npc.name === 'Dian'))
})

test('grounded fallback keeps mentioned cast present without a matching scene plan', () => {
  const plot = {
    title: 'Fallback',
    setting: 'dapur rumah ibu',
    castNetwork: {
      characters: [
        { id: 'dewi', name: 'Dewi', role: 'mother' },
        { id: 'donny', name: 'Donny', role: 'friend' },
      ],
      relationships: [], factions: [],
      // Scene plan exists but its location does NOT match the setting:
      // previously Donny vanished unless mentioned by name.
      scenes: [{ id: 's1', title: 'Kantor', location: 'kantor pusat', presentIds: [], absentIds: [], activeIds: [] }],
    },
  }
  const mentioned = directScene({
    chatId: 'test-grounded-fallback',
    plot,
    history: [{ role: 'user', content: 'Donny masih di kamar ibu.' }],
    characterName: 'Dewi',
  })
  assert.equal(mentioned.compact.present.some((npc) => npc.name === 'Donny'), true)

  const silent = directScene({
    chatId: 'test-grounded-fallback',
    plot,
    history: [{ role: 'user', content: 'Ibu lagi apa di dapur?' }],
    characterName: 'Dewi',
  })
  // No plan match + no mention: cast stays offscreen (fallback never invents presence).
  assert.equal(silent.compact.present.some((npc) => npc.name === 'Donny'), false)
})

test('name mention uses word boundaries, not substring', () => {
  const namePlot = {
    title: 'Hari',
    setting: 'dapur',
    castNetwork: {
      characters: [{ id: 'ari', name: 'Ari', role: 'friend' }],
      relationships: [], factions: [], scenes: [],
    },
  }
  const falsePositive = directScene({
    chatId: 'test-name-boundary',
    plot: namePlot,
    history: [{ role: 'user', content: 'Hari ini aku pulang cepat.' }],
  })
  assert.equal(falsePositive.compact.present.some((npc) => npc.name === 'Ari'), false)

  const realMention = directScene({
    chatId: 'test-name-boundary',
    plot: namePlot,
    history: [{ role: 'user', content: 'Ari masuk ke dapur.' }],
  })
  assert.equal(realMention.compact.present.some((npc) => npc.name === 'Ari'), true)
})

test('full name matches a chat that uses only the first name', () => {
  const fullNamePlot = {
    title: 'Rumah',
    setting: 'dapur',
    castNetwork: {
      characters: [{ id: 'dewi', name: 'Dewi Kartika', role: 'mother' }],
      relationships: [], factions: [], scenes: [],
    },
  }
  const result = directScene({
    chatId: 'test-first-name',
    plot: fullNamePlot,
    history: [{ role: 'user', content: 'Dewi menuang teh.' }],
  })
  assert.equal(result.compact.present.some((npc) => npc.name === 'Dewi Kartika'), true)
})

test('state updates can change alliances and rivalries', () => {
  const result = directScene({ chatId: 'test-bonds', plot, history: [], intensity: 1 })
  const applied = applyStateUpdates(result.world, result.npcs, {
    factions: [{ name: 'Harbor Watch', alliances: ['Drowned Choir'], rivalries: ['Merchant Guild'] }],
  })
  const watch = applied.world.factions.find((f) => f.name === 'Harbor Watch')
  assert.deepEqual(watch.alliances.map((a) => a.name), ['Drowned Choir'])
  assert.deepEqual(watch.rivalries.map((r) => r.name), ['Merchant Guild'])
  const snapshot = worldSnapshot(applied.world, applied.npcs)
  assert.ok(snapshot.factions[0].rivalries.length > 0)
})

const barePlot = { title: 'Ibu di rumah', setting: 'Rumah Dewi' }

test('plot without cast never invents NPCs, factions, or quests', () => {
  const result = directScene({
    chatId: 'bare-plot',
    plot: barePlot,
    history: [{ role: 'user', content: 'Bu, lagi apa?' }],
    characterName: 'Dewi',
    intensity: 2,
  })
  assert.equal(result.npcs.length, 0)
  assert.deepEqual(result.world.factions, [])
  assert.deepEqual(result.world.quests, [])
  assert.equal(result.world.mood, 'neutral')
  assert.equal(result.world.tension, 0)
  assert.ok(!/Harbor Watch|Drowned Choir|Merchant Consortium/.test(result.worldText))
  assert.ok(!/Active conflict|Tension:/.test(result.worldText))
  assert.ok(!/world does not wait/i.test(result.worldText))
})

test('unknown NPC names from model state are ignored', () => {
  const result = directScene({ chatId: 'model-names', plot: barePlot, history: [], characterName: 'Dewi' })
  const applied = applyStateUpdates(result.world, result.npcs, {
    npcs: [{ name: 'Donny', status: 'present' }, { name: 'Siti', status: 'present' }],
    relationships: [{ npc: 'Donny', target: 'player', value: 'friend' }],
  })
  assert.equal(applied.npcs.length, 0)
  assert.deepEqual(applied.world.presentIds, [])
})

test('legacy director factions, quests, and timeline are pruned', () => {
  const result = directScene({
    chatId: 'legacy-state',
    plot: barePlot,
    worldState: {
      conflict: 'A fabricated harbor crisis',
      mood: 'tense',
      factions: [{ name: 'The Harbor Watch', goal: 'control the docks' }],
      quests: [{ id: 'main', title: 'Investigate the disturbance' }],
      consequences: ['The Harbor Watch tightens its grip.'],
      timeline: [
        { turn: 1, type: 'faction', summary: 'The Harbor Watch moves.' },
        { turn: 2, type: 'quest', summary: 'The quest advances.' },
        { turn: 3, type: 'model', summary: 'Dewi pours tea.' },
      ],
    },
    history: [],
  })
  assert.deepEqual(result.world.factions, [])
  assert.deepEqual(result.world.quests, [])
  assert.deepEqual(result.world.consequences, [])
  // Timeline legacy type lain (faction/event/npc) dibuang; 'model' dan
  // ringkasan quest ('quest', dari applyStateUpdates) dipertahankan.
  assert.deepEqual(result.world.timeline.map((event) => event.summary), ['The quest advances.', 'Dewi pours tea.'])
  assert.equal(result.world.conflict, '')
  assert.equal(result.world.mood, 'neutral')
})

test('only factions declared in the cast survive the tick', () => {
  const result = directScene({ chatId: 'cast-factions', plot, history: [] })
  assert.deepEqual(
    result.world.factions.map((faction) => faction.name).sort(),
    ['Drowned Choir', 'Harbor Watch', 'Merchant Guild'],
  )
})

test('factions are omitted from the prompt when the plot has no conflict or quest', () => {
  const result = directScene({
    chatId: 'quiet-cast',
    plot: { ...plot, conflict: '' },
    history: [],
    characterName: 'Arun',
  })
  assert.ok(!/Factions:/.test(result.worldText))
  assert.ok(!/Active conflict|Tension:/.test(result.worldText))
})

test('the active roleplay character is not duplicated as an NPC', () => {
  const result = directScene({ chatId: 'active-char', plot, history: [], characterName: 'Arun' })
  assert.ok(result.npcs.every((npc) => npc.name !== 'Arun'))
})

test('stale present status does not keep an unmentioned NPC in the scene', () => {
  const result = directScene({
    chatId: 'stale-present',
    plot,
    history: [{ role: 'user', content: 'Bu, lagi apa?' }],
    characterName: 'Arun',
    worldState: { presentIds: ['mira'], npcs: [] },
    npcs: [{ id: 'mira', name: 'Mira', status: 'present', lastSeenTurn: 1 }],
  })
  assert.deepEqual(result.compact.present, [])
})

test('high director intensity can bring one unmentioned cast NPC on stage', () => {
  const result = directScene({
    chatId: 'spontaneous',
    plot,
    history: [],
    characterName: 'Arun',
    intensity: 2,
    worldState: { turn: 2 },
  })
  assert.equal(result.compact.present.length, 1)
  assert.equal(result.compact.present[0].name, 'Mira')
  const mira = result.npcs.find((npc) => npc.name === 'Mira')
  assert.equal(mira.status, 'present')
  assert.match(mira.entranceReason, /on their own/)
})

test('explicit plot quests are preserved', () => {
  const result = directScene({
    chatId: 'explicit-quest',
    plot: { ...barePlot, quests: [{ id: 'letter', title: 'Cari surat', stages: ['Baca surat', 'Putuskan'] }] },
    history: [],
  })
  assert.equal(result.world.quests.length, 1)
  assert.equal(result.world.quests[0].title, 'Cari surat')
  assert.match(result.worldText, /Active quest: Cari surat/)
})
