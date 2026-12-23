import { t } from '../i18n.ts'
import { toDetails, toTitles, type RawTitle } from './normalize.ts'
import { query } from './tmdb.ts'
import type { DiscoverSource, Filter, Kind } from './types.ts'

export type SeerrConfig = { url: string; apiKey: string }
type Page = { results?: RawTitle[] }

/** Seerr (Jellyseerr, Overseerr) has its own TMDB access and passes TMDB data on, so no key is needed. */
export function seerrSource(config: SeerrConfig, language: string): DiscoverSource {
  const lang = language.split('-')[0]
  const get = async <T>(path: string, params: Record<string, string | number | undefined> = {}): Promise<T> => {
    const res = await fetch(`${config.url}/api/v1${path}?${query({ language: lang, ...params })}`, {
      headers: { 'X-Api-Key': config.apiKey },
    })
    if (res.status === 401 || res.status === 403) throw new Error(t('Seerr API Key ungültig'))
    if (!res.ok) throw new Error(t`Seerr: Fehler ${res.status}`)
    return res.json()
  }
  const page = (path: string, kind?: Kind, params?: Record<string, string | number | undefined>) =>
    get<Page>(path, params).then((p) => toTitles(p.results, kind))
  const plural = (kind: Kind) => (kind === 'movie' ? 'movies' : 'tv')

  const discover = (f: Filter) => {
    const date = f.kind === 'movie' ? 'primaryReleaseDateGte' : 'firstAirDateGte'
    const sort = { popular: 'popularity.desc', rating: 'vote_average.desc', newest: f.kind === 'movie' ? 'primary_release_date.desc' : 'first_air_date.desc' }
    return page(`/discover/${plural(f.kind)}`, f.kind, {
      genre: f.genres?.join(','),
      voteAverageGte: f.minRating,
      voteCountGte: f.minVotes ?? (f.sort === 'rating' ? 300 : 50),
      [date]: f.since,
      sortBy: sort[f.sort ?? 'popular'],
      page: f.page,
    })
  }

  return {
    label: 'Seerr',
    trending: async (kind) => (await page('/discover/trending')).filter((t) => !kind || t.kind === kind),
    list: (kind, list) =>
      list === 'upcoming'
        ? page(`/discover/${plural(kind)}/upcoming`, kind)
        : discover({ kind, sort: list === 'top' ? 'rating' : 'newest', minVotes: list === 'top' ? 1000 : 20 }),
    discover,
    recommendations: (kind, id) => page(`/${kind}/${id}/recommendations`, kind),
    details: async (kind, id) => toDetails(await get<RawTitle>(`/${kind}/${id}`), kind),
    search: (text) => page('/search', undefined, { query: text }),
    genres: (kind) => get(`/genres/${kind}`),
  }
}
