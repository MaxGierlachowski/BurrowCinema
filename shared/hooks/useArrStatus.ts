import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef } from 'react'
import { getArrSettings, getSonarrSeasons, type ArrKind } from '../arr'
import { arrStatus, getArrActivity, getArrEntry, justGrabbed, seasonStatus, type ArrActivity } from '../arrStatus'

const ACTIVE_MS = 5_000
/** While Abspielen waits for a title: every step is seconds apart. */
const FAST_MS = 2_000
const IDLE_MS = 30_000

const SEARCHES = new Set(['MoviesSearch', 'SeriesSearch', 'SeasonSearch', 'MissingEpisodeSearch'])
// A grab that is not in the queue yet counts too, so the download shows up within seconds.
const isBusy = (kind: ArrKind, a?: ArrActivity) =>
  !!a && (a.queue.length > 0 || a.commands.some((c) => SEARCHES.has(c.name)) || justGrabbed(kind, a))

/** Queue and commands of one instance, shared by every title on screen. Polls every 5 s while something runs. */
export function useArrActivity(kind: ArrKind, enabled = true, fast = false) {
  return useQuery({
    queryKey: ['arr-activity', kind],
    queryFn: () => getArrActivity(kind),
    enabled: enabled && !!getArrSettings()[kind],
    staleTime: ACTIVE_MS / 2,
    refetchInterval: (query) => (fast ? FAST_MS : isBusy(kind, query.state.data) ? ACTIVE_MS : IDLE_MS),
  })
}

/** Live status of a Radarr movie (TMDB id) or Sonarr series (TVDB id). Undefined while loading or not set up. */
export function useArrStatus(kind: ArrKind, externalId: string, enabled = true, fast = false) {
  const configured = enabled && !!getArrSettings()[kind]
  const activity = useArrActivity(kind, configured, fast)
  // While something runs the entry is reloaded more often too, so a finished file shows up quickly.
  const busy = isBusy(kind, activity.data)
  const entry = useQuery({
    queryKey: ['arr-entry', kind, externalId],
    queryFn: () => getArrEntry(kind, externalId),
    enabled: configured,
    staleTime: ACTIVE_MS,
    refetchInterval: fast ? FAST_MS : busy ? ACTIVE_MS * 2 : IDLE_MS,
  })

  // When its download leaves the queue (imported or removed), the file count has changed: reload the entry now,
  // otherwise it would briefly show "Noch nicht gefunden".
  const id = entry.data?.id
  const queued = id !== undefined && !!activity.data?.queue.some((r) => r.movieId === id || r.seriesId === id)
  const wasQueued = useRef(queued)
  const { refetch } = entry
  useEffect(() => {
    if (wasQueued.current && !queued) void refetch()
    wasQueued.current = queued
  }, [queued, refetch])
  const status = useMemo(
    () => (entry.data === undefined || !activity.data ? undefined : arrStatus(kind, entry.data, activity.data)),
    [kind, entry.data, activity.data],
  )
  // Until that reload is back, keep showing the last active state.
  const last = useRef(status)
  if (status && !status.active && last.current?.active && entry.isFetching) return last.current
  last.current = status
  return status
}

/** After a request: show the new state (usually "Wird gesucht") right away. */
export function useRefreshArrStatus() {
  const queryClient = useQueryClient()
  return (kind: ArrKind, externalId: string) => {
    void queryClient.invalidateQueries({ queryKey: ['arr-entry', kind, externalId] })
    void queryClient.invalidateQueries({ queryKey: ['arr-activity', kind] })
    if (kind === 'sonarr') void queryClient.invalidateQueries({ queryKey: ['sonarr-seasons', externalId] })
  }
}

/** All Sonarr seasons of a series (TVDB id) with their live state, for requesting seasons that are not downloaded. */
export function useSonarrSeasons(tvdbId: string | undefined) {
  const configured = !!tvdbId && !!getArrSettings().sonarr
  const activity = useArrActivity('sonarr', configured)
  const seasons = useQuery({
    queryKey: ['sonarr-seasons', tvdbId],
    queryFn: () => getSonarrSeasons(tvdbId!),
    enabled: configured,
    staleTime: ACTIVE_MS,
    refetchInterval: IDLE_MS,
  })
  return useMemo(
    () => seasons.data?.seasons.map((season) => ({ ...season, status: seasonStatus(season, seasons.data.entryId, activity.data) })) ?? [],
    [seasons.data, activity.data],
  )
}
