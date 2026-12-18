import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Check, ChevronDown, Cloud, Download, ListFilter, Loader2, Play, SlidersHorizontal, TriangleAlert } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle, DrawerTrigger } from '@/components/ui/drawer'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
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
import { RELEASE_SORTS, useReleaseSearch } from '@shared/hooks/useReleaseSearch'
import { SCOPE_OPTIONS, useSeriesRequest } from '@shared/hooks/useSeriesRequest'
import { getSettings, updateSettings } from '@shared/userSettings'
import { cn } from '@/lib/utils'

type Option<T extends string | number> = { value: T; label: string; hint?: string }

function OptionRow({
  option,
  active,
  multiple,
  onClick,
}: {
  option: Option<string | number>
  active: boolean
  multiple?: boolean
  onClick: () => void
}) {
  return (
    <button onClick={onClick} className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-accent">
      <span
        className={cn(
          'grid size-5 place-items-center border transition-colors',
          multiple ? 'rounded-md' : 'rounded-full',
          active && 'border-primary bg-primary text-primary-foreground',
        )}
      >
        {active && <Check className="size-3.5" />}
      </span>
      <span className="flex-1 truncate font-medium">{option.label}</span>
      {option.hint && <span className="text-xs text-muted-foreground">{option.hint}</span>}
    </button>
  )
}

/** Radio list; collapsed it shows only the chosen option until "Ändern". */
function OptionList<T extends string | number>({
  title,
  options,
  value,
  onChange,
  collapsed = false,
}: {
  title: string
  options: Option<T>[]
  value: T | undefined
  onChange: (v: T) => void
  collapsed?: boolean
}) {
  const [open, setOpen] = useState(!collapsed)
  const chosen = options.find((option) => option.value === value)
  if (!open && chosen) {
    return (
      <div className="space-y-1">
        <p className="px-1 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</p>
        <button
          onClick={() => setOpen(true)}
          className="flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors hover:bg-accent"
        >
          <span className="flex-1 truncate font-medium">{chosen.label}</span>
          <span className="text-xs text-muted-foreground">Ändern</span>
          <ChevronDown className="size-4 text-muted-foreground" />
        </button>
      </div>
    )
  }
  return (
    <div className="space-y-1">
      <p className="px-1 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</p>
      {options.map((option) => (
        <OptionRow
          key={option.value}
          option={option}
          active={value === option.value}
          onClick={() => {
            onChange(option.value)
            if (collapsed) setOpen(false)
          }}
        />
      ))}
    </div>
  )
}

/** The same list with check boxes, several can be chosen. */
function CheckList<T extends string | number>({
  title,
  options,
  values,
  onToggle,
}: {
  title: string
  options: Option<T>[]
  values: T[]
  onToggle: (v: T) => void
}) {
  return (
    <div className="space-y-1">
      <p className="px-1 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</p>
      {options.map((option) => (
        <OptionRow
          key={option.value}
          option={option}
          multiple
          active={values.includes(option.value)}
          onClick={() => onToggle(option.value)}
        />
      ))}
    </div>
  )
}

/** What of the series: all, a choice of seasons, or single episodes of one season. */
function SeriesParts({ parts }: { parts: ReturnType<typeof useSeriesRequest> }) {
  return (
    <>
      <OptionList title="Was anfragen" options={SCOPE_OPTIONS} value={parts.kind} onChange={parts.setKind} />
      {parts.kind === 'seasons' &&
        (parts.seasonsLoading ? (
          <Skeleton className="h-32 rounded-lg" />
        ) : (
          <CheckList title="Staffeln" options={parts.seasons} values={parts.chosenSeasons} onToggle={parts.toggleSeason} />
        ))}
      {parts.kind === 'episodes' && (
        <>
          {parts.addsForEpisodes && (
            <p className="px-1 text-xs text-muted-foreground">
              Damit Sonarr die Folgen kennt, wird die Serie dafür ohne Download hinzugefügt.
            </p>
          )}
          <OptionList title="Staffel" options={parts.seasons} value={parts.shownSeason} onChange={parts.showSeason} />
          {parts.episodesLoading && <Skeleton className="h-32 rounded-lg" />}
          {parts.episodesError && <p className="text-sm text-destructive">{parts.episodesError}</p>}
          {parts.episodes.length > 0 && (
            <CheckList title="Folgen" options={parts.episodes} values={parts.chosenEpisodes} onToggle={parts.toggleEpisode} />
          )}
        </>
      )}
    </>
  )
}

/** On Demand streams the title when it is played; Download sets the "download" tag, so it gets loaded. */
function DeliveryChoice({ download, onChange }: { download: boolean; onChange: (download: boolean) => void }) {
  return (
    <div className="space-y-1">
      <p className="px-1 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">Bereitstellung</p>
      <div className="grid grid-cols-2 gap-2">
        <Button variant={download ? 'secondary' : 'default'} onClick={() => onChange(false)}>
          <Cloud /> On Demand
        </Button>
        <Button variant={download ? 'default' : 'secondary'} onClick={() => onChange(true)}>
          <Download /> Download
        </Button>
      </div>
    </div>
  )
}

