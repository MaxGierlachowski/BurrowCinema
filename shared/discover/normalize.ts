import { pickTrailer, type RawVideo } from '../trailer.ts'
import type { Genre, Kind, Title, TitleDetails } from './types.ts'

/** TMDB answers in snake_case, Seerr passes the same data on in camelCase; both are read here. */
export type RawTitle = {
  id: number
  media_type?: string
  mediaType?: string
  title?: string
  name?: string
  release_date?: string
  releaseDate?: string
  first_air_date?: string
  firstAirDate?: string
  overview?: string
  poster_path?: string | null
  posterPath?: string | null
  backdrop_path?: string | null
  backdropPath?: string | null
  genre_ids?: number[]
  genreIds?: number[]
  genres?: Genre[]
  vote_average?: number
  voteAverage?: number
  vote_count?: number
  voteCount?: number
  runtime?: number
  episode_run_time?: number[]
  episodeRunTime?: number[]
  number_of_seasons?: number
  numberOfSeasons?: number
  tagline?: string
  external_ids?: { tvdb_id?: number | null; imdb_id?: string | null }
  externalIds?: { tvdbId?: number | null; imdbId?: string | null }
  imdb_id?: string | null
  videos?: { results?: RawVideo[] }
  relatedVideos?: RawVideo[]
  credits?: { cast?: { name: string }[]; crew?: { job?: string; name: string }[] }
  created_by?: { name: string }[]
  createdBy?: { name: string }[]
  release_dates?: { results?: { iso_3166_1: string; release_dates?: { certification?: string }[] }[] }
  content_ratings?: { results?: { iso_3166_1: string; rating?: string }[] }
}

/** The age rating for the country, or the US one; empty ratings count as none. */
function certification(raw: RawTitle, country: string) {
  const ratings = [
    ...(raw.release_dates?.results ?? []).map((r) => ({ country: r.iso_3166_1, rating: r.release_dates?.find((d) => d.certification)?.certification })),
    ...(raw.content_ratings?.results ?? []).map((r) => ({ country: r.iso_3166_1, rating: r.rating })),
  ]
  const of = (c: string) => ratings.find((r) => r.country === c && r.rating)?.rating
  return of(country) ?? of('US')
}

// Seerr and the test server may send whole addresses instead of TMDB paths.
const image = (path: string | null | undefined, size: string) =>
  !path ? undefined : path.startsWith('http') ? path : `https://image.tmdb.org/t/p/${size}${path}`

export function toTitle(raw: RawTitle, kind?: Kind): Title | undefined {
  const k = kind ?? raw.media_type ?? raw.mediaType
  if (k !== 'movie' && k !== 'tv') return undefined
  const date = raw.release_date || raw.first_air_date || raw.releaseDate || raw.firstAirDate || undefined
  return {
    kind: k,
    id: raw.id,
    title: raw.title ?? raw.name ?? '',
    year: date ? Number(date.slice(0, 4)) : undefined,
    date,
    overview: raw.overview || undefined,
    poster: image(raw.poster_path ?? raw.posterPath, 'w342'),
    backdrop: image(raw.backdrop_path ?? raw.backdropPath, 'w1280'),
    genres: raw.genre_ids ?? raw.genreIds ?? raw.genres?.map((g) => g.id) ?? [],
    rating: raw.vote_average ?? raw.voteAverage ?? undefined,
    votes: raw.vote_count ?? raw.voteCount ?? undefined,
  }
}

export const toTitles = (results: RawTitle[] | undefined, kind?: Kind) =>
  (results ?? []).map((raw) => toTitle(raw, kind)).filter((t): t is Title => !!t && !!t.title)

export function toDetails(raw: RawTitle, kind: Kind, country = 'DE', language = 'de'): TitleDetails {
  const ids = raw.external_ids ?? {}
  const camel = raw.externalIds ?? {}
  return {
    ...toTitle(raw, kind)!,
    genreNames: raw.genres?.map((g) => g.name) ?? [],
    runtime: raw.runtime ?? raw.episode_run_time?.[0] ?? raw.episodeRunTime?.[0],
    seasons: raw.number_of_seasons ?? raw.numberOfSeasons,
    tagline: raw.tagline || undefined,
    tvdbId: ids.tvdb_id ?? camel.tvdbId ?? undefined,
    imdbId: ids.imdb_id ?? raw.imdb_id ?? camel.imdbId ?? undefined,
    trailer: pickTrailer(raw.videos?.results ?? raw.relatedVideos, language),
    certification: certification(raw, country),
    director: raw.credits?.crew?.find((c) => c.job === 'Director')?.name ?? (raw.created_by ?? raw.createdBy)?.[0]?.name,
    cast: raw.credits?.cast?.slice(0, 3).map((c) => c.name) ?? [],
  }
}
