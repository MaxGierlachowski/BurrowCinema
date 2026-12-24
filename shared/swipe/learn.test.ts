import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { DiscoverSource, Kind, Title } from '../discover/types.ts'
import { ruleCards } from './cards.ts'
import { describeSwipes, genreShares, isAnswered, needsCards, NOTHING_LEARNED, swipeEntries, swipeTitle, textIsDue, toSwipe, withoutSwipe, withSwipe, type Answer } from './learn.ts'

const title = (id: number, genre = 18, kind: Kind = 'movie'): Title => ({ kind, id, title: `T${id}`, year: 2020, genres: [genre] })
const swipe = (id: number, answer: Answer, genre = 18) => toSwipe(title(id, genre), answer)
const many = (count: number, answer: Answer, genre?: number) => Array.from({ length: count }, (_, i) => swipe(i, answer, genre))

describe('answers', () => {
  it('replaces the answer for the same title and takes it back', () => {
    const taste = withSwipe(withSwipe(NOTHING_LEARNED, swipe(1, 'like')), swipe(1, 'nope'))
    assert.deepEqual(taste.swipes.map((s) => s.answer), ['nope'])
    assert.equal(withoutSwipe(taste, 'movie:1').swipes.length, 0)
  })

  it('turns an answer back into its title', () => {
    const { kind, id, title: name } = swipeTitle(toSwipe(title(7, 18, 'tv'), 'like'))
    assert.deepEqual([kind, id, name], ['tv', 7, 'T7'])
  })

  it('counts like stars, and only seen and liked titles lead to similar ones', () => {
    const entries = swipeEntries([swipe(1, 'good'), swipe(2, 'like'), swipe(3, 'bad')], () => 'Drama')
    assert.deepEqual(entries.map((e) => [e.stars, e.tmdbId]), [[5, 1], [4, undefined], [1, undefined]])
  })

  it('tells the model every kind of answer', () => {
    const text = describeSwipes({ swipes: [swipe(1, 'like'), swipe(2, 'nope')], text: 'Mag Dramen.', textSwipes: 2 })
    assert.match(text, /Mag Dramen\./)
    assert.match(text, /Wants to see: T1 \(2020\)/)
    assert.match(text, /Rejected suggestions: T2 \(2020\)/)
  })

  it('learns nothing from later and shows the title again after 30 days', () => {
    const later = many(10, 'later')
    assert.equal(swipeEntries(later, () => 'Drama').length, 0)
    assert.doesNotMatch(describeSwipes({ ...NOTHING_LEARNED, swipes: later }), /T1/)
    assert.equal(textIsDue({ ...NOTHING_LEARNED, swipes: later }), false)
    const days = (count: number) => later[0].at + count * 24 * 3_600_000
    assert.deepEqual([isAnswered(later[0], days(29)), isAnswered(later[0], days(31))], [true, false])
    assert.equal(isAnswered(swipe(1, 'nope'), days(31)), true)
  })

  it('shows how often a genre was liked, not for single answers', () => {
    assert.deepEqual(genreShares([...many(3, 'like'), swipe(9, 'nope'), swipe(10, 'like', 35)]), [{ id: 18, percent: 75 }])
  })

  it('writes the taste text after 10 answers, then every 25', () => {
    assert.equal(textIsDue({ ...NOTHING_LEARNED, swipes: many(9, 'like') }), false)
    assert.equal(textIsDue({ ...NOTHING_LEARNED, swipes: many(10, 'like') }), true)
    assert.equal(textIsDue({ swipes: many(30, 'like'), text: 'x', textSwipes: 10 }), false)
  })
})

describe('needsCards', () => {
  it('searches at six cards, later when little was found and not again after nothing', () => {
    assert.equal(needsCards(6, Infinity), true)
    assert.equal(needsCards(7, 20), false)
    assert.equal(needsCards(4, 4), false)
    assert.equal(needsCards(2, 4), true)
    assert.equal(needsCards(0, 0), false)
  })
})

describe('ruleCards', () => {
  const pages = [[1, 2, 3], [4, 5, 6], [7, 8, 9]]
  const source = {
    recommendations: async () => [],
    discover: async (f) => (pages[(f.page ?? 1) - 1] ?? []).map((id) => title(id + (f.kind === 'tv' ? 100 : 0), id, f.kind)),
  } as Partial<DiscoverSource> as DiscoverSource
  const search = {
    source,
    library: { entries: [], has: () => false },
    genres: { all: [], byKind: { movie: [], tv: [] } },
    learned: NOTHING_LEARNED,
    isNew: (t: Title) => t.id !== 1,
  }

  it('leafs through the pages for titles without an answer, each once', async () => {
    const ids = (await ruleCards({ ...search, kind: 'movie' })).map((p) => p.id)
    assert.deepEqual([...ids].sort(), [2, 3, 4, 5, 6, 7, 8, 9])
  })

  it('mixes films and series unless one is wanted', async () => {
    assert.deepEqual([...new Set((await ruleCards(search)).map((p) => p.kind))].sort(), ['movie', 'tv'])
  })
})
