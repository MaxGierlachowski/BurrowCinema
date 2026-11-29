import { normalizeUrl } from './storage'
import { getSettings, updateSettings } from './userSettings'

export type ArrKind = 'radarr' | 'sonarr'
export type ArrConfig = { url: string; apiKey: string }
export type ArrSettings = Partial<Record<ArrKind, ArrConfig>>

export type ArrItem = {
  source: ArrKind
  id: string
  title: string
  year?: number
  overview?: string
  poster?: string
  fanart?: string
  genres: string[]
  rating?: number
  runtime?: number
  network?: string
  seasonCount?: number
  imdbId?: string
  inArr: boolean
}

export type ArrSeason = {
  seasonNumber: number
  monitored: boolean
  statistics?: { episodeFileCount?: number; episodeCount?: number; totalEpisodeCount?: number }
}

type ArrImage = { coverType: string; remoteUrl?: string }
type ArrRating = { value?: number }
type ArrRaw = {
  id?: number
  title: string
  year?: number
  overview?: string
  images?: ArrImage[]
  genres?: string[]
  ratings?: ArrRating & { tmdb?: ArrRating; imdb?: ArrRating }
  runtime?: number
  network?: string
  seasons?: ArrSeason[]
  qualityProfileId?: number
  imdbId?: string
  tmdbId?: number
  tvdbId?: number
}

export const ARR_LABEL: Record<ArrKind, string> = { radarr: 'Radarr', sonarr: 'Sonarr' }

export const getArrSettings = (): ArrSettings => getSettings().arr ?? {}

/** Stores the connection in the user's Jellyfin profile so every device has it. */
export function setArrConfig(kind: ArrKind, config: ArrConfig | null) {
  const arr = { ...getArrSettings() }
  if (config) arr[kind] = { url: normalizeUrl(config.url), apiKey: config.apiKey.trim() }
  else delete arr[kind]
  return updateSettings({ arr })
}

