import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeCast, mergeCast, removeCastCharacter } from '../packages/st-core/src/story-cast.js'

test('character avatar is preserved during normalization', () => {
  const cast = normalizeCast({
    characters: [{ id: 'dewi', name: 'Dewi', role: 'mother', avatar: 'avatars/dewi.png' }],
  })
  assert.equal(cast.characters[0].avatar, 'avatars/dewi.png')
})

test('character avatar is preserved when merging Bible with approved cast', () => {
  const approved = normalizeCast({
    characters: [{ id: 'dewi', name: 'Dewi', role: 'mother', avatar: 'avatars/dewi.png' }],
  })
  const merged = mergeCast(approved, {
    characters: [{ id: 'dewi', name: 'Dewi', description: 'Ibu rumah tangga.' }],
  })
  const dewi = merged.characters.find((character) => character.name === 'Dewi')
  assert.equal(dewi.avatar, 'avatars/dewi.png')
  assert.equal(dewi.description, 'Ibu rumah tangga.')
})

test('removing a character clears every reference in the cast network', () => {
  const cast = normalizeCast({
    characters: [
      { id: 'arun', name: 'Arun', role: 'lead' },
      { id: 'mira', name: 'Mira', role: 'rival' },
    ],
    relationships: [{ sourceId: 'arun', targetId: 'mira', type: 'old friends' }],
    factions: [{ id: 'dewan', name: 'Dewan', leadership: 'mira', members: ['arun', 'mira'] }],
    scenes: [{ id: 's1', title: 'Mercusuar', presentIds: ['arun', 'mira'], absentIds: ['mira'], activeIds: ['mira'] }],
  })
  removeCastCharacter(cast, 'mira')
  assert.deepEqual(cast.characters.map((c) => c.id), ['arun'])
  assert.equal(cast.relationships.length, 0)
  assert.deepEqual(cast.factions[0].members, ['arun'])
  assert.equal(cast.factions[0].leadership, '')
  assert.deepEqual(cast.scenes[0].presentIds, ['arun'])
  assert.deepEqual(cast.scenes[0].absentIds, [])
  assert.deepEqual(cast.scenes[0].activeIds, [])
})
