/**
 * Swipen: what the user said about each suggested title and what follows from it, for the model (describeSwipes) and
 * for the picks without one (swipeEntries). Pure functions, so they are unit tested.
 */
import type { LibraryEntry } from '../discover/taste.ts'
import { titleKey, type Kind, type Pick, type Title } from '../discover/types.ts'

/**
 * like: wants to see it. nope: does not. good, bad, seen: has seen it (seen: no opinion any more).
 * later: cannot say yet; teaches nothing, and the title may come again after a while.
 */
export type Answer = 'like' | 'nope' | 'good' | 'bad' | 'seen' | 'later'

export type Swipe = {
  /** titleKey, e.g. movie:603. */
  key: string
  title: string
  year?: number
  poster?: string
  /** TMDB genre ids. */
  genres: number[]
  answer: Answer
  at: number
}

/** Newest swipe first. `text`: what the model has learned, in words; written when there were `textSwipes` answers. */
export type LearnedTaste = { swipes: Swipe[]; text: string; textSwipes: number }

export const NOTHING_LEARNED: LearnedTaste = { swipes: [], text: '', textSwipes: 0 }

const LIKED: Answer[] = ['like', 'good']
const FIRST_TEXT = 10
const NEXT_TEXT = 25
/** Below this many cards the next ones are fetched. */
const REFILL_AT = 6
const LATER_MS = 30 * 24 * 3_600_000
const STARS: Partial<Record<Answer, number>> = { good: 5, like: 4, nope: 2, bad: 1 }

export const isLiked = (swipe: { answer: Answer }) => LIKED.includes(swipe.answer)

/** The answers that say something about the taste. */
export const ratedSwipes = (swipes: Swipe[]) => swipes.filter((s) => s.answer !== 'later')

/** No card for now: a real answer counts for good, "later" for 30 days. */
export const isAnswered = (swipe: Swipe, now = Date.now()) => swipe.answer !== 'later' || now - swipe.at < LATER_MS

export const toSwipe = (title: Title, answer: Answer): Swipe => ({
  key: titleKey(title),
  title: title.title,
  year: title.year,
  poster: title.poster,
  genres: title.genres,
  answer,
  at: Date.now(),
})

export function swipeTitle(swipe: Swipe): Title {
  const [kind, id] = swipe.key.split(':')
  return { kind: kind as Kind, id: Number(id), title: swipe.title, year: swipe.year, poster: swipe.poster, genres: swipe.genres }
}

export const withoutSwipe = (taste: LearnedTaste, key: string): LearnedTaste => ({ ...taste, swipes: taste.swipes.filter((s) => s.key !== key) })
export const withSwipe = (taste: LearnedTaste, swipe: Swipe): LearnedTaste => ({ ...taste, swipes: [swipe, ...withoutSwipe(taste, swipe.key).swipes] })

/** Answers as library entries, so the taste profile of Entdecken counts them like stars. */
export function swipeEntries(swipes: Swipe[], genreName: (id: number) => string | undefined): LibraryEntry[] {
  return ratedSwipes(swipes).map((swipe) => {
    const { kind, id, title, genres } = swipeTitle(swipe)
    return {
      kind,
      // Only titles the user has seen and liked are a reason for others ("Weil du … mochtest").
      tmdbId: swipe.answer === 'good' ? id : undefined,
      title,
      genres: genres.map(genreName).filter((name): name is string => !!name),
      stars: STARS[swipe.answer],
      played: swipe.answer === 'seen',
      favorite: false,
      playCount: 0,
      lastPlayed: new Date(swipe.at).toISOString(),
    }
  })
}

/** The learned text and the newest answers in a few lines for the model. */
export function describeSwipes({ text, swipes }: LearnedTaste) {
  const recent = ratedSwipes(swipes).slice(0, 60)
  const titles = (answer: Answer) =>
    recent
      .filter((s) => s.answer === answer)
      .map((s) => (s.year ? `${s.title} (${s.year})` : s.title))
      .join(', ') || '-'
  return [
    ...(text ? [`What is known about the taste: ${text}`] : []),
    `Wants to see: ${titles('like')}`,
    `Rejected suggestions: ${titles('nope')}`,
    `Has seen and liked: ${titles('good')}`,
    `Has seen and disliked: ${titles('bad')}`,
  ].join('\n')
}

/** Time to write the learned text anew? */
export const textIsDue = ({ swipes, textSwipes }: LearnedTaste) => ratedSwipes(swipes).length - textSwipes >= (textSwipes ? NEXT_TEXT : FIRST_TEXT)

/** How often each genre was liked, in percent; only genres with a few answers. */
export function genreShares(swipes: Swipe[], count = 8) {
  const genres = new Map<number, { liked: number; all: number }>()
  for (const swipe of ratedSwipes(swipes)) {
    if (swipe.answer === 'seen') continue
    for (const id of swipe.genres) {
      const g = genres.get(id) ?? { liked: 0, all: 0 }
      genres.set(id, { liked: g.liked + (isLiked(swipe) ? 1 : 0), all: g.all + 1 })
    }
  }
  return [...genres]
    .filter(([, g]) => g.all >= 3)
    .map(([id, g]) => ({ id, percent: Math.round((g.liked / g.all) * 100) }))
    .sort((a, b) => b.percent - a.percent)
    .slice(0, count)
}

/**
 * More cards are due when few are left. When the last search found only a few, it waits until half of them are used;
 * when it found none, it does not search again on its own.
 */
export const needsCards = (left: number, afterLastSearch: number) => afterLastSearch > 0 && left <= Math.min(REFILL_AT, Math.floor(afterLastSearch / 2))

/** Every fifth card comes from outside the usual taste. */
export function mixIn(picks: Pick[], others: Pick[], every = 5) {
  const rest = others.filter((o) => !picks.some((p) => titleKey(p) === titleKey(o)))
  return picks.flatMap((pick, i) => ((i + 1) % (every - 1) === 0 && rest.length ? [pick, rest.shift()!] : [pick]))
}
