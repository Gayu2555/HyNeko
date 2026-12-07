import test from 'node:test'
import assert from 'node:assert/strict'
import { countLikes, relatedDocTypes } from '../packages/st-core/src/store.js'

test('likes are stored separately and never double-counted', () => {
  // Plot tanpa angka warisan: like terpisah menambah tepat satu.
  assert.equal(countLikes({}, false), 0)
  assert.equal(countLikes({}, true), 1)
  // Angka warisan di dokumen plot tetap dipakai sebagai dasar.
  assert.equal(countLikes({ likes: 3 }, false), 3)
  assert.equal(countLikes({ likes: 3 }, true), 4)
  // Nilai kotor tidak meledakkan hitungan.
  assert.equal(countLikes({ likes: -5 }, false), 0)
  assert.equal(countLikes({ likes: 'x' }, true), 1)
})

test('deleting a plot also removes its like document', () => {
  assert.ok(relatedDocTypes('plot').includes('like'))
  assert.ok(relatedDocTypes('story').includes('like'))
})

test('deleting a plot cascades to chat and world documents', () => {
  const types = relatedDocTypes('plot')
  assert.ok(types.includes('chat'))
  assert.ok(types.includes('chat_meta'))
  assert.ok(types.includes('world_state'))
  assert.ok(types.includes('npcs'))
})

test('deleting a legacy story cascades like a plot', () => {
  assert.deepEqual(relatedDocTypes('story'), relatedDocTypes('plot'))
})

test('deleting a chat cascades metadata and world state but not the plot', () => {
  const types = relatedDocTypes('chat')
  assert.ok(types.includes('chat_meta'))
  assert.ok(types.includes('world_state'))
  assert.ok(types.includes('npcs'))
  assert.ok(!types.includes('plot'))
  assert.ok(!types.includes('story'))
})

test('unrelated documents do not cascade', () => {
  assert.deepEqual(relatedDocTypes('sourcebook'), [])
  assert.deepEqual(relatedDocTypes('profile'), [])
})
