import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { getArrSettings, getRequestOptions, getSonarrEpisodes, requestArr, requestSeries, type RequestOptions } from '../arr'
import { cancelPlayRequest, episodeStatus, getArrEntry, getEpisodeEntry, getFailures, type ArrStatus } from '../arrStatus'
import { getMe, getSeriesEpisode, refreshLibrary } from '../jellyfin'
import { defaultProfile, lowerProfile, playBox, resolvePlayDefaults, type BoxAction, type ScreenClass } from '../playFlow'
import { getSettings, updateSettings } from '../userSettings'
import { useArrActivity, useArrStatus, useRefreshArrStatus } from './useArrStatus'
import { useSession } from './useAuth'
import { useLibraryMatch } from './useLibraryMatch'
import { t } from '../i18n'

/** A film (TMDB id) or one episode of a series (TVDB id) that is not in Jellyfin yet. */
export type PlayTarget =
  | { kind: 'radarr'; id: string; title: string; runtimeMinutes?: number }
  | { kind: 'sonarr'; id: string; title: string; season: number; episode: number }

type PlayRequest = {
  at: number
  /** Since when the user waits: the press, or the last "Weiter warten". */
  waitingSince: number
  options: RequestOptions
  profileName?: string
  /** What this press added, so Abbrechen can take it out again. */
  added?: { entryId: number } | { episodeId: number }
}

// A request outlives the page: coming back shows its box again, the player still starts once it is ready.
const requests = new Map<string, PlayRequest>()
const keyOf = (t: PlayTarget) => (t.kind === 'radarr' ? `radarr:${t.id}` : `sonarr:${t.id}:${t.season}:${t.episode}`)

const PROBLEMS = new Set(['warning', 'failed'])

/**
 * Abspielen for a title that is not in Jellyfin yet: requests it with the user's defaults (profile for the screen,
 * On Demand or Download), follows Radarr/Sonarr and Jellyfin every 2 s, and calls `onReady` with the Jellyfin item
 * once it can play. `box` is what the status box on the page shows; `act` runs the box's action.
 */
export function usePlayFlow(target: PlayTarget, { screen, onReady }: { screen: ScreenClass; onReady: (itemId: string) => void }) {
  const { kind, id } = target
  const key = keyOf(target)
  const session = useSession()
  const queryClient = useQueryClient()
  const refreshStatus = useRefreshArrStatus()
  const configured = !!getArrSettings()[kind]
  const settings = resolvePlayDefaults(getSettings().playDefaults)
  const [request, setRequest] = useState(() => requests.get(key))
  const fast = !!request

  const options = useQuery({
    queryKey: ['arr-options', kind],
    queryFn: () => getRequestOptions(kind),
    enabled: configured,
    staleTime: 5 * 60_000,
  })
  const last: Partial<RequestOptions> = getSettings().lastRequest?.[kind] ?? {}
  const runtimeMinutes = target.kind === 'radarr' ? target.runtimeMinutes : undefined
  const profiles = options.data?.profiles ?? []
  const planned = defaultProfile(profiles, screen, settings[kind], { runtimeMinutes, lastUsed: last.qualityProfileId })

  const status = useTargetStatus(target, configured, fast)
  const failures = useQuery({
    queryKey: ['arr-failures', key, request?.at],
    queryFn: () => getFailures(kind, status!.entryId!, request!.at, target.kind === 'sonarr' ? episodeIdOf(request) : undefined),
    enabled: !!request && status?.entryId !== undefined,
    refetchInterval: 5_000,
  })

  const item = useJellyfinItem(target, fast)

  // The box compares times (Jellyfin slower than 2 min after the import); a clock keeps render pure.
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!request) return
    const timer = setInterval(() => setNow(Date.now()), 5_000)
    return () => clearInterval(timer)
  }, [request])

  // The player opens once, as soon as Jellyfin has the title, while this page is open.
  const started = useRef(false)
  const latestReady = useRef(onReady)
  useEffect(() => {
    latestReady.current = onReady
  })
  useEffect(() => {
    if (!request || !item || started.current) return
    started.current = true
    requests.delete(key)
    if (settings.autoStart) latestReady.current(item)
  }, [request, item, key, settings.autoStart])

  const play = useMutation({
    mutationFn: async (choice: Partial<RequestOptions> = {}) => {
      const folders = options.data?.folders ?? []
      const chosen: RequestOptions = {
        qualityProfileId: choice.qualityProfileId ?? planned?.id ?? profiles[0]?.id,
        rootFolderPath: choice.rootFolderPath ?? folders.find((f) => f.path === last.rootFolderPath)?.path ?? folders[0]?.path ?? '',
        download: choice.download ?? settings.download,
      }
      if (!chosen.qualityProfileId || !chosen.rootFolderPath)
        throw new Error(t`${kind === 'radarr' ? 'Radarr' : 'Sonarr'} hat kein Profil oder keinen Ordner`)
      updateSettings({ lastRequest: { ...getSettings().lastRequest, [kind]: chosen } }).catch(() => undefined)
      const before = await getArrEntry(kind, id)
      let added: PlayRequest['added']
      if (target.kind === 'radarr') {
        await requestArr('radarr', id, chosen)
        if (!before) added = { entryId: (await getArrEntry('radarr', id))!.id }
      } else {
        const episodes = await getSonarrEpisodes(id, chosen)
        const episode = episodes.find((e) => e.seasonNumber === target.season && e.episodeNumber === target.episode)
        if (!episode) throw new Error(t`Sonarr kennt Folge ${target.episode} von Staffel ${target.season} nicht`)
        await requestSeries(id, { kind: 'episodes', episodeIds: [episode.id] }, chosen)
        added = before ? { episodeId: episode.id } : { entryId: (await getArrEntry('sonarr', id))!.id }
      }
      const profileName = profiles.find((p) => p.id === chosen.qualityProfileId)?.name
      return { at: Date.now(), waitingSince: Date.now(), options: chosen, profileName, added: request?.added ?? added }
    },
    onSuccess: (next) => follow(next),
  })

  function follow(next: PlayRequest) {
    requests.set(key, next)
    started.current = false
    setRequest(next)
    refresh()
  }

  /** Follows a request made elsewhere ("Andere Wahl", a picked version) like one of Abspielen. */
  function track(options: RequestOptions) {
    follow({ at: Date.now(), waitingSince: Date.now(), options, profileName: profiles.find((p) => p.id === options.qualityProfileId)?.name, added: request?.added })
  }

  const cancel = useMutation({
    mutationFn: () => cancelPlayRequest(kind, status?.queueIds ?? [], request?.added),
    onSuccess: () => {
      requests.delete(key)
      setRequest(undefined)
      refresh()
    },
  })

  const me = useQuery({ queryKey: ['me'], queryFn: () => getMe(session), staleTime: 5 * 60_000 })
  const refreshJellyfin = useMutation({ mutationFn: () => refreshLibrary(session) })

  function refresh() {
    refreshStatus(kind, id)
    void queryClient.invalidateQueries({ queryKey: ['arr-episode', id] })
  }

  const current = profiles.find((p) => p.id === (request?.options.qualityProfileId ?? status?.profileId))
  const lower = current && lowerProfile(profiles, current)
  const problem = !!status && (PROBLEMS.has(status.phase) || !!failures.data?.count)
  // Without a press here the box only shows what is going on (a request from elsewhere, a problem).
  const showBox = !!request || (!item && !!status && status.phase !== 'none' && (status.active || problem))
  const box =
    status &&
    playBox({
      kind,
      phase: status.phase,
      onDemand: status.onDemand ?? !(request?.options.download ?? settings.download),
      profileName: request?.profileName ?? current?.name,
      label: status.label,
      detail: status.detail,
      progress: status.progress,
      reason: status.reason,
      failedAttempts: failures.data?.count,
      lastFailure: failures.data?.last,
      requested: !!request,
      lowerProfileName: lower?.name,
      fileAddedAt: status.fileAddedAt,
      waitingSince: request?.waitingSince,
      inJellyfin: !!request && !!item,
      canRefreshJellyfin: me.data ? !!me.data.Policy?.IsAdministrator : undefined,
      now,
    })

  /** Runs the box's action; "pickVersion" and "otherVersion" are the page's (release list). */
  function act(action: BoxAction) {
    if (action === 'lowerQuality' && lower) play.mutate({ qualityProfileId: lower.id })
    if (action === 'download') play.mutate({ ...request?.options, download: true })
    if (action === 'refreshJellyfin') refreshJellyfin.mutate()
    if (action === 'wait' && request) {
      const next = { ...request, waitingSince: Date.now() }
      requests.set(key, next)
      setRequest(next)
    }
  }

  return {
    /** The profile and delivery a press on Abspielen uses, for the line under the button. */
    planned: planned && { profileId: planned.id, profileName: planned.name, download: settings.download },
    askFirst: settings.askFirst,
    ready: options.isSuccess,
    play,
    track,
    cancel,
    request,
    status,
    box: showBox ? box : undefined,
    act,
    refreshingJellyfin: refreshJellyfin.isPending,
    /** The Jellyfin item once it is there. */
    itemId: item,
  }
}

