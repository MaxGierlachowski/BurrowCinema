import { ARR_LABEL, arrFetch, requestSeries, requireConfig, type ArrConfig, type ArrKind, type ArrSeason } from './arr'
import { nextEpisodeToPrepare, type ProblemReason } from './playFlow'
import { t } from './i18n'

/**
 * What Radarr or Sonarr is doing with a title, mirrored from their API:
 * the queue (download client state, progress, import), running search commands and the library entry.
 */
export type ArrPhase =
  | 'none'
  | 'searching'
  | 'queued'
  | 'paused'
  | 'downloading'
  | 'extracting'
  | 'pending'
  | 'importing'
  | 'warning'
  | 'failed'
  | 'downloaded'
  | 'partial'
  | 'missing'
  | 'unreleased'
  | 'unmonitored'

export type ArrStatus = {
  phase: ArrPhase
  /** Short German text for badges, e.g. "Lädt 42 %". */
  label: string
  /** Second line for the detail card: time left, sizes, episodes or the warning from Radarr/Sonarr. */
  detail?: string
  /** 0..1 while downloading. */
  progress?: number
  /** Name of the release in the download client. */
  release?: string
  /** Something is happening right now; worth polling often. */
  active: boolean
  /** Radarr/Sonarr id of the title, for "Jetzt suchen". */
  entryId?: number
  /** Quality profile it is on, for "Profil ändern". */
  profileId?: number
  /** Streamed when played (a streaming mount) instead of loaded: the title has no "download" tag. */
  onDemand?: boolean
  /** Why the queue entry has a problem, when Radarr/Sonarr say it. */
  reason?: ProblemReason
  /** When the file was imported (ms), to notice Jellyfin taking too long. */
  fileAddedAt?: number
  /** Queue entries of the title, to cancel them. */
  queueIds?: number[]
}

/** A finished search stays interesting for a while: Radarr/Sonarr need a moment until the grab shows in the queue. */
const RECENT_MS = 2 * 60_000

export type QueueRecord = {
  id?: number
  movieId?: number
  episodeId?: number
  /** Name of the download client in Radarr/Sonarr. */
  downloadClient?: string
  seriesId?: number
  seasonNumber?: number
  title?: string
  size?: number
  sizeleft?: number
  timeleft?: string
  status?: string
  trackedDownloadStatus?: string
  trackedDownloadState?: string
  statusMessages?: { title?: string; messages?: string[] }[]
  errorMessage?: string
  /** When the release was sent to the download client. */
  added?: string
}
type Command = {
  name: string
  status: string
  ended?: string
  message?: string
  body?: { movieIds?: number[]; seriesId?: number; seasonNumber?: number; episodeIds?: number[] }
}

/**
 * How titles reach Jellyfin: with a "download" tag through the client carrying that tag, without it through the
 * untagged one, which streams on demand. Without a tagged client everything is a download.
 */
export type Delivery = { downloadTag?: number; onDemandClients: string[] }

/** Running commands, plus searches that finished in the last two minutes (missing in caches from older versions). */
export type ArrActivity = { queue: QueueRecord[]; commands: Command[]; recent?: Command[]; delivery?: Delivery }

export type ArrEntry = {
  id: number
  monitored: boolean
  qualityProfileId?: number
  hasFile?: boolean
  movieFile?: { dateAdded?: string }
  isAvailable?: boolean
  tags?: number[]
  statistics?: { episodeFileCount?: number; episodeCount?: number }
}

/** Queue and running commands of one Radarr or Sonarr; one request pair serves every title on screen. */
export async function getArrActivity(kind: ArrKind): Promise<ArrActivity> {
  const config = requireConfig(kind)
  const queuePath = kind === 'radarr' ? '/queue/details?includeMovie=false' : '/queue/details?includeSeries=false&includeEpisode=false'
  const [queue, commands, delivery] = await Promise.all([
    arrFetch<QueueRecord[]>(config, queuePath),
    arrFetch<Command[]>(config, '/command'),
    getDelivery(config),
  ])
  const recent = commands.filter((c) => c.status === 'completed' && Date.now() - Date.parse(c.ended ?? '') < RECENT_MS)
  return { queue, commands: commands.filter((c) => c.status === 'queued' || c.status === 'started'), recent, delivery }
}