export async function arrFetch<T>(config: ArrConfig, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${config.url}/api/v3${path}`, {
    ...init,
    headers: { 'X-Api-Key': config.apiKey, 'Content-Type': 'application/json' },
  })
  if (res.status === 401) throw new Error('API Key ungültig')
  if (!res.ok) {
    // Validation errors come back as [{ errorMessage }], e.g. when a title was already added.
    const body = await res.json().catch(() => null)
    throw new Error(body?.[0]?.errorMessage ?? body?.message ?? `Fehler ${res.status}`)
  }
  return res.json()
}

export function requireConfig(kind: ArrKind) {
  const config = getArrSettings()[kind]
  if (!config) throw new Error(`${ARR_LABEL[kind]} ist auf diesem Gerät nicht eingerichtet`)
  return config
}

export function image(raw: Pick<ArrRaw, 'images'>, type: string, size: string) {
  // TMDB images (Radarr) come in "original" size, which is far too large for a phone.
  return raw.images?.find((i) => i.coverType === type)?.remoteUrl?.replace('/t/p/original/', `/t/p/${size}/`)
}

function toItem(kind: ArrKind, raw: ArrRaw): ArrItem {
  const r = raw.ratings
  return {
    source: kind,
    id: String(kind === 'radarr' ? raw.tmdbId : raw.tvdbId),
    title: raw.title,
    year: raw.year || undefined,
    overview: raw.overview,
    poster: image(raw, 'poster', 'w342'),
    fanart: image(raw, 'fanart', 'w1280'),
    genres: raw.genres ?? [],
    rating: r?.tmdb?.value ?? r?.imdb?.value ?? r?.value,
    runtime: raw.runtime || undefined,
    network: raw.network,
    seasonCount: raw.seasons?.filter((s) => s.seasonNumber > 0).length,
    imdbId: raw.imdbId,
    inArr: Boolean(raw.id),
  }
}

export function testArr(config: ArrConfig) {
  return arrFetch<{ version: string }>(config, '/system/status')
}

export async function searchArr(kind: ArrKind, term: string) {
  const config = requireConfig(kind)
  const path = kind === 'radarr' ? '/movie/lookup' : '/series/lookup'
  const results = await arrFetch<ArrRaw[]>(config, `${path}?term=${encodeURIComponent(term)}`)
  return results.map((raw) => toItem(kind, raw))
}

/** The library entry when the title is already in Radarr/Sonarr, otherwise the metadata lookup. */
async function lookup(config: ArrConfig, kind: ArrKind, id: string) {
  // Radarr's lookup by TMDB id never says whether the movie is already added, so the library is asked first.
  const [existing] = await arrFetch<ArrRaw[]>(config, kind === 'radarr' ? `/movie?tmdbId=${id}` : `/series?tvdbId=${id}`)
  if (existing) return existing
  if (kind === 'radarr') return arrFetch<ArrRaw>(config, `/movie/lookup/tmdb?tmdbId=${id}`)
  const [series] = await arrFetch<ArrRaw[]>(config, `/series/lookup?term=tvdb:${id}`)
  if (!series) throw new Error('Serie nicht gefunden')
  return series
}

export async function getArrItem(kind: ArrKind, id: string) {
  return toItem(kind, await lookup(requireConfig(kind), kind, id))
}

export type QualityProfile = { id: number; name: string }
export type RootFolder = { id: number; path: string; freeSpace?: number }
export type RequestOptions = { qualityProfileId: number; rootFolderPath: string }

export async function getRequestOptions(kind: ArrKind) {
  const config = requireConfig(kind)
  const [profiles, folders] = await Promise.all([
    arrFetch<QualityProfile[]>(config, '/qualityprofile'),
    arrFetch<RootFolder[]>(config, '/rootfolder'),
  ])
  return { profiles, folders }
}

/** Puts a title that is already in Radarr/Sonarr on another quality profile, monitored, and searches again. */
async function changeProfile(config: ArrConfig, kind: ArrKind, entryId: number, qualityProfileId: number) {
  const path = `${kind === 'radarr' ? '/movie' : '/series'}/${entryId}`
  const entry = await arrFetch<Record<string, unknown>>(config, path)
  await arrFetch(config, path, { method: 'PUT', body: JSON.stringify({ ...entry, qualityProfileId, monitored: true }) })
  const search = kind === 'radarr' ? { name: 'MoviesSearch', movieIds: [entryId] } : { name: 'SeriesSearch', seriesId: entryId }
  await arrFetch(config, '/command', { method: 'POST', body: JSON.stringify(search) })
}

/**
 * Adds the title to Radarr/Sonarr, monitored, and starts the search right away. A title that is already there
 * (for example added with a profile that found nothing) switches to the chosen profile and is searched again.
 */
export async function requestArr(kind: ArrKind, id: string, options: RequestOptions) {
  const config = requireConfig(kind)
  const raw = await lookup(config, kind, id)
  if (raw.id) return changeProfile(config, kind, raw.id, options.qualityProfileId)
  const body =
    kind === 'radarr'
      ? { ...raw, ...options, monitored: true, minimumAvailability: 'released', addOptions: { searchForMovie: true } }
      : {
          ...raw,
          ...options,
          languageProfileId: 1, // only read by Sonarr v3, ignored by v4
          monitored: true,
          seasonFolder: true,
          addOptions: { monitor: 'all', searchForMissingEpisodes: true },
        }
  await arrFetch(config, kind === 'radarr' ? '/movie' : '/series', { method: 'POST', body: JSON.stringify(body) })
}

/** Sonarr's seasons of a series (TVDB id), from the library entry once it is added. Specials are left out. */
export async function getSonarrSeasons(tvdbId: string) {
  const raw = await lookup(requireConfig('sonarr'), 'sonarr', tvdbId)
  return { entryId: raw.id, seasons: (raw.seasons ?? []).filter((s) => s.seasonNumber > 0) }
}

/**
 * Requests one season: it gets monitored and searched, the series moves to the chosen profile.
 * A series that is not in Sonarr yet is added with only this season monitored.
 */
export async function requestSeason(tvdbId: string, seasonNumber: number, options: RequestOptions) {
  const config = requireConfig('sonarr')
  const raw = await lookup(config, 'sonarr', tvdbId)
  const seasons = (raw.seasons ?? []).map((s) => ({ ...s, monitored: s.seasonNumber === seasonNumber || (!!raw.id && s.monitored) }))
  let seriesId = raw.id
  if (seriesId) {
    const entry = await arrFetch<Record<string, unknown>>(config, `/series/${seriesId}`)
    const body = { ...entry, seasons, qualityProfileId: options.qualityProfileId, monitored: true }
    await arrFetch(config, `/series/${seriesId}`, { method: 'PUT', body: JSON.stringify(body) })
  } else {
    // Without addOptions.monitor Sonarr follows the season flags above.
    const body = { ...raw, ...options, seasons, languageProfileId: 1, monitored: true, seasonFolder: true, addOptions: { searchForMissingEpisodes: false } }
    seriesId = (await arrFetch<{ id: number }>(config, '/series', { method: 'POST', body: JSON.stringify(body) })).id
  }
  await arrFetch(config, '/command', { method: 'POST', body: JSON.stringify({ name: 'SeasonSearch', seriesId, seasonNumber }) })
}
