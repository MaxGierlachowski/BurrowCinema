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
  tags?: number[]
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
  // Some updates answer 202 without a body.
  const text = await res.text()
  return text ? JSON.parse(text) : (undefined as T)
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
/** `download`: load the files instead of streaming them on demand (the other tool looks for the "download" tag). */
export type RequestOptions = { qualityProfileId: number; rootFolderPath: string; download?: boolean }

const DOWNLOAD_TAG = 'download'

/** The title's tags with the "download" tag added or taken out; the tag is created in Radarr/Sonarr on first use. */
async function withDownloadTag(config: ArrConfig, tags: number[] = [], download = false) {
  const all = await arrFetch<{ id: number; label: string }[]>(config, '/tag')
  let tag = all.find((t) => t.label.toLowerCase() === DOWNLOAD_TAG)?.id
  if (!tag && !download) return tags
  tag ??= (await arrFetch<{ id: number }>(config, '/tag', { method: 'POST', body: JSON.stringify({ label: DOWNLOAD_TAG }) })).id
  const others = tags.filter((t) => t !== tag)
  return download ? [...others, tag] : others
}

/** What Radarr/Sonarr take from the options when adding a title. */
const addFields = async (config: ArrConfig, raw: ArrRaw, { download, ...options }: RequestOptions) => ({
  ...options,
  tags: await withDownloadTag(config, raw.tags, download),
})

export async function getRequestOptions(kind: ArrKind) {
  const config = requireConfig(kind)
  const [profiles, folders] = await Promise.all([
    arrFetch<QualityProfile[]>(config, '/qualityprofile'),
    arrFetch<RootFolder[]>(config, '/rootfolder'),
  ])
  return { profiles, folders }
}

/** Puts a title that is already in Radarr/Sonarr on another quality profile, monitored, and searches again. */
async function changeProfile(config: ArrConfig, kind: ArrKind, entryId: number, options: RequestOptions) {
  const path = `${kind === 'radarr' ? '/movie' : '/series'}/${entryId}`
  const entry = await arrFetch<ArrRaw>(config, path)
  const tags = await withDownloadTag(config, entry.tags, options.download)
  const body = { ...entry, tags, qualityProfileId: options.qualityProfileId, monitored: true }
  await arrFetch(config, path, { method: 'PUT', body: JSON.stringify(body) })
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
  if (raw.id) return changeProfile(config, kind, raw.id, options)
  const fields = await addFields(config, raw, options)
  const body =
    kind === 'radarr'
      ? { ...raw, ...fields, monitored: true, minimumAvailability: 'released', addOptions: { searchForMovie: true } }
      : {
          ...raw,
          ...fields,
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

export type SonarrEpisode = { id: number; seasonNumber: number; episodeNumber: number; title?: string; hasFile: boolean }

/** What of a series to request: all of it, some seasons or single episodes (Sonarr episode ids). */
export type SeriesScope = { kind: 'all' } | { kind: 'seasons'; seasons: number[] } | { kind: 'episodes'; episodeIds: number[] }

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Adds a series to Sonarr; without season flags nothing is monitored or searched yet. */
async function addSeries(
  config: ArrConfig,
  raw: ArrRaw,
  options: RequestOptions,
  seasons = raw.seasons?.map((s) => ({ ...s, monitored: false })),
) {
  // Without addOptions.monitor Sonarr follows the season flags.
  const body = {
    ...raw,
    ...(await addFields(config, raw, options)),
    seasons,
    languageProfileId: 1,
    monitored: true,
    seasonFolder: true,
    addOptions: { searchForMissingEpisodes: false },
  }
  return (await arrFetch<{ id: number }>(config, '/series', { method: 'POST', body: JSON.stringify(body) })).id
}

/** Puts an added series on the chosen profile, with new season flags if given. */
async function updateSeries(config: ArrConfig, seriesId: number, options: RequestOptions, seasons?: ArrSeason[]) {
  const entry = await arrFetch<ArrRaw>(config, `/series/${seriesId}`)
  const tags = await withDownloadTag(config, entry.tags, options.download)
  const body = { ...entry, ...(seasons && { seasons }), tags, qualityProfileId: options.qualityProfileId, monitored: true }
  await arrFetch(config, `/series/${seriesId}`, { method: 'PUT', body: JSON.stringify(body) })
}

/**
 * The episodes of a series, to pick single ones. Sonarr only knows them for series it has, so a new series is
 * added first, without monitoring anything; its episodes arrive a few seconds later. Specials are left out.
 */
export async function getSonarrEpisodes(tvdbId: string, options: RequestOptions) {
  const config = requireConfig('sonarr')
  const raw = await lookup(config, 'sonarr', tvdbId)
  const seriesId = raw.id ?? (await addSeries(config, raw, options))
  for (let attempt = 0; attempt < 20; attempt++) {
    const episodes = await arrFetch<SonarrEpisode[]>(config, `/episode?seriesId=${seriesId}`)
    if (episodes.length) return episodes.filter((e) => e.seasonNumber > 0)
    await sleep(1500)
  }
  throw new Error('Sonarr hat die Folgen noch nicht geladen, bitte gleich noch einmal versuchen')
}

/**
 * Requests seasons: they get monitored and searched, the series moves to the chosen profile.
 * A series that is not in Sonarr yet is added with only these seasons monitored.
 */
export async function requestSeasons(tvdbId: string, seasonNumbers: number[], options: RequestOptions) {
  const config = requireConfig('sonarr')
  const raw = await lookup(config, 'sonarr', tvdbId)
  const wanted = new Set(seasonNumbers)
  const seasons = (raw.seasons ?? []).map((s) => ({ ...s, monitored: wanted.has(s.seasonNumber) || (!!raw.id && s.monitored) }))
  const seriesId = raw.id ?? (await addSeries(config, raw, options, seasons))
  if (raw.id) await updateSeries(config, seriesId, options, seasons)
  for (const seasonNumber of seasonNumbers) {
    await arrFetch(config, '/command', { method: 'POST', body: JSON.stringify({ name: 'SeasonSearch', seriesId, seasonNumber }) })
  }
}

export const requestSeason = (tvdbId: string, seasonNumber: number, options: RequestOptions) =>
  requestSeasons(tvdbId, [seasonNumber], options)

/** Requests single episodes of a series that is in Sonarr (see getSonarrEpisodes): monitored and searched. */
async function requestEpisodes(tvdbId: string, episodeIds: number[], options: RequestOptions) {
  const config = requireConfig('sonarr')
  const { id: seriesId } = await lookup(config, 'sonarr', tvdbId)
  if (!seriesId) throw new Error('Serie ist nicht in Sonarr')
  await updateSeries(config, seriesId, options)
  await arrFetch(config, '/episode/monitor', { method: 'PUT', body: JSON.stringify({ episodeIds, monitored: true }) })
  await arrFetch(config, '/command', { method: 'POST', body: JSON.stringify({ name: 'EpisodeSearch', episodeIds }) })
}

export function requestSeries(tvdbId: string, scope: SeriesScope, options: RequestOptions) {
  if (scope.kind === 'seasons') return requestSeasons(tvdbId, scope.seasons, options)
  if (scope.kind === 'episodes') return requestEpisodes(tvdbId, scope.episodeIds, options)
  return requestArr('sonarr', tvdbId, options)
}
