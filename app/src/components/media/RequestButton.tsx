import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Cloud, Download, ListFilter, Play, SlidersHorizontal } from 'lucide-react-native'
import { useState, type ReactNode } from 'react'
import { View } from 'react-native'
import { toast } from 'sonner-native'
import { track } from '@shared/analytics'
import {
  ARR_LABEL,
  getRequestOptions,
  getSonarrEpisodes,
  grabRelease,
  requestArr,
  requestSeason,
  requestSeries,
  type ArrKind,
  type ArrRelease,
  type RequestOptions,
  type SeriesScope,
} from '@shared/arr'
import { useArrStatus, useRefreshArrStatus } from '@shared/hooks/useArrStatus'
import { useReleaseSearch } from '@shared/hooks/useReleaseSearch'
import { SCOPE_OPTIONS, useSeriesRequest } from '@shared/hooks/useSeriesRequest'
import { getSettings, updateSettings } from '@shared/userSettings'
import { CheckList, OptionList } from '@/components/media/OptionList'
import { ReleaseList } from '@/components/media/ReleaseList'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Text } from '@/components/ui/text'
import { haptic } from '@/lib/haptics'
import { t } from '@shared/i18n'

/** On Demand streams the title when it is played; Download sets the "download" tag, so it gets loaded. */
function DeliveryChoice({ download, onChange }: { download: boolean; onChange: (download: boolean) => void }) {
  return (
    <View className="gap-1">
      <Text className="px-1 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">{t('Bereitstellung')}</Text>
      <View className="flex-row gap-2">
        <Button variant={download ? 'secondary' : 'default'} size="lg" icon={Cloud} className="flex-1" onPress={() => onChange(false)}>
          On Demand
        </Button>
        <Button variant={download ? 'default' : 'secondary'} size="lg" icon={Download} className="flex-1" onPress={() => onChange(true)}>
          Download
        </Button>
      </View>
    </View>
  )
}

const formatSpace = (bytes?: number) => (bytes ? t`${(bytes / 1024 ** 4).toFixed(1)} TB frei` : undefined)

type Props = {
  kind: ArrKind
  /** TMDB id (Radarr) or TVDB id (Sonarr). */
  id: string
  title: string
  /** Guess until Radarr/Sonarr answered, e.g. from the search results. */
  inArr?: boolean
  /** Request only this season of a series. */
  season?: number
  /** Request only this episode of a series, e.g. a better version of one that is there. */
  episode?: { season: number; number: number }
  /** Own trigger instead of the button, e.g. a season card. */
  trigger?: (open: () => void) => ReactNode
  /**
   * "Andere Wahl" of Abspielen: starts from the defaults it would use, the quality list stays closed until opened,
   * and the result is handed to the play flow, which follows it and starts the player.
   */
  play?: { profileId?: number; download: boolean; onRequested: (options: RequestOptions) => void }
  /** Opened from outside (the status box): open state and whether it starts in the release list. */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  startPicking?: boolean
}

// Google Play build: no release list (indexers, seeders), Radarr/Sonarr pick the release themselves.
const releasePicking = process.env.EXPO_PUBLIC_STORE !== 'play'

/**
 * Request a title, or switch the quality profile when it is already in Radarr/Sonarr (nothing found, or a
 * downloaded title that should be replaced in another quality). With a season only that season is requested.
 * Instead of letting Radarr/Sonarr pick, "Version wählen" lists every release found (interactive search).
 */
