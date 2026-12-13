import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

// Penjaga regresi: scene-director.js adalah fasad atas scene-utils.js +
// scene-state.js. Bila seseorang menyalin definisi lokal lagi (atau
// memulihkan file lama dari git), pecahan menjadi yatim dan perbaikan
// di sana tidak berpengaruh ke runtime — test ini gagal keras.

const director = fs.readFileSync(new URL('../packages/st-core/src/index.js', import.meta.url), 'utf8')

test('scene-director imports from scene-utils, scene-state, scene-grounding, scene-presence', () => {
  // File yang dibaca adalah scene-director.js itu sendiri (bukan barrel):
  // impor internal antar-pecahan harus tetap eksplisit di sana.
  const self = fs.readFileSync(new URL('../packages/st-core/src/scene-director.js', import.meta.url), 'utf8')
  assert.match(self, /from '\.\/scene-utils\.js'/)
  assert.match(self, /from '\.\/scene-state\.js'/)
  assert.match(self, /from '\.\/scene-grounding\.js'/)
  assert.match(self, /from '\.\/scene-presence\.js'/)
  void director
})

test('scene-director does not redefine split functions locally', () => {
  for (const name of [
    'function hashString',
    'function mulberry32',
    'function normalizeLocation',
    'function applyStateUpdates',
    'function dynamicSampling',
    'function worldSnapshot',
    'function stripStateBlock',
    'function parseStateBlock',
    'function trimNarration',
    'function getCast',
    'function ensureWorldSystems',
    'function groundWorld',
    'function ensurePool',
    'function deriveWorld',
    'const GENERIC_LOCATIONS',
    'const QUEST_STAGES',
  ]) {
    assert.equal(director.includes(name), false, `${name} terdefinisi lokal lagi di scene-director.js`)
  }
})

test('public API surface preserved via re-exports', async () => {
  const mod = await import('../packages/st-core/src/index.js')
  for (const name of [
    'directScene',
    'applyStateUpdates',
    'parseStateBlock',
    'stripStateBlock',
    'trimNarration',
    'dynamicSampling',
    'worldSnapshot',
    'mentionsName',
  ]) {
    assert.equal(typeof mod[name], 'function', `${name} hilang dari API publik scene-director`)
  }
})

test('scene-state implementations match exported behavior', async () => {
  const state = await import('../packages/st-core/src/index.js')
  const world = {
    time: 'morning', location: 'Harbor', conflict: 'Storm coming', tension: 2, mood: 'uneasy',
    factions: [{ id: 'guild', name: 'Guild', goal: 'Control', attitude: 'hostile', power: 3, alliances: [], rivalries: [] }],
    quests: [{ id: 'q1', title: 'Find the bell', status: 'active', stage: 0, stages: ['a', 'b'], stakes: 'high' }],
    timeline: [], consequences: [], flags: [],
  }
  const applied = state.applyStateUpdates(world, [], {
    location: 'Harbor', tension: 4, flags: ['bell-rang'],
    factions: [{ name: 'Guild', attitude: 'allied' }],
    quests: [{ title: 'Find the bell', stage: 1 }],
  })
  assert.equal(applied.world.tension, 4)
  assert.deepEqual(applied.world.flags, ['bell-rang'])
  assert.equal(applied.world.factions[0].attitude, 'allied')
  assert.equal(applied.world.quests[0].stage, 1)
})
