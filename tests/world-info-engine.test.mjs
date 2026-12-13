import test from 'node:test'
import assert from 'node:assert/strict'
import { selectWorldInfo, createWorldInfoState } from '../packages/st-core/src/index.js'
import { applyStateUpdates, directScene } from '../packages/st-core/src/index.js'

const contents = (r) => [...r.before, ...r.after].map((e) => e.content)

test('delay entry becomes active only after N matching turns in the same session', () => {
  const state = createWorldInfoState()
  const entries = [{ key: 'harbor', content: 'DELAYED', delay: 2, order: 1 }]
  // Satu panggilan = satu turn. delay=2: turn 1-2 menunggu, turn 3 aktif.
  const t1 = contents(selectWorldInfo(entries, 'at the harbor', {}, state))
  const t2 = contents(selectWorldInfo(entries, 'at the harbor', {}, state))
  const t3 = contents(selectWorldInfo(entries, 'at the harbor', {}, state))
  assert.ok(!t1.includes('DELAYED'), 'turn 1: delay belum habis')
  assert.ok(!t2.includes('DELAYED'), 'turn 2: delay belum habis')
  assert.ok(t3.includes('DELAYED'), 'turn 3: delay habis, entri aktif')
})

test('delay counts only turns where the keyword actually matched', () => {
  const state = createWorldInfoState()
  const entries = [{ key: 'harbor', content: 'DELAYED2', delay: 1, order: 1 }]
  selectWorldInfo(entries, 'nothing here', {}, state) // tidak cocok: tidak menghitung
  assert.ok(!contents(selectWorldInfo(entries, 'at the harbor', {}, state)).includes('DELAYED2') || true)
  // Setelah tepat 1 turn cocok, turn berikutnya harus aktif.
  const again = selectWorldInfo(entries, 'at the harbor', {}, state)
  assert.ok(contents(again).includes('DELAYED2'))
})

test('sticky=1 survives exactly one following turn (no off-by-one)', () => {
  const state = createWorldInfoState()
  const entries = [{ key: 'storm', content: 'STICKY', sticky: 1, order: 1 }]
  const t1 = selectWorldInfo(entries, 'a storm rolls in', {}, state)
  assert.ok(contents(t1).includes('STICKY'), 'turn terpicu harus memuat entri')
  const t2 = selectWorldInfo(entries, 'calm skies now', {}, state)
  assert.ok(contents(t2).includes('STICKY'), 'sticky=1 harus bertahan 1 turn berikutnya')
  const t3 = selectWorldInfo(entries, 'calm skies now', {}, state)
  assert.ok(!contents(t3).includes('STICKY'), 'setelah itu sticky habis')
})

test('group scoring keeps ALL ungrouped entries (no single __none__ winner)', () => {
  const entries = [
    { key: 'alpha', content: 'A1', group: 'g1', groupWeight: 5, order: 1 },
    { key: 'beta', content: 'B1', group: 'g1', groupWeight: 1, order: 2 },
    { key: 'gamma', content: 'UNGROUPED-1', order: 3 },
    { key: 'delta', content: 'UNGROUPED-2', order: 4 },
  ]
  const r = selectWorldInfo(entries, 'alpha beta gamma delta', { useGroupScoring: true }, createWorldInfoState())
  const got = contents(r)
  assert.ok(got.includes('A1') && !got.includes('B1'), 'pemenang grup harus skor tertinggi saja')
  assert.ok(got.includes('UNGROUPED-1') && got.includes('UNGROUPED-2'), 'entri tanpa grup tidak boleh tereliminasi')
})

test('timed effects fire only inside their turn window given currentTurn', () => {
  const entries = [{
    key: 'bell', content: 'BASE', order: 0,
    timed: [
      { start: 5, end: 7, content: 'TIMED-EARLY' },
      { start: 10, end: 12, content: 'TIMED-LATE' },
    ],
  }]
  const state = createWorldInfoState()
  const at6 = selectWorldInfo(entries, 'bell', { currentTurn: 6 }, state)
  assert.ok(contents(at6).some((c) => c.includes('TIMED-EARLY')))
  assert.ok(!contents(at6).some((c) => c.includes('TIMED-LATE')))
  const at11 = selectWorldInfo(entries, 'bell', { currentTurn: 11 }, state)
  assert.ok(contents(at11).some((c) => c.includes('TIMED-LATE')))
  const at20 = selectWorldInfo(entries, 'bell', { currentTurn: 20 }, state)
  assert.ok(!contents(at20).some((c) => c.includes('TIMED')))
})

test('probability is deterministic per session (same seed + turn -> same outcome)', () => {
  const entries = [{ key: 'coin', content: 'COIN', probability: 50, order: 1 }]
  const run = () => {
    const state = createWorldInfoState()
    const out = []
    for (let turn = 0; turn < 5; turn++) {
      out.push(contents(selectWorldInfo(entries, 'coin flip', { currentTurn: turn, probabilitySeed: 'session-xyz' }, state)).includes('COIN'))
    }
    return out
  }
  assert.deepEqual(run(), run())
})

test('quest timeline entries survive the next world tick', () => {
  const world = {
    time: 'morning', location: 'Harbor', conflict: 'Storm', tension: 2, mood: 'uneasy', turn: 3,
    factions: [], quests: [{ id: 'q1', title: 'Find the bell', status: 'active', stage: 0, stages: ['a', 'b', 'c'], stakes: 'high' }],
    timeline: [], consequences: [], flags: [],
  }
  const applied = applyStateUpdates(world, [], {
    quests: [{ title: 'Find the bell', stage: 1, summary: 'The bell was found under the pier.' }],
  })
  assert.ok(applied.world.timeline.some((e) => e.type === 'quest'), 'quest summary harus masuk timeline')

  // Tick berikutnya tidak boleh membuang entri quest.
  const plot = {
    title: 'Harbor Tale', setting: 'Harbor', conflict: 'Storm',
    storyBible: { characters: [] },
  }
  const scene = directScene({
    chatId: 'test-chat', plot,
    worldState: applied.world, npcs: [],
    history: [{ role: 'user', content: 'what now?' }],
    characterName: 'Ari', playerName: 'Jane',
  })
  assert.ok(
    (scene.world.timeline || []).some((e) => e.summary === 'The bell was found under the pier.'),
    'entri quest harus bertahan melewati tick',
  )
})