export function RequestButton({ kind, id, title, inArr, season, episode, trigger, play, ...control }: Props) {
  const label = ARR_LABEL[kind]
  const queryClient = useQueryClient()
  const refreshStatus = useRefreshArrStatus()
  const status = useArrStatus(kind, id)
  const change = status ? status.phase !== 'none' : !!inArr
  // A whole series can be requested in parts: some seasons or single episodes.
  const series = kind === 'sonarr' && season === undefined && !episode
  const [openState, setOpenState] = useState(false)
  const open = control.open ?? openState
  const setOpen = (next: boolean) => {
    setOpenState(next)
    control.onOpenChange?.(next)
  }
  const [profile, setProfile] = useState<string>()
  const [folder, setFolder] = useState<string>()
  const [download, setDownload] = useState<boolean>()
  const [picking, setPicking] = useState(false)
  // Opened from the status box: start in the release list (state adjusted during render, not in an effect).
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open && control.startPicking && releasePicking) setPicking(true)
  }

  const options = useQuery({ queryKey: ['arr-options', kind], queryFn: () => getRequestOptions(kind), enabled: open })
  const profiles = options.data?.profiles ?? []
  const folders = options.data?.folders ?? []

  // Preselect what was used last time, otherwise the first entry.
  const last: Partial<RequestOptions> = getSettings().lastRequest?.[kind] ?? {}
  const preferred = play?.profileId ?? (change ? status?.profileId : last.qualityProfileId)
  const profileId = profile ?? String((profiles.find((p) => p.id === preferred) ?? profiles[0])?.id ?? '')
  const profileName = profiles.find((p) => String(p.id) === profileId)?.name
  const folderPath = folder ?? (folders.find((f) => f.path === last.rootFolderPath) ?? folders[0])?.path ?? ''
  const chosen = {
    qualityProfileId: Number(profileId),
    rootFolderPath: folderPath,
    download: download ?? play?.download ?? !!last.download,
  }
  const parts = useSeriesRequest(id, title, open && series, profileId && folderPath ? chosen : undefined)
  // A single episode needs its Sonarr id, from the episodes of the series.
  const episodes = useQuery({
    queryKey: ['sonarr-episodes', id],
    queryFn: () => getSonarrEpisodes(id, chosen),
    enabled: open && !!episode && !!profileId,
    staleTime: 60_000,
  })
  const episodeId = episodes.data?.find((e) => e.seasonNumber === episode?.season && e.episodeNumber === episode.number)?.id
  const ready = !!profileId && (change || !!folderPath) && (!series || parts.ready) && (!episode || !!episodeId)
  const episodeName = episode && t`Folge ${episode.number} von Staffel ${episode.season}`
  const what = series
    ? parts.what
    : episodeName
      ? t`${episodeName} von ${title}`
      : season === undefined
        ? title
        : t`Staffel ${season} von ${title}`
  const scope: SeriesScope | undefined = series
    ? parts.scope
    : episodeId
      ? { kind: 'episodes', episodeIds: [episodeId] }
      : season === undefined
        ? undefined
        : { kind: 'seasons', seasons: [season] }
  const releases = useReleaseSearch(kind, id, scope, ready ? chosen : undefined, open && picking)

  const close = () => {
    setOpen(false)
    setPicking(false)
    releases.select(undefined)
    parts.reset()
  }

  const request = useMutation({
    mutationFn: (release?: ArrRelease) => {
      updateSettings({ lastRequest: { ...getSettings().lastRequest, [kind]: chosen } }).catch(() => undefined)
      if (release) return grabRelease(kind, id, release, chosen)
      if (series || episode) return requestSeries(id, scope!, chosen)
      return season === undefined ? requestArr(kind, id, chosen) : requestSeason(id, season, chosen)
    },
    onSuccess: (_, release) => {
      haptic.success()
      // What kind of request, never the title.
      if (release) track('download_started', { service: kind })
      else
        track('request_made', {
          service: kind,
          scope: series ? 'series' : episode ? 'episode' : season !== undefined ? 'season' : 'movie',
          download: !!chosen.download,
          change,
          from_player: !!play,
        })
      if (play) {
        close()
        play.onRequested(chosen)
        return
      }
      const reprofiled = change && (!series || parts.kind === 'all')
      toast.success(
        release
          ? t`${label} lädt die gewählte Version von ${title}`
          : reprofiled
            ? t`${label} sucht ${what} jetzt mit ${profileName}`
            : t`${what} wurde in ${label} angefragt`,
      )
      close()
      queryClient.invalidateQueries({ queryKey: ['arr-item', kind, id] })
      queryClient.invalidateQueries({ queryKey: ['sonarr-seasons', id] })
      queryClient.invalidateQueries({ queryKey: ['arr-search', kind] })
      refreshStatus(kind, id)
    },
    onError: (err) => {
      haptic.error()
      toast.error(`${label}: ${err.message}`)
    },
  })

  const sheetTitle = picking
    ? t('Version wählen')
    : play
      ? t('Andere Wahl')
      : episode
        ? t('Folge anfragen')
        : season !== undefined
          ? t`Staffel ${season} anfragen`
          : series
            ? t('Serie anfragen')
            : change
              ? t('Qualitätsprofil ändern')
              : t`${kind === 'radarr' ? t('Film') : t('Serie')} anfragen`
  const description = picking
    ? t`${what} mit ${profileName}, ${chosen.download ? 'Download' : 'On Demand'}. Gelb markierte Versionen würde ${label} selbst nicht nehmen, laden kannst du sie trotzdem.`
    : play
      ? t`Gilt nur für ${what}. Die Standards änderst du in den Einstellungen unter Abspielen.`
      : episode
        ? t`${label} sucht ${what} neu, oder du wählst unten eine Version selbst. Das Profil gilt für die ganze Serie.`
        : season !== undefined
          ? t`${label} lädt Staffel ${season} von ${title}. Das Profil gilt für die ganze Serie.`
          : series
            ? t`Wähle, was von ${title} geladen werden soll. ${label} sucht sofort, das Profil gilt für die ganze Serie.`
            : change
              ? t`${title} bekommt das gewählte Profil und ${label} sucht sofort erneut. Eine vorhandene Datei ersetzt ${label}, wenn das neue Profil sie als Verbesserung sieht.`
              : t`${title} wird in ${label} hinzugefügt und sofort gesucht.`

  return (
    <>
      {trigger ? (
        trigger(() => setOpen(true))
      ) : play ? (
        <Button size="lg" variant="secondary" icon={SlidersHorizontal} onPress={() => setOpen(true)}>
          {t('Andere Wahl')}
        </Button>
      ) : episode ? (
        <Button size="lg" variant="secondary" icon={releasePicking ? ListFilter : Download} onPress={() => setOpen(true)}>
          {releasePicking ? t('Version wählen') : t('Folge neu suchen')}
        </Button>
      ) : change && !series ? (
        <Button size="lg" variant="secondary" icon={SlidersHorizontal} onPress={() => setOpen(true)}>
          {t('Profil ändern')}
        </Button>
      ) : (
        <Button size="lg" variant={change ? 'secondary' : 'default'} icon={Download} onPress={() => setOpen(true)}>
          {t('Anfragen')}
        </Button>
      )}
      <Sheet
        open={open}
        // Back from the release list returns to the options instead of closing.
        onOpenChange={(next) => (next ? setOpen(true) : picking ? setPicking(false) : close())}
        title={sheetTitle}
        description={description}
        footer={
          picking ? (
            <View className="gap-2">
              <Button
                size="lg"
                icon={Download}
                haptics={false}
                loading={request.isPending}
                disabled={!releases.release}
                onPress={() => request.mutate(releases.release)}
              >
                {t('Diese Version laden')}
              </Button>
              <Button size="lg" variant="secondary" icon={ArrowLeft} onPress={() => setPicking(false)}>
                {t('Zurück')}
              </Button>
            </View>
          ) : (
            <View className="gap-2">
              <Button
                size="lg"
                icon={play ? (chosen.download ? Download : Play) : change && season === undefined && !series ? SlidersHorizontal : Download}
                haptics={false}
                loading={request.isPending}
                disabled={!ready}
                onPress={() => request.mutate(undefined)}
              >
                {play
                  ? chosen.download
                    ? t('Herunterladen')
                    : t('Abspielen')
                  : episode
                    ? t('Folge neu suchen')
                    : season !== undefined
                      ? t('Staffel anfragen')
                      : change && !series
                        ? t('Profil ändern und suchen')
                        : t('Jetzt anfragen')}
              </Button>
              {releasePicking && (
                <Button size="lg" variant="secondary" icon={ListFilter} disabled={!ready} onPress={() => setPicking(true)}>
                  {t('Version wählen')}
                </Button>
              )}
            </View>
          )
        }
      >
        {picking ? (
          <ReleaseList search={releases} service={label} />
        ) : episodes.isError ? (
          <Text className="text-sm text-destructive">{episodes.error.message}</Text>
        ) : (
          <View className="gap-5">
            {series && <SeriesParts parts={parts} />}
            {options.isLoading && <Skeleton className="h-40 rounded-lg" />}
            {options.isError && <Text className="text-sm text-destructive">{options.error.message}</Text>}
            {profiles.length > 0 && (
              <OptionList
                title={t('Qualitätsprofil')}
                value={profileId}
                onChange={setProfile}
                collapsed={!!play}
                options={profiles.map((p) => ({ value: String(p.id), label: p.name }))}
              />
            )}
            {profiles.length > 0 && <DeliveryChoice download={chosen.download} onChange={setDownload} />}
            {!change && folders.length > 1 && (
              <OptionList
                title={t('Speicherort')}
                value={folderPath}
                onChange={setFolder}
                options={folders.map((f) => ({ value: f.path, label: f.path, hint: formatSpace(f.freeSpace) }))}
              />
            )}
          </View>
        )}
      </Sheet>
    </>
  )
}