const DELIVERY_MS = 5 * 60_000
const deliveries = new Map<string, { at: number; value: Promise<Delivery> }>()

/** The download tag and the on demand clients; they rarely change, so they are read every few minutes only. */
function getDelivery(config: ArrConfig): Promise<Delivery> {
  const cached = deliveries.get(config.url)
  if (cached && Date.now() - cached.at < DELIVERY_MS) return cached.value
  const value = Promise.all([
    arrFetch<{ id: number; label: string }[]>(config, '/tag'),
    arrFetch<{ name: string; enable: boolean; tags?: number[] }[]>(config, '/downloadclient'),
  ]).then(([tags, clients]) => {
    const downloadTag = tags.find((t) => t.label.toLowerCase() === 'download')?.id
    const enabled = clients.filter((c) => c.enable)
    const tagged = downloadTag !== undefined && enabled.some((c) => c.tags?.includes(downloadTag))
    return { downloadTag, onDemandClients: tagged ? enabled.filter((c) => !c.tags?.length).map((c) => c.name) : [] }
  })
  value.catch(() => deliveries.delete(config.url))
  deliveries.set(config.url, { at: Date.now(), value })
  return value
}

/** Whether a title (its tags) is streamed on demand. */
export const isOnDemand = (delivery: Delivery | undefined, tags: number[] = []) =>
  !!delivery?.onDemandClients.length && (delivery.downloadTag === undefined || !tags.includes(delivery.downloadTag))

/** The title in Radarr (TMDB id) or Sonarr (TVDB id), or null when it was never added. */
export async function getArrEntry(kind: ArrKind, externalId: string): Promise<ArrEntry | null> {
  const path = kind === 'radarr' ? `/movie?tmdbId=${externalId}` : `/series?tvdbId=${externalId}`
  const [entry] = await arrFetch<ArrEntry[]>(requireConfig(kind), path)
  return entry ?? null
}

const SERIES_SEARCHES = new Set(['SeriesSearch', 'SeasonSearch', 'MissingEpisodeSearch'])

const searchFor = (kind: ArrKind, c: Command, id: number) =>
  kind === 'radarr' ? c.name === 'MoviesSearch' && !!c.body?.movieIds?.includes(id) : SERIES_SEARCHES.has(c.name) && c.body?.seriesId === id

/** Radarr and Sonarr end a search with "… search completed. 1 reports downloaded." */
const grabbedCount = (c: Command) => Number(/(\d+) reports? downloaded/.exec(c.message ?? '')?.[1] ?? 0)

/** A search that just sent a release to the download client, which is not in the queue yet. */
export const justGrabbed = (kind: ArrKind, activity: ArrActivity, id?: number) =>
  !!activity.recent?.some((c) => grabbedCount(c) > 0 && (id === undefined || searchFor(kind, c, id)))

/** Download client and import state of one queue entry. */
function recordPhase(r: QueueRecord): ArrPhase {
  const state = r.trackedDownloadState?.toLowerCase()
  const status = r.status?.toLowerCase()
  if (state === 'importing') return 'importing'
  if (state === 'failed' || state === 'failedpending' || status === 'failed') return 'failed'
  if (r.trackedDownloadStatus?.toLowerCase() === 'warning' || status === 'warning' || status === 'downloadclientunavailable')
    return 'warning'
  if (state === 'importpending' || status === 'completed') return 'pending'
  if (status === 'paused') return 'paused'
  if (status === 'downloading') return r.size && !r.sizeleft ? 'extracting' : 'downloading'
  return 'queued'
}

