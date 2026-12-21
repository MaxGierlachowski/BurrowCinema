import { arrFetch, image, requireConfig, type ArrKind } from './arr'
import { queueStatus, type ArrStatus, type QueueRecord } from './arrStatus'
import { locale, t } from './i18n'

/**
 * Everything the Downloads tab shows from Radarr and Sonarr: the queue (with titles), running searches,
 * wanted titles that were not found yet, and the history of grabs, imports and failures.
 */

type Media = { id?: number; title?: string; year?: number; tmdbId?: number; tvdbId?: number; images?: { coverType: string; remoteUrl?: string }[] }
type Episode = { seasonNumber?: number; episodeNumber?: number; title?: string }

/** One row of the Downloads tab. `externalId` leads to the title's detail page. */
export type DownloadRow = {
  key: string
  kind: ArrKind
  title: string
  subtitle?: string
  poster?: string
  externalId?: string
}

export type QueueRow = DownloadRow & { status: ArrStatus }
export type HistoryEvent = 'grabbed' | 'imported' | 'failed' | 'deleted' | 'renamed' | 'ignored' | 'other'
export type HistoryRow = DownloadRow & { event: HistoryEvent; date: string; quality?: string }
export type WantedRow = DownloadRow & { unreleased: boolean }

const code = (e?: Episode) =>
  e?.seasonNumber !== undefined && e.episodeNumber !== undefined ? t`S${e.seasonNumber}:F${e.episodeNumber}` : undefined

function row(kind: ArrKind, key: string, media: Media | undefined, episode?: Episode, fallback = ''): DownloadRow {
  const externalId = kind === 'radarr' ? media?.tmdbId : media?.tvdbId
  return {
    key: `${kind}:${key}`,
    kind,
    title: media?.title ?? fallback,
    subtitle: episode ? [code(episode), episode.title].filter(Boolean).join(' · ') : media?.year ? String(media.year) : undefined,
    poster: media?.images ? image(media, 'poster', 'w154') : undefined,
    externalId: externalId ? String(externalId) : undefined,
  }
}

type FullQueueRecord = QueueRecord & { id: number; movie?: Media; series?: Media; episode?: Episode }

export async function getQueue(kind: ArrKind): Promise<QueueRow[]> {
  const path = kind === 'radarr' ? '/queue/details?includeMovie=true' : '/queue/details?includeSeries=true&includeEpisode=true'
  const records = await arrFetch<FullQueueRecord[]>(requireConfig(kind), path)
  return records.map((r) => ({
    ...row(kind, `q${r.id}`, r.movie ?? r.series, r.episode, r.title),
    status: queueStatus(kind, [r]),
  }))
}

type HistoryRecord = {
  id: number
  date: string
  eventType: string
  sourceTitle?: string
  quality?: { quality?: { name?: string } }
  movie?: Media
  series?: Media
  episode?: Episode
}

function event(type: string): HistoryEvent {
  if (type === 'grabbed') return 'grabbed'
  if (type.endsWith('Imported')) return 'imported'
  if (type === 'downloadFailed') return 'failed'
  if (type.endsWith('FileDeleted')) return 'deleted'
  if (type.endsWith('FileRenamed')) return 'renamed'
  if (type === 'downloadIgnored') return 'ignored'
  return 'other'
}

export async function getHistory(kind: ArrKind, pageSize = 40): Promise<HistoryRow[]> {
  const include = kind === 'radarr' ? 'includeMovie=true' : 'includeSeries=true&includeEpisode=true'
  const page = await arrFetch<{ records: HistoryRecord[] }>(
    requireConfig(kind),
    `/history?page=1&pageSize=${pageSize}&sortKey=date&sortDirection=descending&${include}`,
  )
  return page.records
    .map((r) => ({
      ...row(kind, `h${r.id}`, r.movie ?? r.series, r.episode, r.sourceTitle),
      event: event(r.eventType),
      date: r.date,
      quality: r.quality?.quality?.name,
    }))
    .filter((r) => r.event !== 'other')
}

type WantedRecord = Media & { isAvailable?: boolean; series?: Media; seasonNumber?: number; episodeNumber?: number; airDateUtc?: string }

/** Monitored titles without a file. Older Radarr versions have no wanted endpoint; they show nothing here. */
export async function getWanted(kind: ArrKind, pageSize = 40): Promise<WantedRow[]> {
  const path = kind === 'radarr' ? '/wanted/missing' : '/wanted/missing?includeSeries=true'
  const sep = path.includes('?') ? '&' : '?'
  const page = await arrFetch<{ records: WantedRecord[] }>(requireConfig(kind), `${path}${sep}page=1&pageSize=${pageSize}&monitored=true`).catch(
    () => ({ records: [] as WantedRecord[] }),
  )
  return page.records.map((r) =>
    kind === 'radarr'
      ? { ...row(kind, `w${r.id}`, r), unreleased: r.isAvailable === false }
      : { ...row(kind, `w${r.id}`, r.series, r), unreleased: !!r.airDateUtc && Date.parse(r.airDateUtc) > Date.now() },
  )
}

type Command = { name: string; status: string; body?: { movieIds?: number[]; seriesId?: number } }

/** Titles Radarr/Sonarr is searching for right now (from the running commands). */
export async function getSearches(kind: ArrKind, commands: Command[]): Promise<DownloadRow[]> {
  const config = requireConfig(kind)
  const ids =
    kind === 'radarr'
      ? commands.filter((c) => c.name === 'MoviesSearch').flatMap((c) => c.body?.movieIds ?? [])
      : commands.filter((c) => c.body?.seriesId !== undefined).map((c) => c.body!.seriesId!)
  const unique = [...new Set(ids)].slice(0, 10)
  const media = await Promise.all(unique.map((id) => arrFetch<Media>(config, `${kind === 'radarr' ? '/movie' : '/series'}/${id}`).catch(() => undefined)))
  return media.filter((m) => m !== undefined).map((m) => row(kind, `s${m.id}`, m))
}

/** "vor 5 Min.", "vor 3 Std.", "gestern", otherwise the date. */
export function formatWhen(iso: string, now = Date.now()) {
  const minutes = Math.round((now - Date.parse(iso)) / 60_000)
  if (minutes < 1) return t('gerade eben')
  if (minutes < 60) return t`vor ${minutes} Min.`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return t`vor ${hours} Std.`
  if (hours < 48) return 'gestern'
  return new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'short' })
}