const episodeIdOf = (request?: PlayRequest) => (request?.added && 'episodeId' in request.added ? request.added.episodeId : undefined)

/** Radarr status of the film, or Sonarr status of the one episode. */
function useTargetStatus(target: PlayTarget, configured: boolean, fast: boolean): ArrStatus | undefined {
  const film = useArrStatus(target.kind, target.id, configured && target.kind === 'radarr', fast)
  const activity = useArrActivity('sonarr', configured && target.kind === 'sonarr', fast)
  const episode = useQuery({
    queryKey: ['arr-episode', target.id, target.kind === 'sonarr' ? `${target.season}:${target.episode}` : ''],
    queryFn: () => (target.kind === 'sonarr' ? getEpisodeEntry(target.id, target.season, target.episode) : null),
    enabled: configured && target.kind === 'sonarr',
    refetchInterval: fast ? 2_000 : 30_000,
  })
  if (target.kind === 'radarr') return film
  if (episode.data === undefined || !activity.data) return undefined
  if (episode.data === null || !episode.data.episode) return { phase: 'none', label: t('Noch nicht in Sonarr'), active: false }
  return episodeStatus(episode.data.series, episode.data.episode, activity.data, episode.data.fileAddedAt)
}

/** The Jellyfin id of the film or episode once Jellyfin has it. */
function useJellyfinItem(target: PlayTarget, fast: boolean) {
  const session = useSession()
  const match = useLibraryMatch(target.kind, target.id, target.title, fast)
  const episode = useQuery({
    queryKey: ['jellyfin-episode', match?.Id, target.kind === 'sonarr' ? `${target.season}:${target.episode}` : ''],
    queryFn: async () =>
      target.kind === 'sonarr' ? ((await getSeriesEpisode(session, match!.Id, target.season, target.episode)) ?? null) : null,
    enabled: target.kind === 'sonarr' && !!match,
    refetchInterval: (query) => (query.state.data ? false : fast ? 2_000 : 15_000),
  })
  return target.kind === 'radarr' ? match?.Id : (episode.data?.Id ?? undefined)
}

export type PlayFlow = ReturnType<typeof usePlayFlow>