// The phase a group of downloads (a season) shows: the furthest along first, problems before waiting.
const ORDER: ArrPhase[] = ['importing', 'pending', 'extracting', 'downloading', 'warning', 'failed', 'paused', 'queued']

const LABEL: Partial<Record<ArrPhase, string>> = {
  searching: t('Wird gesucht'),
  queued: t('In der Warteschlange'),
  paused: t('Download pausiert'),
  extracting: t('Wird entpackt'),
  pending: t('Wartet auf Import'),
  importing: t('Wird importiert'),
  warning: t('Problem beim Download'),
  failed: t('Download fehlgeschlagen'),
  missing: t('Noch nicht gefunden'),
  unreleased: t('Noch nicht erschienen'),
  unmonitored: t('Nicht überwacht'),
}

const GB = 1024 ** 3
const formatSize = (bytes: number) => `${(bytes / GB).toFixed(bytes < 10 * GB ? 1 : 0).replace('.', ',')} GB`

/** Radarr/Sonarr send the time left as "HH:MM:SS" or "D.HH:MM:SS". */
export function formatTimeLeft(value?: string) {
  const match = /^(?:(\d+)\.)?(\d+):(\d+):(\d+)/.exec(value ?? '')
  if (!match) return undefined
  const [, days = '0', h, m] = match
  const hours = Number(days) * 24 + Number(h)
  const minutes = Number(m)
  if (hours >= 24) {
    const d = Math.floor(hours / 24)
    const rest = hours % 24
    return t`noch ${d} ${d === 1 ? t('Tag') : t('Tage')}${rest ? t` ${rest} Std.` : ''}`
  }
  if (hours > 0) return t`noch ${hours} Std.${minutes ? t` ${minutes} Min.` : ''}`
  return minutes > 0 ? t`noch ${minutes} Min.` : t('gleich fertig')
}

/** Words for a title that is streamed on demand: nothing is downloaded, the client checks the release and links it. */
const ON_DEMAND_LABEL: Partial<Record<ArrPhase, string>> = {
  queued: t('Wird bereitgestellt'),
  paused: t('Bereitstellung pausiert'),
  extracting: t('Wird bereitgestellt'),
  pending: t('Wird in Jellyfin aufgenommen'),
  importing: t('Wird in Jellyfin aufgenommen'),
  warning: t('Problem bei der Bereitstellung'),
  failed: t('Version war defekt'),
}

export function queueStatus(kind: ArrKind, records: QueueRecord[], delivery?: Delivery): ArrStatus {
  const onDemand = !!delivery?.onDemandClients.length && records.every((r) => delivery.onDemandClients.includes(r.downloadClient ?? ''))
  const queueIds = records.flatMap((r) => (r.id === undefined ? [] : [r.id]))
  const phase = ORDER.find((p) => records.some((r) => recordPhase(r) === p)) ?? 'queued'
  const main = records.find((r) => recordPhase(r) === phase) ?? records[0]
  const size = records.reduce((sum, r) => sum + (r.size ?? 0), 0)
  const left = records.reduce((sum, r) => sum + (r.sizeleft ?? 0), 0)
  const progress = size > 0 ? 1 - left / size : undefined
  const episodes = kind === 'sonarr' && records.length > 1 ? t`${records.length} Folgen` : undefined
  const message = main.errorMessage ?? main.statusMessages?.flatMap((m) => m.messages ?? [])[0]

  if (phase === 'downloading' && onDemand) {
    return {
      phase,
      label: t('Wird bereitgestellt'),
      detail: [t`Prüfung ${Math.floor((progress ?? 0) * 100)} %`, episodes].filter(Boolean).join(' · '),
      progress,
      release: main.title,
      active: true,
      onDemand,
      queueIds,
    }
  }
  if (phase === 'downloading') {
    const percent = Math.floor((progress ?? 0) * 100)
    const sizes = size > 0 ? t`${formatSize(size - left)} von ${formatSize(size)}` : undefined
    return {
      phase,
      label: t`Lädt ${percent} %`,
      detail: [formatTimeLeft(main.timeleft), sizes, episodes].filter(Boolean).join(' · ') || undefined,
      progress,
      release: main.title,
      active: true,
      // The client of the queue entry decides, not the title's tags: a download stays a download.
      onDemand,
      queueIds,
    }
  }
  const problem = phase === 'warning' || phase === 'failed'
  const blocked = phase === 'warning' && main.trackedDownloadState?.toLowerCase() === 'importpending'
  const unavailable = main.status?.toLowerCase() === 'downloadclientunavailable'
  return {
    phase,
    label: blocked ? t('Import blockiert') : ((onDemand ? ON_DEMAND_LABEL[phase] : undefined) ?? LABEL[phase] ?? phase),
    detail: (problem ? message : undefined) ?? episodes,
    progress: phase === 'paused' ? progress : undefined,
    release: main.title,
    active: true,
    onDemand,
    reason: unavailable ? 'clientUnavailable' : blocked ? 'importBlocked' : undefined,
    queueIds,
  }
}

