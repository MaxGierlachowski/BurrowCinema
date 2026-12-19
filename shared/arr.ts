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

/**
 * Profile for "Abspielen" without asking: Ultra HD on a TV, 1080p elsewhere. Without such a profile the one used
 * last, else the first.
 */
export function autoProfile(profiles: QualityProfile[], uhd: boolean, lastId?: number) {
  const wanted = uhd ? /ultra|uhd|2160|4k/i : /1080/
  return profiles.find((p) => wanted.test(p.name)) ?? profiles.find((p) => p.id === lastId) ?? profiles[0]
}

/** Options for "Abspielen": automatic profile, the folder used last (else the first), streamed on demand. */
export function autoRequestOptions(kind: ArrKind, options: { profiles: QualityProfile[]; folders: RootFolder[] }, uhd: boolean) {
  const last = getSettings().lastRequest?.[kind]
  const profile = autoProfile(options.profiles, uhd, last?.qualityProfileId)
  const folder = options.folders.find((f) => f.path === last?.rootFolderPath) ?? options.folders[0]
  if (!profile || !folder) throw new Error(`${ARR_LABEL[kind]} hat kein Qualitätsprofil oder keinen Speicherort`)
  return { profile, options: { qualityProfileId: profile.id, rootFolderPath: folder.path, download: false } satisfies RequestOptions }
}

/** Puts a title that is already in Radarr/Sonarr on another quality profile, monitored, and searches again. */
async function changeProfile(config: ArrConfig, kind: ArrKind, entryId: number, options: RequestOptions, search = true) {
  const path = `${kind === 'radarr' ? '/movie' : '/series'}/${entryId}`
  const entry = await arrFetch<ArrRaw>(config, path)
  const tags = await withDownloadTag(config, entry.tags, options.download)
  const body = { ...entry, tags, qualityProfileId: options.qualityProfileId, monitored: true }
  await arrFetch(config, path, { method: 'PUT', body: JSON.stringify(body) })
  if (!search) return
  const command = kind === 'radarr' ? { name: 'MoviesSearch', movieIds: [entryId] } : { name: 'SeriesSearch', seriesId: entryId }
  await arrFetch(config, '/command', { method: 'POST', body: JSON.stringify(command) })
}

async function addMovie(config: ArrConfig, raw: ArrRaw, options: RequestOptions, monitored: boolean, search: boolean) {
  const body = {
    ...raw,
    ...(await addFields(config, raw, options)),
    monitored,
    minimumAvailability: 'released',
    addOptions: { searchForMovie: search },
  }
  return (await arrFetch<{ id: number }>(config, '/movie', { method: 'POST', body: JSON.stringify(body) })).id
}

/**
 * Adds the title to Radarr/Sonarr, monitored, and starts the search right away. A title that is already there
 * (for example added with a profile that found nothing) switches to the chosen profile and is searched again.
 * Without `search` the title is only requested, for a release picked in the interactive search.
 */
