/**
 * Stage 2 of Entdecken: a taste profile from the user's own library (stars, watched, favorites) and a score for each
 * suggestion. Pure functions, so they are unit tested.
 */
import { t } from '../i18n.ts'
import { titleKey, type Kind, type Pick, type Title } from './types.ts'

export type LibraryEntry = {
  kind: Kind
  tmdbId?: number
  title: string
  genres: string[]
  /** 1 to 5, undefined when not rated. */
  stars?: number
  played: boolean
  favorite: boolean
  playCount: number
  lastPlayed?: string
}

export type Seed = { kind: Kind; id: number; title: string; weight: number; loved: boolean }

export type Taste = {
  /** TMDB genre id to weight, the strongest liked genre is 1, disliked ones are negative. */
  genres: Map<number, number>
  seeds: Seed[]
  /** Titles the user rated, watched or marked; below MIN_SIGNALS Entdecken stays at the trends. */
  signals: number
}

export const MIN_SIGNALS = 5
const HALF_LIFE_DAYS = 180
const DAY = 86_400_000

/** How much one title says about the taste: stars count most, recent ones more than old ones. */
export function entryWeight(e: LibraryEntry, now: number) {
  const r = e.stars ? (e.stars - 3) / 2 : 0
  const raw = r + (e.played ? 0.6 : 0) + (e.favorite ? 0.4 : 0) + 0.2 * Math.min(Math.max(e.playCount - 1, 0), 3)
  const days = e.lastPlayed ? Math.max(0, (now - Date.parse(e.lastPlayed)) / DAY) : 0
  return raw * 0.5 ** (days / HALF_LIFE_DAYS)
}

/** Jellyfin keeps genre names; `genreId` maps them to TMDB ids. */
export function buildTaste(entries: LibraryEntry[], genreId: (name: string) => number | undefined, now = Date.now()): Taste {
  const genres = new Map<number, number>()
  const seeds: Seed[] = []
  let signals = 0
  for (const e of entries) {
    if (!e.stars && !e.played && !e.favorite) continue
    signals++
    const w = entryWeight(e, now)
    for (const name of e.genres) {
      const id = genreId(name)
      if (id !== undefined) genres.set(id, (genres.get(id) ?? 0) + w)
    }
    if (w > 0 && e.tmdbId) seeds.push({ kind: e.kind, id: e.tmdbId, title: e.title, weight: w, loved: (e.stars ?? 0) >= 4 })
  }
  const max = Math.max(0, ...genres.values())
  if (max > 0) for (const [id, w] of genres) genres.set(id, w / max)
  seeds.sort((a, b) => b.weight - a.weight)
  return { genres, seeds: seeds.slice(0, 8), signals }
}

export const topGenres = (taste: Taste, count = 3) =>
  [...taste.genres].filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1]).slice(0, count).map(([id]) => id)

export type Candidate = Title & { seeds: Seed[] }

/** Bayesian average: few votes pull the rating towards an ordinary 6.5. */
export function quality(rating = 0, votes = 0) {
  const m = 500
  const bayes = (votes / (votes + m)) * rating + (m / (votes + m)) * 6.5
  return Math.min(1, Math.max(0, (bayes - 5) / 4))
}

export function freshness(date: string | undefined, now: number) {
  if (!date) return 0
  const age = Math.max(0, (now - Date.parse(date)) / DAY)
  return Math.exp(-age / 365)
}

export function score(c: Candidate, taste: Taste, now = Date.now()) {
  const genre = c.genres.length ? c.genres.reduce((sum, id) => sum + (taste.genres.get(id) ?? 0), 0) / c.genres.length : 0
  const best = taste.seeds[0]?.weight || 1
  const seed = Math.min(1, c.seeds.reduce((sum, s) => sum + s.weight, 0) / best)
  return 0.45 * Math.max(-1, genre) + 0.3 * seed + 0.15 * quality(c.rating, c.votes) + 0.1 * freshness(c.date, now)
}

/** Merges the candidate lists, remembering which seed titles led to each one. */
export function collect(lists: { titles: Title[]; seed?: Seed }[]): Candidate[] {
  const byKey = new Map<string, Candidate>()
  for (const { titles, seed } of lists) {
    for (const title of titles) {
      const key = titleKey(title)
      const c = byKey.get(key) ?? { ...title, seeds: [] }
      if (seed && !c.seeds.includes(seed)) c.seeds.push(seed)
      byKey.set(key, c)
    }
  }
  return [...byKey.values()]
}

/** At most `max` titles per main genre, so one genre does not fill the whole row. */
export function diversify<T extends Title>(titles: T[], max = 3) {
  const counts = new Map<number, number>()
  return titles.filter((title) => {
    const main = title.genres[0]
    if (main === undefined) return true
    const n = counts.get(main) ?? 0
    counts.set(main, n + 1)
    return n < max
  })
}

export function rank(candidates: Candidate[], taste: Taste, genreName: (id: number) => string | undefined, now = Date.now()): Pick[] {
  const scored = candidates.map((c) => ({ c, s: score(c, taste, now) })).sort((a, b) => b.s - a.s)
  return diversify(scored.map(({ c }) => c)).map(({ seeds, ...title }) => ({ ...title, reason: reasonFor(title, seeds, taste, genreName) }))
}

function reasonFor(title: Title, seeds: Seed[], taste: Taste, genreName: (id: number) => string | undefined): Pick['reason'] {
  const seed = [...seeds].sort((a, b) => b.weight - a.weight)[0]
  if (seed) return { tone: 'rule', text: seed.loved ? t`Weil du ${seed.title} mochtest` : t`Weil du ${seed.title} geschaut hast` }
  const genre = [...title.genres].sort((a, b) => (taste.genres.get(b) ?? 0) - (taste.genres.get(a) ?? 0))[0]
  const name = genre !== undefined && (taste.genres.get(genre) ?? 0) > 0.3 ? genreName(genre) : undefined
  return name ? { tone: 'rule', text: t`Passt zu deinem Faible für ${name}` } : undefined
}