/** Phases where a manual search can help. */
export const canSearch = (s?: ArrStatus) => !!s?.entryId && ['missing', 'partial', 'failed', 'warning', 'unmonitored'].includes(s.phase)

/** Starts the same search as the button in Radarr/Sonarr. */
export function searchArrNow(kind: ArrKind, entryId: number) {
  const body = kind === 'radarr' ? { name: 'MoviesSearch', movieIds: [entryId] } : { name: 'SeriesSearch', seriesId: entryId }
  return arrFetch(requireConfig(kind), '/command', { method: 'POST', body: JSON.stringify(body) })
}

export function arrStatus(kind: ArrKind, entry: ArrEntry | null, activity: ArrActivity): ArrStatus {
  if (!entry) return { phase: 'none', label: t`Noch nicht in ${ARR_LABEL[kind]}`, active: false }
  const onDemand = isOnDemand(activity.delivery, entry.tags)
  const fileAddedAt = Date.parse(entry.movieFile?.dateAdded ?? '') || undefined
  return { onDemand, fileAddedAt, ...entryStatus(kind, entry, activity), entryId: entry.id, profileId: entry.qualityProfileId }
}

function entryStatus(kind: ArrKind, entry: ArrEntry, activity: ArrActivity): ArrStatus {
  const label = ARR_LABEL[kind]

  // A download client can keep reporting a release whose file is already imported (the on demand streaming one
  // does), so a record older than the movie's file or marked imported is over.
  const fileAdded = Date.parse(entry.movieFile?.dateAdded ?? '')
  const records = activity.queue.filter(
    (r) =>
      (kind === 'radarr' ? r.movieId : r.seriesId) === entry.id &&
      r.trackedDownloadState?.toLowerCase() !== 'imported' &&
      !(fileAdded >= Date.parse(r.added ?? '')),
  )
  if (records.length) return queueStatus(kind, records, activity.delivery)
  if (activity.commands.some((c) => searchFor(kind, c, entry.id))) {
    return { phase: 'searching', label: LABEL.searching!, detail: t`${label} sucht nach Releases`, active: true }
  }
  if (justGrabbed(kind, activity, entry.id)) {
    return { phase: 'queued', label: t('Release gefunden'), detail: t('Der Download startet gleich'), active: true }
  }

  if (kind === 'sonarr') {
    const have = entry.statistics?.episodeFileCount ?? 0
    const total = entry.statistics?.episodeCount ?? 0
    if (total > 0 && have >= total)
      return {
        phase: 'downloaded',
        label: onDemandWord(entry, activity, t('Alle Folgen bereit'), t('Alle Folgen geladen')),
        detail: t('Erscheint bald in Jellyfin'),
        active: false,
      }
    if (have > 0)
      return {
        phase: 'partial',
        label: t`${have} von ${total} Folgen`,
        detail: entry.monitored ? t('Fehlende Folgen werden gesucht') : undefined,
        active: false,
      }
  } else if (entry.hasFile) {
    return {
      phase: 'downloaded',
      label: onDemandWord(entry, activity, t('Bereit'), t('Geladen')),
      detail: t('Erscheint bald in Jellyfin'),
      active: false,
    }
  }

  if (!entry.monitored)
    return { phase: 'unmonitored', label: LABEL.unmonitored!, detail: t`${label} sucht nicht automatisch`, active: false }
  if (kind === 'radarr' && entry.isAvailable === false) {
    return { phase: 'unreleased', label: LABEL.unreleased!, detail: t`${label} lädt, sobald er erscheint`, active: false }
  }
  return { phase: 'missing', label: LABEL.missing!, detail: t`${label} sucht regelmäßig weiter`, active: false }
}

