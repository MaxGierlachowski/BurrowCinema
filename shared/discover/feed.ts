import { t } from '../i18n.ts'
import type { Library } from './library.ts'
import { buildTaste, collect, MIN_SIGNALS, rank, topGenres, type Taste } from './taste.ts'
import { titleKey, type DiscoverSource, type Filter, type Genre, type Kind, type Pick, type Title } from './types.ts'

export type Row = { key: string; title: string; items: Pick[] }
export type Feed = { rows: Row[]; hero?: Pick; personal: boolean; taste: Taste; genres: Genre[] }

const safe = (promise: Promise<Title[]>) => promise.catch(() => [] as Title[])

/** Films and series in turns, so a mixed row does not start with ten films. */
function interleave(a: Title[], b: Title[]) {
  return Array.from({ length: Math.max(a.length, b.length) }, (_, i) => [a[i], b[i]]).flat().filter((x): x is Title => !!x)
}

export type Genres = { all: Genre[]; byKind: Record<Kind, Genre[]> }

export async function loadGenres(source: DiscoverSource): Promise<Genres> {
  const lists = await Promise.all((['movie', 'tv'] as const).map((kind) => source.genres(kind).catch(() => [] as Genre[])))
  return { all: lists.flat(), byKind: { movie: lists[0], tv: lists[1] } }
}

/** Leafs through a search until it has enough titles the user does not know yet. */
export async function freshTitles(source: DiscoverSource, filter: Filter, isNew: (title: Title) => boolean, { count = 15, pages = 10 } = {}) {
  const seen = new Set<string>()
  const fresh: Title[] = []
  for (let page = filter.page ?? 1, last = page + pages; page < last && fresh.length < count; page++) {
    const titles = (await source.discover({ ...filter, page })).filter((title) => !seen.has(titleKey(title)))
    if (!titles.length) break
    titles.forEach((title) => seen.add(titleKey(title)))
    fresh.push(...titles.filter(isNew))
  }
  return fresh
}

/**
 * The rows of Entdecken. Stage 1 (trends, new, top rated) always; stage 2 (picked for the user) once the library has
 * enough ratings and watched titles. Titles in the library or hidden by the user never show up.
 */
export async function loadFeed(source: DiscoverSource, library: Library, opts: { personal: boolean; hidden: string[] }): Promise<Feed> {
  const hidden = new Set(opts.hidden)
  const visible = (title: Title) => !library.has(title) && !hidden.has(titleKey(title))
  const genres = await loadGenres(source)
  const genreId = (name: string) => genres.all.find((g) => g.name.toLowerCase() === name.toLowerCase())?.id
  const genreName = (id: number) => genres.all.find((g) => g.id === id)?.name
  const taste = buildTaste(library.entries, genreId)
  const personal = opts.personal && taste.signals >= MIN_SIGNALS
  const liked = topGenres(taste)
  const likedFor = (kind: Kind) => liked.filter((id) => genres.byKind[kind].some((g) => g.id === id))

  const [trending, newMovies, newSeries, upcoming, topSeries] = await Promise.all([
    safe(source.trending()),
    safe(source.list('movie', 'new')),
    safe(source.list('tv', 'new')),
    safe(source.list('movie', 'upcoming')),
    safe(source.list('tv', 'top')),
  ])

  const rows: Row[] = []
  const add = (key: string, title: string, items: Pick[]) => {
    const shown = items.filter(visible)
    if (shown.length >= 3) rows.push({ key, title, items: shown.slice(0, 20) })
  }

  if (personal) {
    const seeds = taste.seeds.slice(0, 6)
    const [recs, byGenre, best] = await Promise.all([
      Promise.all(seeds.map(async (seed) => ({ seed, titles: await safe(source.recommendations(seed.kind, seed.id)) }))),
      Promise.all((['movie', 'tv'] as const).map(async (kind) => ({ titles: likedFor(kind).length ? await safe(source.discover({ kind, genres: likedFor(kind), minRating: 6.5 })) : [] }))),
      liked[0] !== undefined ? safe(source.discover({ kind: 'movie', genres: [liked[0]], sort: 'rating', minVotes: 500 })) : Promise.resolve([]),
    ])
    add('for-you', t('Für dich ausgesucht'), rank(collect([...recs, ...byGenre]).filter(visible), taste, genreName))
    for (const { seed, titles } of recs.slice(0, 2)) {
      const text = seed.loved ? t`Weil du ${seed.title} mochtest` : t`Weil du ${seed.title} geschaut hast`
      add(`seed-${seed.id}`, text, titles.map((title) => ({ ...title, reason: { tone: 'rule', text } })))
    }
    const name = liked[0] !== undefined ? genreName(liked[0]) : undefined
    if (name) add('best-genre', t`Am besten bewertet: ${name}`, best)
  }

  const trend = (text: string) => (title: Title): Pick => ({ ...title, reason: { tone: 'trend', text } })
  add('trending', t('Top 10 diese Woche'), trending.slice(0, 10).map(trend(t('Gerade im Trend'))))
  add('new', t('Neu erschienen'), interleave(newMovies, newSeries).map(trend(t('Neu erschienen'))))
  add('upcoming', t('Bald im Kino'), upcoming.map(trend(t('Bald im Kino'))))
  add('top-series', t('Am besten bewertet: Serien'), topSeries.map(trend(t('Am besten bewertet'))))

  return { rows, hero: rows[0]?.items[0], personal, taste, genres: genres.all }
}