/** A row of small toggle buttons. */
function Chips<T extends string | undefined>({
  title,
  options,
  value,
  onChange,
}: {
  title: string
  options: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div className="space-y-1.5">
      <p className="px-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</p>
      <div className="flex flex-wrap gap-2 px-1">
        {options.map((option) => (
          <Button
            key={option.label}
            size="sm"
            variant={option.value === value ? 'default' : 'secondary'}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </Button>
        ))}
      </div>
    </div>
  )
}

/** The releases of the interactive search, best first as Radarr/Sonarr rank them, or sorted and filtered; one can be picked. */
function ReleaseList({ search, service }: { search: ReturnType<typeof useReleaseSearch>; service: string }) {
  if (search.loading) {
    return (
      <div className="space-y-2">
        <p className="px-1 text-sm text-muted-foreground">{service} durchsucht die Indexer, das dauert einen Moment …</p>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
    )
  }
  if (search.error) return <p className="text-sm text-destructive">{search.error}</p>
  if (!search.releases.length) return <p className="px-1 text-sm text-muted-foreground">Keine Versionen gefunden.</p>
  return (
    <div className="space-y-2">
      <Chips title="Sortieren" options={RELEASE_SORTS} value={search.sort} onChange={search.setSort} />
      {search.languages.length > 1 && (
        <Chips
          title="Sprache"
          options={[{ value: undefined, label: 'Alle' }, ...search.languages.map((l) => ({ value: l, label: l }))]}
          value={search.language}
          onChange={search.setLanguage}
        />
      )}
      <p className="px-1 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
        {search.total === 1
          ? '1 Version'
          : search.total > search.releases.length
            ? `Die ersten ${search.releases.length} von ${search.total} Versionen`
            : `${search.total} Versionen`}
      </p>
      {search.releases.map((release) => {
        const active = search.selected === release.key
        const badges = [release.quality, release.size, release.languages].filter(Boolean)
        return (
          <button
            key={release.key}
            onClick={() => search.select(release.key)}
            className={cn(
              'flex w-full gap-3 rounded-xl border p-3 text-left transition-colors hover:bg-accent',
              active ? 'border-primary bg-primary/10' : 'border-border',
            )}
          >
            <span
              className={cn(
                'mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border',
                active && 'border-primary bg-primary text-primary-foreground',
              )}
            >
              {active && <Check className="size-3.5" />}
            </span>
            <span className="min-w-0 flex-1 space-y-1.5">
              <span className="line-clamp-2 text-sm font-medium break-all">{release.title}</span>
              <span className="flex flex-wrap gap-1.5">
                {badges.map((badge, i) => (
                  <Badge key={badge} variant={i === 0 ? 'default' : 'secondary'}>
                    {badge}
                  </Badge>
                ))}
              </span>
              {release.source && <span className="block text-xs text-muted-foreground">{release.source}</span>}
              {release.problem && (
                <span className="flex gap-1.5 text-xs text-amber-500">
                  <TriangleAlert className="mt-0.5 size-3.5 shrink-0" /> {release.problem}
                </span>
              )}
            </span>
          </button>
        )
      })}
    </div>
  )
}

