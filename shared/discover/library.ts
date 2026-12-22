import { getAllItems, type Session } from '../jellyfin'
import { starsOf } from '../ratings'
import type { LibraryEntry } from './taste.ts'
import type { Kind } from './types.ts'

export type Library = { entries: LibraryEntry[]; has: (title: { kind: Kind; id: number }) => boolean }

/** Every film and series with its TMDB id and the user's own data, to leave out what is there and to learn the taste. */
export async function loadLibrary(s: Session): Promise<Library> {
  const items = await getAllItems(s, 'Movie,Series')
  const entries = items.map((item): LibraryEntry => {
    const tmdb = Number(item.ProviderIds?.Tmdb)
    const data = item.UserData
    return {
      kind: item.Type === 'Series' ? 'tv' : 'movie',
      tmdbId: tmdb || undefined,
      title: item.Name,
      genres: item.Genres ?? [],
      stars: starsOf(item) || undefined,
      played: Boolean(data?.Played || (data?.PlayedPercentage ?? 0) > 50),
      favorite: Boolean(data?.IsFavorite),
      playCount: data?.PlayCount ?? 0,
      lastPlayed: data?.LastPlayedDate,
    }
  })
  const ids = new Set(entries.filter((e) => e.tmdbId).map((e) => `${e.kind}:${e.tmdbId}`))
  return { entries, has: (title) => ids.has(`${title.kind}:${title.id}`) }
}
