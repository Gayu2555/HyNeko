import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeBible, plotFieldsFromBible } from '../packages/st-core/src/story-stages.js'

test('plot fields use the edited Story Bible as the canonical source', () => {
  const bible = normalizeBible({
    storyOverview: 'Lentera Garam. Sebuah surat dari masa depan.',
    corePremise: 'Kebenaran keluarga lebih berbahaya daripada laut.',
    worldLore: 'Pelabuhan Ujung Larut hidup dari garam.',
    historicalBackground: 'Badai 1887 menenggelamkan kota lama.',
    openingScenario: 'Botol terdampar di kolong rumah Arun.',
  })
  const draft = {
    title: 'Lentera Garam',
    setting: 'Ujung Larut',
    tags: ['mystery', 'coastal'],
    description: 'Deskripsi lama yang seharusnya diganti.',
    episode: 'Episode lama.',
    about: 'About lama.',
  }
  const fields = plotFieldsFromBible(bible, draft)
  assert.equal(fields.title, 'Lentera Garam')
  assert.equal(fields.setting, 'Ujung Larut')
  assert.equal(fields.description, 'Kebenaran keluarga lebih berbahaya daripada laut.')
  assert.equal(fields.episode, 'Botol terdampar di kolong rumah Arun.')
  assert.match(fields.about, /Pelabuhan Ujung Larut hidup dari garam\./)
  assert.match(fields.about, /Badai 1887 menenggelamkan kota lama\./)
  assert.equal(fields.tags, 'mystery, coastal')
})

test('plot fields fall back to the draft when the Bible is empty', () => {
  const fields = plotFieldsFromBible({}, {
    title: 'Draft Only',
    description: 'Dari draft.',
    episode: 'Episode draft.',
    about: 'About draft.',
    category: 'Visual Novel',
  })
  assert.equal(fields.title, 'Draft Only')
  assert.equal(fields.description, 'Dari draft.')
  assert.equal(fields.episode, 'Episode draft.')
  assert.equal(fields.about, 'About draft.')
  assert.equal(fields.category, 'Visual Novel')
})