const formatSpace = (bytes?: number) => (bytes ? `${(bytes / 1024 ** 4).toFixed(1)} TB frei` : undefined)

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
  trigger?: ReactNode
  /**
   * "Andere Wahl" of Abspielen: starts from the defaults it would use, the quality list stays closed until opened,
   * and the result is handed to the play flow, which follows it.
   */
  play?: { profileId?: number; download: boolean; onRequested: (options: RequestOptions) => void }
  /** Opened from outside (the status box): open state and whether it starts in the release list. */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  startPicking?: boolean
}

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
    if (open && control.startPicking) setPicking(true)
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
  const episodeName = episode && `Folge ${episode.number} von Staffel ${episode.season}`
  const what = series
    ? parts.what
    : episodeName
      ? `${episodeName} von ${title}`
      : season === undefined
        ? title
        : `Staffel ${season} von ${title}`
  const scope: SeriesScope | undefined = series
    ? parts.scope
    : episodeId
      ? { kind: 'episodes', episodeIds: [episodeId] }
      : season === undefined
        ? undefined
        : { kind: 'seasons', seasons: [season] }
  const releases = useReleaseSearch(kind, id, scope, ready ? chosen : undefined, open && picking)

  const openChange = (next: boolean) => {
    setOpen(next)
    if (next) return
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
      if (play) {
        openChange(false)
        play.onRequested(chosen)
        return
      }
      const reprofiled = change && (!series || parts.kind === 'all')
      toast.success(
        release
          ? `${label} lädt die gewählte Version von ${title}`
          : reprofiled
            ? `${label} sucht ${what} jetzt mit ${profileName}`
            : `${what} wurde in ${label} angefragt`,
      )
      openChange(false)
      queryClient.invalidateQueries({ queryKey: ['arr-item', kind, id] })
      queryClient.invalidateQueries({ queryKey: ['sonarr-seasons', id] })
      queryClient.invalidateQueries({ queryKey: ['arr-search', kind] })
      refreshStatus(kind, id)
    },
    onError: (err) => toast.error(`${label}: ${err.message}`),
  })

  const sheetTitle = picking
    ? 'Version wählen'
    : play
      ? 'Andere Wahl'
      : episode
        ? 'Folge anfragen'
        : season !== undefined
          ? `Staffel ${season} anfragen`
          : series
            ? 'Serie anfragen'
            : change
              ? 'Qualitätsprofil ändern'
              : `${kind === 'radarr' ? 'Film' : 'Serie'} anfragen`
  const description = picking
    ? `${what} mit ${profileName}, ${chosen.download ? 'Download' : 'On Demand'}. Gelb markierte Versionen würde ${label} selbst nicht nehmen, laden kannst du sie trotzdem.`
    : play
      ? `Gilt nur für ${what}. Die Standards änderst du in den Einstellungen unter Abspielen.`
      : episode
        ? `${label} sucht ${what} neu, oder du wählst unten eine Version selbst. Das Profil gilt für die ganze Serie.`
        : season !== undefined
          ? `${label} lädt Staffel ${season} von ${title}. Das Profil gilt für die ganze Serie.`
          : series
            ? `Wähle, was von ${title} geladen werden soll. ${label} sucht sofort, das Profil gilt für die ganze Serie.`
            : change
              ? `${title} bekommt das gewählte Profil und ${label} sucht sofort erneut. Eine vorhandene Datei ersetzt ${label}, wenn das neue Profil sie als Verbesserung sieht.`
              : `${title} wird in ${label} hinzugefügt und sofort gesucht.`

  return (
    <Drawer open={open} onOpenChange={openChange}>
      <DrawerTrigger asChild>
        {trigger ??
          (play ? (
            <Button size="lg" variant="secondary">
              <SlidersHorizontal /> Andere Wahl
            </Button>
          ) : episode ? (
            <Button size="lg" variant="secondary">
              <ListFilter /> Version wählen
            </Button>
          ) : change && !series ? (
            <Button size="lg" variant="secondary">
              <SlidersHorizontal /> Profil ändern
            </Button>
          ) : (
            <Button size="lg" variant={change ? 'secondary' : 'default'}>
              <Download /> Anfragen
            </Button>
          ))}
      </DrawerTrigger>
      <DrawerContent>
        <div className="mx-auto w-full max-w-md pb-[env(safe-area-inset-bottom)]">
          <DrawerHeader>
            <DrawerTitle>{sheetTitle}</DrawerTitle>
            <DrawerDescription>{description}</DrawerDescription>
          </DrawerHeader>

          <div className="max-h-[50vh] space-y-5 overflow-y-auto px-4">
            {picking && <ReleaseList search={releases} service={label} />}
            {episodes.isError && <p className="text-sm text-destructive">{episodes.error.message}</p>}
            {!picking && series && <SeriesParts parts={parts} />}
            {!picking && options.isLoading && <Skeleton className="h-40 rounded-lg" />}
            {!picking && options.isError && <p className="text-sm text-destructive">{options.error.message}</p>}
            {!picking && profiles.length > 0 && (
              <OptionList
                title="Qualitätsprofil"
                value={profileId}
                onChange={setProfile}
                collapsed={!!play}
                options={profiles.map((p) => ({ value: String(p.id), label: p.name }))}
              />
            )}
            {!picking && profiles.length > 0 && <DeliveryChoice download={chosen.download} onChange={setDownload} />}
            {!picking && !change && folders.length > 1 && (
              <OptionList
                title="Speicherort"
                value={folderPath}
                onChange={setFolder}
                options={folders.map((f) => ({ value: f.path, label: f.path, hint: formatSpace(f.freeSpace) }))}
              />
            )}
          </div>

          <div className="grid gap-2 p-4">
            {picking ? (
              <>
                <Button size="lg" disabled={!releases.release || request.isPending} onClick={() => request.mutate(releases.release)}>
                  {request.isPending ? <Loader2 className="animate-spin" /> : <Download />} Diese Version laden
                </Button>
                <Button size="lg" variant="secondary" onClick={() => setPicking(false)}>
                  <ArrowLeft /> Zurück
                </Button>
              </>
            ) : (
              <>
                <Button size="lg" disabled={!ready || request.isPending} onClick={() => request.mutate(undefined)}>
                  {request.isPending ? (
                    <Loader2 className="animate-spin" />
                  ) : play && !chosen.download ? (
                    <Play />
                  ) : change && season === undefined && !series && !play ? (
                    <SlidersHorizontal />
                  ) : (
                    <Download />
                  )}
                  {play
                    ? chosen.download
                      ? 'Herunterladen'
                      : 'Abspielen'
                    : episode
                      ? 'Folge neu suchen'
                      : season !== undefined
                        ? 'Staffel anfragen'
                        : change && !series
                          ? 'Profil ändern und suchen'
                          : 'Jetzt anfragen'}
                </Button>
                <Button size="lg" variant="secondary" disabled={!ready} onClick={() => setPicking(true)}>
                  <ListFilter /> Version wählen
                </Button>
              </>
            )}
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
