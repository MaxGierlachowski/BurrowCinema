/** Finds the next cards for Swipen: with the model when there is one, else from the taste profile. */
import { describeTaste, runAgent, type AiConfig } from '../discover/agent.ts'
import { freshTitles, type Genres } from '../discover/feed.ts'
import type { Library } from '../discover/library.ts'
import { buildTaste, collect, rank, topGenres } from '../discover/taste.ts'
import type { DiscoverSource, Kind, Pick, Title } from '../discover/types.ts'
import { describeSwipes, mixIn, swipeEntries, type LearnedTaste } from './learn.ts'

export type CardSearch = {
  source: DiscoverSource
  library: Library
  genres: Genres
  learned: LearnedTaste
  /** Not in the library, not hidden, no answer yet, not in the stack of cards. */
  isNew: (title: Title) => boolean
  /** Films or series only. */
  kind?: Kind
}

const PICKS = 20
const AI_TIMEOUT_MS = 120_000

const NOTE = [
  'The user rates your picks one by one by swiping, and the answers are listed below: learn from them.',
  'Search several times with different genres, years and pages, and mix well known with little known titles.',
  'About every fifth pick should deliberately leave the usual taste, to find out more about it.',
].join(' ')

function tasteOf({ library, learned, genres }: CardSearch) {
  const name = (id: number) => genres.all.find((g) => g.id === id)?.name
  const idOf = (text: string) => genres.all.find((g) => g.name.toLowerCase() === text.toLowerCase())?.id
  return { name, taste: buildTaste([...library.entries, ...swipeEntries(learned.swipes, name)], idOf) }
}

export async function aiCards(search: CardSearch, config: AiConfig, language: 'de' | 'en', onStep?: (step: string) => void) {
  const { name, taste } = tasteOf(search)
  const favourites = topGenres(taste, 5).map(name).filter((n): n is string => !!n)
  const only = search.kind && (search.kind === 'movie' ? 'Films only, no series.' : 'Series only, no films.')
  const picks = await runAgent({
    config,
    source: search.source,
    hidden: (title) => !search.isNew(title),
    genres: search.genres.all,
    profile: `${describeTaste(search.library.entries, favourites)}\n${describeSwipes(search.learned)}`,
    wish: only,
    note: NOTE,
    picks: PICKS,
    timeoutMs: AI_TIMEOUT_MS,
    language,
    onStep,
  })
  return picks.filter((pick) => !search.kind || pick.kind === search.kind)
}

export async function ruleCards(search: CardSearch): Promise<Pick[]> {
  const { source, isNew, genres } = search
  const { name, taste } = tasteOf(search)
  const kinds: Kind[] = search.kind ? [search.kind] : ['movie', 'tv']
  const liked = topGenres(taste, 5)
  const likedFor = (kind: Kind) => liked.filter((id) => genres.byKind[kind].some((g) => g.id === id))

  const [similar, byGenre, popular] = await Promise.all([
    Promise.all(
      taste.seeds
        .filter((seed) => kinds.includes(seed.kind))
        .slice(0, 6)
        .map(async (seed) => ({ seed, titles: (await source.recommendations(seed.kind, seed.id).catch(() => [])).filter(isNew) })),
    ),
    Promise.all(kinds.map(async (kind) => ({ titles: likedFor(kind).length ? await freshTitles(source, { kind, genres: likedFor(kind), minRating: 6.5 }, isNew) : [] }))),
    Promise.all(kinds.map((kind) => freshTitles(source, { kind, minRating: 6.5 }, isNew))),
  ])
  const ranked = rank(collect([...similar, ...byGenre, ...popular.map((titles) => ({ titles }))]), taste, name)
  return mixIn(ranked.slice(0, PICKS), popular.flat().slice(-PICKS)).slice(0, PICKS)
}
