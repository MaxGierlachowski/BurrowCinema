import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildTaste, collect, diversify, entryWeight, quality, rank, type LibraryEntry } from './taste.ts'
import type { Title } from './types.ts'

const NOW = Date.parse('2026-12-22T12:00:00Z')
const GENRES: Record<string, number> = { Drama: 18, 'Science Fiction': 878, Komödie: 35, Horror: 27 }
const genreId = (name: string) => GENRES[name]
const genreName = (id: number) => Object.keys(GENRES).find((name) => GENRES[name] === id)

const entry = (title: string, genres: string[], extra: Partial<LibraryEntry> = {}): LibraryEntry => ({
  kind: 'movie', title, genres, played: false, favorite: false, playCount: 0, ...extra,
})
const title = (id: number, genres: number[], extra: Partial<Title> = {}): Title => ({ kind: 'movie', id, title: `T${id}`, genres, ...extra })

describe('entryWeight', () => {
  it('counts stars, watched and favorites', () => {
    assert.equal(entryWeight(entry('A', [], { stars: 5 }), NOW), 1)
    assert.equal(entryWeight(entry('A', [], { stars: 1 }), NOW), -1)
    assert.ok(Math.abs(entryWeight(entry('A', [], { played: true, favorite: true, playCount: 1 }), NOW) - 1) < 1e-9)
  })

  it('halves the weight every 180 days', () => {
    const old = entry('A', [], { stars: 5, lastPlayed: new Date(NOW - 180 * 86_400_000).toISOString() })
    assert.ok(Math.abs(entryWeight(old, NOW) - 0.5) < 1e-9)
  })
})

describe('buildTaste', () => {
  const library = [
    entry('Dune', ['Science Fiction', 'Drama'], { stars: 5, tmdbId: 1 }),
    entry('Arrival', ['Science Fiction'], { played: true, tmdbId: 2 }),
    entry('Spuk', ['Horror'], { stars: 1, tmdbId: 3 }),
    entry('Ungesehen', ['Komödie']),
  ]
  const taste = buildTaste(library, genreId, NOW)

  it('counts only titles with a signal', () => assert.equal(taste.signals, 3))
  it('normalises the strongest genre to 1 and keeps dislikes negative', () => {
    assert.equal(taste.genres.get(878), 1)
    assert.ok(taste.genres.get(27)! < 0)
    assert.equal(taste.genres.has(35), false)
  })
  it('takes only liked titles as seeds, strongest first', () => {
    assert.deepEqual(taste.seeds.map((s) => s.title), ['Dune', 'Arrival'])
    assert.equal(taste.seeds[0].loved, true)
  })
})

describe('ranking', () => {
  const taste = buildTaste([entry('Dune', ['Science Fiction'], { stars: 5, tmdbId: 1 })], genreId, NOW)

  it('puts titles from a seed and the liked genre first and says why', () => {
    const candidates = collect([
      { titles: [title(10, [27], { rating: 8, votes: 5000 }), title(11, [878])] },
      { titles: [title(11, [878])], seed: taste.seeds[0] },
    ])
    const picks = rank(candidates, taste, genreName, NOW)
    assert.equal(picks[0].id, 11)
    assert.equal(picks[0].reason?.text, 'Weil du Dune mochtest')
    assert.equal(picks[1].reason, undefined)
  })

  it('names the genre when no seed led to a title', () => {
    const [pick] = rank(collect([{ titles: [title(12, [878])] }]), taste, genreName, NOW)
    assert.equal(pick.reason?.text, 'Passt zu deinem Faible für Science Fiction')
  })

  it('keeps at most three titles per main genre', () => {
    const titles = [1, 2, 3, 4, 5].map((id) => title(id, [878])).concat(title(6, [18]))
    assert.deepEqual(diversify(titles).map((t) => t.id), [1, 2, 3, 6])
  })

  it('trusts ratings with many votes more', () => {
    assert.ok(quality(9, 10) < quality(9, 10_000))
    assert.equal(quality(undefined, 0), quality(6.5, 0))
  })
})