/** What of the series: all, a choice of seasons, or single episodes of one season. */
function SeriesParts({ parts }: { parts: ReturnType<typeof useSeriesRequest> }) {
  return (
    <>
      <OptionList title={t('Was anfragen')} options={SCOPE_OPTIONS} value={parts.kind} onChange={parts.setKind} />
      {parts.kind === 'seasons' &&
        (parts.seasonsLoading ? (
          <Skeleton className="h-32 rounded-lg" />
        ) : (
          <CheckList title={t('Staffeln')} options={parts.seasons} values={parts.chosenSeasons} onToggle={parts.toggleSeason} />
        ))}
      {parts.kind === 'episodes' && (
        <>
          {parts.addsForEpisodes && (
            <Text className="px-1 text-xs text-muted-foreground">
              {t('Damit Sonarr die Folgen kennt, wird die Serie dafür ohne Download hinzugefügt.')}
            </Text>
          )}
          <OptionList title={t('Staffel')} options={parts.seasons} value={parts.shownSeason} onChange={parts.showSeason} />
          {parts.episodesLoading && <Skeleton className="h-32 rounded-lg" />}
          {parts.episodesError && <Text className="text-sm text-destructive">{parts.episodesError}</Text>}
          {parts.episodes.length > 0 && (
            <CheckList title={t('Folgen')} options={parts.episodes} values={parts.chosenEpisodes} onToggle={parts.toggleEpisode} />
          )}
        </>
      )}
    </>
  )
}