export async function requestArr(kind: ArrKind, id: string, options: RequestOptions, search = true) {
  const config = requireConfig(kind)
  const raw = await lookup(config, kind, id)
  if (raw.id) return changeProfile(config, kind, raw.id, options, search)
  if (kind === 'radarr') {
    await addMovie(config, raw, options, true, search)
    return
  }
  const body = {
    ...raw,
    ...(await addFields(config, raw, options)),
    languageProfileId: 1, // only read by Sonarr v3, ignored by v4
    monitored: true,
    seasonFolder: true,
    addOptions: { monitor: 'all', searchForMissingEpisodes: search },
  }
  await arrFetch(config, '/series', { method: 'POST', body: JSON.stringify(body) })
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
export async function requestSeasons(tvdbId: string, seasonNumbers: number[], options: RequestOptions, search = true) {
  const config = requireConfig('sonarr')
  const raw = await lookup(config, 'sonarr', tvdbId)
  const wanted = new Set(seasonNumbers)
  const seasons = (raw.seasons ?? []).map((s) => ({ ...s, monitored: wanted.has(s.seasonNumber) || (!!raw.id && s.monitored) }))
  const seriesId = raw.id ?? (await addSeries(config, raw, options, seasons))
  if (raw.id) await updateSeries(config, seriesId, options, seasons)
  if (!search) return
  for (const seasonNumber of seasonNumbers) {
    await arrFetch(config, '/command', { method: 'POST', body: JSON.stringify({ name: 'SeasonSearch', seriesId, seasonNumber }) })
  }
}

export const requestSeason = (tvdbId: string, seasonNumber: number, options: RequestOptions) =>
  requestSeasons(tvdbId, [seasonNumber], options)

/** Requests single episodes of a series that is in Sonarr (see getSonarrEpisodes): monitored and searched. */
async function requestEpisodes(tvdbId: string, episodeIds: number[], options: RequestOptions, search = true) {
  const config = requireConfig('sonarr')
  const { id: seriesId } = await lookup(config, 'sonarr', tvdbId)
  if (!seriesId) throw new Error('Serie ist nicht in Sonarr')
  await updateSeries(config, seriesId, options)
  await arrFetch(config, '/episode/monitor', { method: 'PUT', body: JSON.stringify({ episodeIds, monitored: true }) })
  if (search) await arrFetch(config, '/command', { method: 'POST', body: JSON.stringify({ name: 'EpisodeSearch', episodeIds }) })
}

export function requestSeries(tvdbId: string, scope: SeriesScope, options: RequestOptions) {
  if (scope.kind === 'seasons') return requestSeasons(tvdbId, scope.seasons, options)
  if (scope.kind === 'episodes') return requestEpisodes(tvdbId, scope.episodeIds, options)
  return requestArr('sonarr', tvdbId, options)
}

/** A release the indexers have, as Radarr/Sonarr list it in their interactive search. */
export type ArrRelease = {
  guid: string
  indexerId: number
  indexer?: string
  title: string
  size?: number
  ageHours?: number
  quality?: { quality?: { name?: string } }
  /** Rank of the quality in the profile, higher is better. */
  qualityWeight?: number
  languages?: { name: string }[]
  protocol?: string
  seeders?: number
  rejected?: boolean
  rejections?: string[]
  /** Radarr's and Sonarr's own ranking, best first. */
  releaseWeight?: number
  /** The season or episode it was found for; grabbing it requests just that part of the series. */
  part?: ReleasePart
}

type ReleasePart = { seasonNumber: number } | { episodeId: number }

/** The Radarr id of a movie; a new one is added without monitoring or searching, so its releases can be listed. */
async function radarrMovieId(config: ArrConfig, tmdbId: string, options: RequestOptions) {
  const raw = await lookup(config, 'radarr', tmdbId)
  return raw.id ?? addMovie(config, raw, options, false, false)
}

/**
 * Interactive search: every release the indexers have for a movie, or for a part of a series. A whole series is
 * searched season by season, a few at a time so the indexers are not flooded.
 */
export async function searchReleases(kind: ArrKind, id: string, options: RequestOptions, scope: SeriesScope = { kind: 'all' }) {
  const config = requireConfig(kind)
  if (kind === 'radarr') {
    const movieId = await radarrMovieId(config, id, options)
    return arrFetch<ArrRelease[]>(config, `/release?movieId=${movieId}`)
  }
  // Sonarr searches only for series it has, with their episodes loaded.
  const episodes = await getSonarrEpisodes(id, options)
  const { id: seriesId } = await lookup(config, 'sonarr', id)
  const parts: ReleasePart[] =
    scope.kind === 'episodes'
      ? scope.episodeIds.map((episodeId) => ({ episodeId }))
      : (scope.kind === 'seasons' ? scope.seasons : [...new Set(episodes.map((e) => e.seasonNumber))]).map((seasonNumber) => ({
          seasonNumber,
        }))
  const search = async (part: ReleasePart) => {
    const query = 'episodeId' in part ? `episodeId=${part.episodeId}` : `seriesId=${seriesId}&seasonNumber=${part.seasonNumber}`
    return (await arrFetch<ArrRelease[]>(config, `/release?${query}`)).map((release) => ({ ...release, part }))
  }
  const found: ArrRelease[] = []
  for (let i = 0; i < parts.length; i += 3) found.push(...(await Promise.all(parts.slice(i, i + 3).map(search))).flat())
  // A pack of several seasons turns up in each of their searches.
  const unique = [...new Map(found.map((r) => [`${r.indexerId}:${r.guid}`, r])).values()]
  return unique.sort((a, b) => (a.releaseWeight ?? 0) - (b.releaseWeight ?? 0))
}

/**
 * Downloads a release from the interactive search. The title (or the season or episode it was found for) is
 * requested first without a search, so profile and "download" tag are set before the download starts.
 */
export async function grabRelease(kind: ArrKind, id: string, release: ArrRelease, options: RequestOptions) {
  const { part } = release
  if (!part) await requestArr(kind, id, options, false)
  else if ('episodeId' in part) await requestEpisodes(id, [part.episodeId], options, false)
  else await requestSeasons(id, [part.seasonNumber], options, false)
  const body = { guid: release.guid, indexerId: release.indexerId }
  await arrFetch(requireConfig(kind), '/release', { method: 'POST', body: JSON.stringify(body) })
}

const LANGUAGES: Record<string, string> = {
  German: 'Deutsch',
  English: 'Englisch',
  French: 'Französisch',
  Spanish: 'Spanisch',
  Italian: 'Italienisch',
  Japanese: 'Japanisch',
  Korean: 'Koreanisch',
  Unknown: 'Unbekannt',
}

/** The languages of a release, in German. */
export const releaseLanguages = (release: Pick<ArrRelease, 'languages'>) => release.languages?.map((l) => LANGUAGES[l.name] ?? l.name) ?? []

function formatAge(hours?: number) {
  if (hours === undefined) return undefined
  const days = Math.floor(hours / 24)
  if (days < 1) return `vor ${Math.max(1, Math.round(hours))} Std.`
  if (days < 31) return days === 1 ? 'vor 1 Tag' : `vor ${days} Tagen`
  if (days < 365) return `vor ${Math.floor(days / 30)} Mon.`
  return `vor ${Math.floor(days / 365)} J.`
}

const formatSize = (bytes?: number) =>
  !bytes ? undefined : bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`

/** What the release list shows of a release, the same on every device. */
export function describeRelease(release: ArrRelease) {
  const { part } = release
  return {
    title: release.title,
    quality: release.quality?.quality?.name,
    size: formatSize(release.size),
    languages: releaseLanguages(release).join(', '),
    /** Age, indexer and seeders. */
    source: [
      formatAge(release.ageHours),
      release.indexer,
      release.protocol === 'torrent' && release.seeders !== undefined ? `${release.seeders} Seeder` : undefined,
      part && 'seasonNumber' in part ? `Staffel ${part.seasonNumber}` : undefined,
    ]
      .filter(Boolean)
      .join(' · '),
    /** Why Radarr/Sonarr would not pick it themselves; it can still be downloaded. */
    problem: release.rejected ? release.rejections?.join(', ') : undefined,
  }
}

/** A file Radarr/Sonarr keep for a movie or for episodes of a series. */
export type ArrFile = {
  id: number
  name: string
  /** Size, quality and languages, for the list. */
  details: string
  /** Sonarr only: the season and the episodes in the file. */
  season?: number
  episodes?: string
}

type RawFile = {
  id: number
  relativePath?: string
  path?: string
  size?: number
  seasonNumber?: number
  quality?: { quality?: { name?: string } }
  languages?: { name: string }[]
}

const fileDetails = (f: RawFile) =>
  [formatSize(f.size), f.quality?.quality?.name, releaseLanguages(f).join(', ')].filter(Boolean).join(' · ')

/**
 * The files of a movie, or of a series. Of a series only one season or one episode can be asked for.
 * Titles that are not in Radarr/Sonarr have none.
 */
export async function getArrFiles(kind: ArrKind, externalId: string, only: { season?: number; episode?: number } = {}) {
  const config = requireConfig(kind)
  const { id } = await lookup(config, kind, externalId)
  if (!id) return []
  if (kind === 'radarr') {
    const files = await arrFetch<RawFile[]>(config, `/moviefile?movieId=${id}`)
    return files.map((f): ArrFile => ({ id: f.id, name: f.relativePath ?? f.path ?? 'Datei', details: fileDetails(f) }))
  }
  const [files, episodes] = await Promise.all([
    arrFetch<RawFile[]>(config, `/episodefile?seriesId=${id}`),
    arrFetch<(SonarrEpisode & { episodeFileId?: number })[]>(config, `/episode?seriesId=${id}`),
  ])
  const inFile = (fileId: number) => episodes.filter((e) => e.episodeFileId === fileId)
  return files
    .map((f): ArrFile & { numbers: number[] } => ({
      id: f.id,
      name: f.relativePath ?? f.path ?? 'Datei',
      details: fileDetails(f),
      season: f.seasonNumber,
      numbers: inFile(f.id).map((e) => e.episodeNumber),
      episodes: inFile(f.id)
        .map((e) => `F${e.episodeNumber}`)
        .join(', '),
    }))
    .filter(
      (f) => (only.season === undefined || f.season === only.season) && (only.episode === undefined || f.numbers.includes(only.episode)),
    )
    .sort((a, b) => (a.season ?? 0) - (b.season ?? 0) || (a.numbers[0] ?? 0) - (b.numbers[0] ?? 0))
}

/** Deletes files from disk through Radarr/Sonarr; Jellyfin drops the title with its next library scan. */
export async function deleteArrFiles(kind: ArrKind, fileIds: number[]) {
  const config = requireConfig(kind)
  const path = kind === 'radarr' ? '/moviefile' : '/episodefile'
  await Promise.all(fileIds.map((id) => arrFetch(config, `${path}/${id}`, { method: 'DELETE' })))
}
