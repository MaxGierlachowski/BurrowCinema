import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { getSonarrEpisodes, getSonarrSeasons, type RequestOptions, type SeriesScope } from '../arr'
import { t } from '../i18n'

export type ScopeKind = SeriesScope['kind']

export const SCOPE_OPTIONS: { value: ScopeKind; label: string }[] = [
  { value: 'all', label: t('Ganze Serie') },
  { value: 'seasons', label: t('Staffeln wählen') },
  { value: 'episodes', label: t('Folgen wählen') },
]

const toggle = <T>(list: T[], value: T) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value])

const seasonHint = (stats?: { episodeFileCount?: number; totalEpisodeCount?: number }) =>
  stats?.totalEpisodeCount ? t`${stats.episodeFileCount ?? 0} von ${stats.totalEpisodeCount} da` : undefined

/**
 * The part of the request sheet that says what of a series to request. Episodes need the series in Sonarr,
 * so they load (and a new series gets added, without download) only once "Folgen wählen" is picked.
 */
export function useSeriesRequest(tvdbId: string, title: string, open: boolean, options: RequestOptions | undefined) {
  const [kind, setKind] = useState<ScopeKind>('all')
  const [seasons, setSeasons] = useState<number[]>([])
  const [episodeSeason, setEpisodeSeason] = useState<number>()
  const [episodeIds, setEpisodeIds] = useState<number[]>([])

  const seasonQuery = useQuery({ queryKey: ['sonarr-seasons', tvdbId], queryFn: () => getSonarrSeasons(tvdbId), enabled: open })
  const episodeQuery = useQuery({
    queryKey: ['sonarr-episodes', tvdbId],
    queryFn: () => getSonarrEpisodes(tvdbId, options!),
    enabled: open && kind === 'episodes' && !!options,
    staleTime: 60_000,
  })

  const seasonList = seasonQuery.data?.seasons ?? []
  const shownSeason = episodeSeason ?? seasonList[0]?.seasonNumber
  const episodes = (episodeQuery.data ?? []).filter((e) => e.seasonNumber === shownSeason)

  const sorted = [...seasons].sort((a, b) => a - b)
  const scope: SeriesScope = kind === 'seasons' ? { kind, seasons: sorted } : kind === 'episodes' ? { kind, episodeIds } : { kind }
  const ready = kind === 'all' || (kind === 'seasons' ? seasons.length > 0 : episodeIds.length > 0)
  const what =
    kind === 'seasons'
      ? t`${sorted.length === 1 ? t('Staffel') : t('Staffeln')} ${sorted.join(', ')} von ${title}`
      : kind === 'episodes'
        ? t`${episodeIds.length === 1 ? t('Eine Folge') : t`${episodeIds.length} Folgen`} von ${title}`
        : title

  return {
    kind,
    setKind,
    scope,
    ready,
    what,
    /** Seasons with how much of them is there, for the season list and the season picker of the episodes. */
    seasons: seasonList.map((s) => ({ value: s.seasonNumber, label: t`Staffel ${s.seasonNumber}`, hint: seasonHint(s.statistics) })),
    seasonsLoading: seasonQuery.isLoading,
    chosenSeasons: seasons,
    toggleSeason: (n: number) => setSeasons((list) => toggle(list, n)),
    shownSeason,
    showSeason: setEpisodeSeason,
    episodes: episodes.map((e) => ({
      value: e.id,
      label: t`F${e.episodeNumber}${e.title ? ` · ${e.title}` : ''}`,
      hint: e.hasFile ? t('Vorhanden') : undefined,
    })),
    episodesLoading: episodeQuery.isLoading,
    episodesError: episodeQuery.error?.message,
    /** A series Sonarr does not have yet gets added (nothing downloaded) to load its episodes. */
    addsForEpisodes: seasonQuery.data ? !seasonQuery.data.entryId : false,
    chosenEpisodes: episodeIds,
    toggleEpisode: (id: number) => setEpisodeIds((list) => toggle(list, id)),
    /** Back to the whole series, for the next time the sheet opens. */
    reset: () => {
      setKind('all')
      setSeasons([])
      setEpisodeIds([])
    },
  }
}