/** Short state of one Sonarr season for the season cards, live from the queue and running searches. */
export function seasonStatus(season: ArrSeason, seriesId: number | undefined, activity?: ArrActivity): { label: string; active: boolean } {
  if (seriesId !== undefined && activity) {
    const records = activity.queue.filter((r) => r.seriesId === seriesId && r.seasonNumber === season.seasonNumber)
    if (records.length) return { label: queueStatus('sonarr', records, activity.delivery).label, active: true }
    const forSeason = (c: Command) => c.body?.seriesId === seriesId && (c.body.seasonNumber ?? season.seasonNumber) === season.seasonNumber
    if (activity.commands.some((c) => SERIES_SEARCHES.has(c.name) && forSeason(c))) return { label: LABEL.searching!, active: true }
    if (activity.recent?.some((c) => grabbedCount(c) > 0 && forSeason(c))) return { label: t('Release gefunden'), active: true }
  }
  const have = season.statistics?.episodeFileCount ?? 0
  const total = season.statistics?.totalEpisodeCount ?? 0
  if (total > 0 && have >= total) return { label: t('Geladen'), active: false }
  if (have > 0) return { label: t`${have} von ${total} Folgen`, active: false }
  if (!season.monitored) return { label: t('Nicht angefragt'), active: false }
  return { label: season.statistics && !season.statistics.episodeCount ? LABEL.unreleased! : LABEL.missing!, active: false }
}

const onDemandWord = (entry: ArrEntry, activity: ArrActivity, onDemand: string, download: string) =>
  isOnDemand(activity.delivery, entry.tags) ? onDemand : download

/** A Sonarr episode with what the status needs. */
export type ArrEpisode = {
  id: number
  seasonNumber: number
  episodeNumber: number
  hasFile: boolean
  monitored: boolean
  airDateUtc?: string
  episodeFileId?: number
}

/** The series in Sonarr and one of its episodes, with the time its file was imported. Null when not in Sonarr. */
export async function getEpisodeEntry(tvdbId: string, season: number, episode: number) {
  const config = requireConfig('sonarr')
  const series = await getArrEntry('sonarr', tvdbId)
  if (!series) return null
  const episodes = await arrFetch<ArrEpisode[]>(config, `/episode?seriesId=${series.id}&seasonNumber=${season}`)
  const found = episodes.find((e) => e.episodeNumber === episode)
  if (!found) return { series, episode: undefined, fileAddedAt: undefined }
  const file =
    found.hasFile && found.episodeFileId ? await arrFetch<{ dateAdded?: string }>(config, `/episodefile/${found.episodeFileId}`) : undefined
  return { series, episode: found, fileAddedAt: Date.parse(file?.dateAdded ?? '') || undefined }
}

