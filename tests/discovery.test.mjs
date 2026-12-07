import test from 'node:test'
import assert from 'node:assert/strict'
import {
  formatRelative,
  parseCount,
  parseQuery,
  rankStories,
  searchSourcebooks,
  searchStories,
  topTags,
} from '../packages/st-core/src/discovery.js'

const NOW = Date.UTC(2026, 11, 6, 12, 0, 0)
const DAY = 86_400_000

function story(overrides) {
  return {
    id: overrides.id || overrides.title,
    title: overrides.title || overrides.id,
    desc: overrides.desc || '',
    count: overrides.count || '0',
    cover: 'from-black to-black',
    category: overrides.category || 'Featured',
    tags: overrides.tags || [],
    ...overrides,
  }
}

const stories = [
  story({ id: 'a', title: 'The Lighthouse Keeper', desc: 'A keeper watches the fog.', tags: ['horror', 'slowburn'], messages: 40, updatedAt: NOW - 2 * DAY, likes: 1 }),
  story({ id: 'b', title: 'Letters From Winter', desc: 'A cozy romance by the fire.', tags: ['romance'], messages: 9000, updatedAt: NOW - 40 * DAY, likes: 50 }),
  story({ id: 'c', title: 'Horror at the Pier', desc: 'Something moves under the dock.', tags: ['horror'], messages: 120, updatedAt: NOW - 1 * DAY, likes: 4 }),
  story({ id: 'd', title: 'Private Draft', desc: 'Not published yet.', tags: ['romance'], visibility: 'Private', published: false, updatedAt: NOW, messages: 999 }),
]

test('search counts parse human-readable numbers', () => {
  assert.equal(parseCount('62.2K'), 62200)
  assert.equal(parseCount('1,867 Plots'), 1867)
  assert.equal(parseCount(147), 147)
  assert.equal(parseCount('n/a'), 0)
})

test('query filters parse tag, creator, and category tokens', () => {
  const parsed = parseQuery('#horror @jane category:visual winter')
  assert.deepEqual(parsed.tags, ['horror'])
  assert.deepEqual(parsed.creators, ['jane'])
  assert.deepEqual(parsed.categories, ['visual'])
  assert.deepEqual(parsed.terms, ['winter'])
})

test('search ranks title and tag matches above description only', () => {
  const hits = searchStories(stories, 'horror')
  assert.deepEqual(hits.map((hit) => hit.story.id), ['c', 'a'])
  assert.ok(hits[0].score > 0)
})

test('search supports AND terms and tag filters', () => {
  assert.equal(searchStories(stories, 'cozy romance').length, 1)
  assert.equal(searchStories(stories, '#horror dock').length, 1)
  assert.equal(searchStories(stories, '#romance #horror').length, 0)
})

test('sourcebook search matches keywords and descriptions', () => {
  const books = [
    { title: 'Directing Horror', description: 'A damp atmosphere.', entries: [{ keyword: 'fog', content: 'Fog hides the dock.' }] },
    { title: 'Fantasy Basics', description: 'Magic systems.', entries: [] },
  ]
  assert.equal(searchSourcebooks(books, 'fog').length, 1)
  assert.equal(searchSourcebooks(books, 'magic').length, 1)
  assert.equal(searchSourcebooks(books, 'spaceship').length, 0)
})

test('latest mode sorts by update time and hides private drafts', () => {
  const ranked = rankStories(stories, { mode: 'latest', now: NOW })
  assert.deepEqual(ranked.map((item) => item.id), ['c', 'a', 'b'])
})

test('ranking mode prefers high engagement', () => {
  const ranked = rankStories(stories, { mode: 'ranking', now: NOW })
  assert.equal(ranked[0].id, 'b')
})

test('discovery blends recency, engagement, and interests', () => {
  const ranked = rankStories(stories, { mode: 'discover', interests: ['romance'], now: NOW })
  assert.ok(ranked.length >= 2)
  const b = ranked.find((item) => item.id === 'b')
  assert.ok(b.score > 0)
  assert.ok(ranked.every((item) => item.id !== 'd'))
})

test('trending tags are counted and sorted', () => {
  assert.deepEqual(topTags(stories, 2), ['horror', 'romance'])
})

test('relative time formatter covers minutes to weeks', () => {
  assert.equal(formatRelative(NOW - 30_000, NOW), 'just now')
  assert.equal(formatRelative(NOW - 5 * 60_000, NOW), '5m ago')
  assert.equal(formatRelative(NOW - 3 * 3_600_000, NOW), '3h ago')
  assert.equal(formatRelative(NOW - 2 * DAY, NOW), '2d ago')
  assert.equal(formatRelative(NOW - 14 * DAY, NOW), '2w ago')
})
