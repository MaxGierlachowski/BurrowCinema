import { t } from '../i18n.ts'
import { toDetails, toTitles, type RawTitle } from './normalize.ts'
import type { DiscoverSource, Filter, Kind, ListName } from './types.ts'

type Params = Record<string, string | number | undefined>
/** Fetches a TMDB v3 path, e.g. from api.themoviedb.org with the user's key or through the Burrow Cinema server. */
export type TmdbGet = <T>(path: string, params: Params) => Promise<T>
type Page = { results?: RawTitle[] }

const today = () => new Date().toISOString().slice(0, 10)

const SORT = {
  movie: { popular: 'popularity.desc', rating: 'vote_average.desc', newest: 'primary_release_date.desc' },
  tv: { popular: 'popularity.desc', rating: 'vote_average.desc', newest: 'first_air_date.desc' },
}

export function tmdbSource(get: TmdbGet, label: string, language: string): DiscoverSource {
  const [lang, region] = language.split('-')
  const ask = <T>(path: string, params: Params = {}) => get<T>(path, { language, ...params })
  const page = (path: string, kind?: Kind, params?: Params) => ask<Page>(path, params).then((p) => toTitles(p.results, kind))

  const discover = (f: Filter) => {
    const date = f.kind === 'movie' ? 'primary_release_date' : 'first_air_date'
    return page(`/discover/${f.kind}`, f.kind, {
      with_genres: f.genres?.join('|'),
      'vote_average.gte': f.minRating,
      'vote_count.gte': f.minVotes ?? (f.sort === 'rating' ? 300 : 50),
      [`${date}.gte`]: f.since,
      [`${date}.lte`]: f.sort === 'newest' ? today() : undefined,
      sort_by: SORT[f.kind][f.sort ?? 'popular'],
      region: f.kind === 'movie' ? region : undefined,
      page: f.page,
    })
  }

  const LISTS: Record<ListName, Record<Kind, () => Promise<ReturnType<typeof toTitles>>>> = {
    new: { movie: () => page('/movie/now_playing', 'movie', { region }), tv: () => page('/tv/on_the_air', 'tv') },
    upcoming: {
      movie: () => page('/movie/upcoming', 'movie', { region }),
      tv: () => discover({ kind: 'tv', since: today(), minVotes: 0 }),
    },
    top: { movie: () => page('/movie/top_rated', 'movie'), tv: () => page('/tv/top_rated', 'tv') },
  }

  return {
    label,
    trending: (kind) => page(`/trending/${kind ?? 'all'}/week`, kind),
    list: (kind, list) => LISTS[list][kind](),
    discover,
    recommendations: (kind, id) => page(`/${kind}/${id}/recommendations`, kind),
    details: (kind, id) =>
      ask<RawTitle>(`/${kind}/${id}`, {
        append_to_response: `external_ids,credits,videos,${kind === 'movie' ? 'release_dates' : 'content_ratings'}`,
        include_video_language: `${lang},en,null`,
      }).then((raw) => toDetails(raw, kind, region ?? (lang === 'de' ? 'DE' : 'US'), lang)),
    search: (text) => page('/search/multi', undefined, { query: text }),
    genres: (kind) => ask<{ genres: { id: number; name: string }[] }>(`/genre/${kind}/list`).then((r) => r.genres),
  }
}

export function query(params: Params) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') search.set(key, String(value))
  return search.toString()
}

/** The user's own TMDB access: a v3 API key goes into the address, a v4 read token into the header. */
export function tmdbKeyGetter(url: string, apiKey: string): TmdbGet {
  const bearer = apiKey.includes('.')
  return async (path, params) => {
    const res = await fetch(`${url}${path}?${query(bearer ? params : { ...params, api_key: apiKey })}`, {
      headers: bearer ? { Authorization: `Bearer ${apiKey}` } : undefined,
    })
    if (res.status === 401) throw new Error(t('TMDB Key ungültig'))
    if (!res.ok) throw new Error(t`TMDB: Fehler ${res.status}`)
    return res.json()
  }
}