/** Status of a single episode: its own queue entries and searches, else whether its file is there. */
export function episodeStatus(series: ArrEntry, episode: ArrEpisode, activity: ArrActivity, fileAddedAt?: number): ArrStatus {
  const onDemand = isOnDemand(activity.delivery, series.tags)
  const base = { entryId: series.id, profileId: series.qualityProfileId, onDemand, fileAddedAt }
  const records = activity.queue.filter(
    (r) =>
      r.episodeId === episode.id &&
      r.trackedDownloadState?.toLowerCase() !== 'imported' &&
      !(fileAddedAt && fileAddedAt >= Date.parse(r.added ?? '')),
  )
  if (records.length) return { ...base, ...queueStatus('sonarr', records, activity.delivery) }
  const searching = (c: Command) => c.name === 'EpisodeSearch' && !!c.body?.episodeIds?.includes(episode.id)
  if (activity.commands.some(searching)) return { ...base, phase: 'searching', label: LABEL.searching!, active: true }
  if (activity.recent?.some((c) => searching(c) && grabbedCount(c) > 0))
    return { ...base, phase: 'queued', label: t('Release gefunden'), active: true }
  if (episode.hasFile) return { ...base, phase: 'downloaded', label: onDemand ? t('Bereit') : t('Geladen'), active: false }
  if (!episode.airDateUtc || Date.parse(episode.airDateUtc) > Date.now())
    return { ...base, phase: 'unreleased', label: LABEL.unreleased!, active: false }
  if (!episode.monitored) return { ...base, phase: 'unmonitored', label: LABEL.unmonitored!, active: false }
  return { ...base, phase: 'missing', label: LABEL.missing!, active: false }
}

/** Versions that failed since `since` (ms), newest message first; Radarr/Sonarr search again by themselves. */
export async function getFailures(kind: ArrKind, entryId: number, since: number, episodeId?: number) {
  const path =
    kind === 'radarr'
      ? `/history/movie?movieId=${entryId}&eventType=downloadFailed`
      : `/history/series?seriesId=${entryId}&eventType=downloadFailed`
  const records = await arrFetch<{ date: string; episodeId?: number; data?: { message?: string } }[]>(requireConfig(kind), path)
  const failed = records
    .filter((r) => Date.parse(r.date) >= since && (episodeId === undefined || r.episodeId === episodeId))
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
  return { count: failed.length, last: failed[0]?.data?.message }
}

/**
 * Stops a play request: its queue entries leave the client (no blocklist, the release is fine). A title this press
 * added is removed again; a single episode is no longer monitored.
 */
export async function cancelPlayRequest(kind: ArrKind, queueIds: number[], added?: { entryId: number } | { episodeId: number }) {
  const config = requireConfig(kind)
  for (const id of queueIds) {
    await arrFetch(config, `/queue/${id}?removeFromClient=true&blocklist=false`, { method: 'DELETE' })
  }
  if (!added) return
  if ('episodeId' in added) {
    await arrFetch(config, '/episode/monitor', { method: 'PUT', body: JSON.stringify({ episodeIds: [added.episodeId], monitored: false }) })
  } else {
    const path = kind === 'radarr' ? `/movie/${added.entryId}?deleteFiles=true` : `/series/${added.entryId}?deleteFiles=true`
    await arrFetch(config, path, { method: 'DELETE' })
  }
}

/**
 * While an episode plays: requests the next one On Demand when it is missing and has aired, on the series' own
 * profile. Only for series that stream on demand (no "download" tag). Returns what was requested, or null.
 */
export async function prepareNextEpisode(tvdbId: string, current: { season: number; episode: number }) {
  const config = requireConfig('sonarr')
  const series = await getArrEntry('sonarr', tvdbId)
  if (!series?.qualityProfileId) return null
  const delivery = await getDelivery(config)
  if (!isOnDemand(delivery, series.tags)) return null
  const episodes = await arrFetch<ArrEpisode[]>(config, `/episode?seriesId=${series.id}`)
  const next = nextEpisodeToPrepare(episodes, current, Date.now())
  if (!next) return null
  const options = { qualityProfileId: series.qualityProfileId, rootFolderPath: '', download: false }
  await requestSeries(tvdbId, { kind: 'episodes', episodeIds: [next.id] }, options)
  return { episodeId: next.id, season: next.seasonNumber, episode: next.episodeNumber }
}
