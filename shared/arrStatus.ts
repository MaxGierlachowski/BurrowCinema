import { ARR_LABEL, arrFetch, requireConfig, type ArrKind, type ArrSeason } from './arr'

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
}

/** A finished search stays interesting for a while: Radarr/Sonarr need a moment until the grab shows in the queue. */
const RECENT_MS = 2 * 60_000

export type QueueRecord = {
  movieId?: number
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
  body?: { movieIds?: number[]; seriesId?: number; seasonNumber?: number }
}

/** Running commands, plus searches that finished in the last two minutes (missing in caches from older versions). */
export type ArrActivity = { queue: QueueRecord[]; commands: Command[]; recent?: Command[] }

export type ArrEntry = {
  id: number
  monitored: boolean
  qualityProfileId?: number
  hasFile?: boolean
  movieFile?: { dateAdded?: string }
  isAvailable?: boolean
  statistics?: { episodeFileCount?: number; episodeCount?: number }
}

/** Queue and running commands of one Radarr or Sonarr; one request pair serves every title on screen. */
export async function getArrActivity(kind: ArrKind): Promise<ArrActivity> {
  const config = requireConfig(kind)
  const queuePath = kind === 'radarr' ? '/queue/details?includeMovie=false' : '/queue/details?includeSeries=false&includeEpisode=false'
  const [queue, commands] = await Promise.all([arrFetch<QueueRecord[]>(config, queuePath), arrFetch<Command[]>(config, '/command')])
  const recent = commands.filter((c) => c.status === 'completed' && Date.now() - Date.parse(c.ended ?? '') < RECENT_MS)
  return { queue, commands: commands.filter((c) => c.status === 'queued' || c.status === 'started'), recent }
}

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
  searching: 'Wird gesucht',
  queued: 'In der Warteschlange',
  paused: 'Download pausiert',
  extracting: 'Wird entpackt',
  pending: 'Wartet auf Import',
  importing: 'Wird importiert',
  warning: 'Problem beim Download',
  failed: 'Download fehlgeschlagen',
  missing: 'Noch nicht gefunden',
  unreleased: 'Noch nicht erschienen',
  unmonitored: 'Nicht überwacht',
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
    return `noch ${d} ${d === 1 ? 'Tag' : 'Tage'}${rest ? ` ${rest} Std.` : ''}`
  }
  if (hours > 0) return `noch ${hours} Std.${minutes ? ` ${minutes} Min.` : ''}`
  return minutes > 0 ? `noch ${minutes} Min.` : 'gleich fertig'
}

export function queueStatus(kind: ArrKind, records: QueueRecord[]): ArrStatus {
  const phase = ORDER.find((p) => records.some((r) => recordPhase(r) === p)) ?? 'queued'
  const main = records.find((r) => recordPhase(r) === phase) ?? records[0]
  const size = records.reduce((sum, r) => sum + (r.size ?? 0), 0)
  const left = records.reduce((sum, r) => sum + (r.sizeleft ?? 0), 0)
  const progress = size > 0 ? 1 - left / size : undefined
  const episodes = kind === 'sonarr' && records.length > 1 ? `${records.length} Folgen` : undefined
  const message = main.errorMessage ?? main.statusMessages?.flatMap((m) => m.messages ?? [])[0]

  if (phase === 'downloading') {
    const percent = Math.floor((progress ?? 0) * 100)
    const sizes = size > 0 ? `${formatSize(size - left)} von ${formatSize(size)}` : undefined
    return {
      phase,
      label: `Lädt ${percent} %`,
      detail: [formatTimeLeft(main.timeleft), sizes, episodes].filter(Boolean).join(' · ') || undefined,
      progress,
      release: main.title,
      active: true,
    }
  }
  const problem = phase === 'warning' || phase === 'failed'
  const blocked = phase === 'warning' && main.trackedDownloadState?.toLowerCase() === 'importpending'
  return {
    phase,
    label: blocked ? 'Import blockiert' : (LABEL[phase] ?? phase),
    detail: (problem ? message : undefined) ?? episodes,
    progress: phase === 'paused' ? progress : undefined,
    release: main.title,
    active: true,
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
  if (!entry) return { phase: 'none', label: `Noch nicht in ${ARR_LABEL[kind]}`, active: false }
  return { ...entryStatus(kind, entry, activity), entryId: entry.id, profileId: entry.qualityProfileId }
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
  if (records.length) return queueStatus(kind, records)
  if (activity.commands.some((c) => searchFor(kind, c, entry.id))) {
    return { phase: 'searching', label: LABEL.searching!, detail: `${label} sucht nach Releases`, active: true }
  }
  if (justGrabbed(kind, activity, entry.id)) {
    return { phase: 'queued', label: 'Release gefunden', detail: 'Der Download startet gleich', active: true }
  }

  if (kind === 'sonarr') {
    const have = entry.statistics?.episodeFileCount ?? 0
    const total = entry.statistics?.episodeCount ?? 0
    if (total > 0 && have >= total)
      return { phase: 'downloaded', label: 'Alle Folgen geladen', detail: 'Erscheint bald in Jellyfin', active: false }
    if (have > 0)
      return {
        phase: 'partial',
        label: `${have} von ${total} Folgen`,
        detail: entry.monitored ? 'Fehlende Folgen werden gesucht' : undefined,
        active: false,
      }
  } else if (entry.hasFile) {
    return { phase: 'downloaded', label: 'Geladen', detail: 'Erscheint bald in Jellyfin', active: false }
  }

  if (!entry.monitored)
    return { phase: 'unmonitored', label: LABEL.unmonitored!, detail: `${label} sucht nicht automatisch`, active: false }
  if (kind === 'radarr' && entry.isAvailable === false) {
    return { phase: 'unreleased', label: LABEL.unreleased!, detail: `${label} lädt, sobald er erscheint`, active: false }
  }
  return { phase: 'missing', label: LABEL.missing!, detail: `${label} sucht regelmäßig weiter`, active: false }
}

/** Short state of one Sonarr season for the season cards, live from the queue and running searches. */
export function seasonStatus(season: ArrSeason, seriesId: number | undefined, activity?: ArrActivity): { label: string; active: boolean } {
  if (seriesId !== undefined && activity) {
    const records = activity.queue.filter((r) => r.seriesId === seriesId && r.seasonNumber === season.seasonNumber)
    if (records.length) return { label: queueStatus('sonarr', records).label, active: true }
    const forSeason = (c: Command) => c.body?.seriesId === seriesId && (c.body.seasonNumber ?? season.seasonNumber) === season.seasonNumber
    if (activity.commands.some((c) => SERIES_SEARCHES.has(c.name) && forSeason(c))) return { label: LABEL.searching!, active: true }
    if (activity.recent?.some((c) => grabbedCount(c) > 0 && forSeason(c))) return { label: 'Release gefunden', active: true }
  }
  const have = season.statistics?.episodeFileCount ?? 0
  const total = season.statistics?.totalEpisodeCount ?? 0
  if (total > 0 && have >= total) return { label: 'Geladen', active: false }
  if (have > 0) return { label: `${have} von ${total} Folgen`, active: false }
  if (!season.monitored) return { label: 'Nicht angefragt', active: false }
  return { label: season.statistics && !season.statistics.episodeCount ? LABEL.unreleased! : LABEL.missing!, active: false }
}
