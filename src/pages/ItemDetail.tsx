import { useQuery } from '@tanstack/react-query'
import { ExternalLink } from 'lucide-react'
import { useParams } from 'react-router'
import { AddToFolder } from '@/components/AddToFolder'
import { ArrStatusCard } from '@/components/ArrStatus'
import { BurrowMark } from '@/components/BurrowMark'
import { DetailLayout, DetailSkeleton, Row } from '@/components/DetailLayout'
import { EmptyState } from '@/components/EmptyState'
import { Poster } from '@/components/PosterCard'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { RatingCard, SeasonRating } from '@/components/Rating'
import { FilesButton } from '@/components/FilesButton'
import { RequestButton } from '@/components/RequestButton'
import { TrailerButton } from '@/components/TrailerButton'
import { getArrSettings, type ArrKind } from '@shared/arr'
import { useEpisodeRef } from '@shared/hooks/useEpisodeRef'
import { useSonarrSeasons } from '@shared/hooks/useArrStatus'
import { useSession } from '@shared/hooks/useAuth'
import { useFolders } from '@shared/hooks/useFolders'
import { useScores } from '@shared/hooks/useScores'
import { fromJellyfin } from '@shared/folders'
import { formatRating, formatScores, formatRuntime, plural, ticksToMinutes } from '@shared/format'
import { isDemo } from '@shared/demo'
import { getItem, getSeasons, imageUrl, personImageUrl, posterUrl, webUrl, type BaseItem } from '@shared/jellyfin'
import { shouldAskRating } from '@shared/ratings'

/** Radarr movie (TMDB id) or Sonarr series (TVDB id) behind a Jellyfin title, when that one is set up. */
function arrRef(item: BaseItem): { kind: ArrKind; id: string } | undefined {
  const kind: ArrKind | undefined = item.Type === 'Movie' ? 'radarr' : item.Type === 'Series' ? 'sonarr' : undefined
  const id = kind && item.ProviderIds?.[kind === 'radarr' ? 'Tmdb' : 'Tvdb']
  return kind && id && getArrSettings()[kind] ? { kind, id } : undefined
}

/** Seasons in Jellyfin, plus the ones Sonarr knows that are not downloaded yet, so they can be requested. */
function Seasons({ series }: { series: BaseItem }) {
  const session = useSession()
  const { data: seasons = [] } = useQuery({ queryKey: ['seasons', series.Id], queryFn: () => getSeasons(session, series.Id) })
  const tvdbId = arrRef(series)?.id
  const have = new Set(seasons.map((s) => s.IndexNumber))
  const missing = useSonarrSeasons(tvdbId).filter((s) => !have.has(s.seasonNumber))
  if (!seasons.length && !missing.length) return null

  return (
    <Row title={plural(seasons.length + missing.length, 'Staffel', 'Staffeln')}>
      {seasons.map((season) => (
        <div key={season.Id} className="w-28 shrink-0 snap-start sm:w-32">
          <div className="aspect-[2/3] overflow-hidden rounded-lg bg-muted ring-1 ring-white/5">
            <Poster src={posterUrl(session, season, 300) ?? posterUrl(session, series, 300)} title={season.Name} />
          </div>
          <p className="mt-1.5 truncate text-sm font-medium">{season.Name}</p>
          {season.ChildCount !== undefined && (
            <p className="text-xs text-muted-foreground">{plural(season.ChildCount, 'Folge', 'Folgen')}</p>
          )}
          <div className="mt-1">
            <SeasonRating season={season} />
          </div>
        </div>
      ))}
      {missing.map((season) => (
        <RequestButton
          key={`sonarr-${season.seasonNumber}`}
          kind="sonarr"
          id={tvdbId!}
          title={series.Name}
          season={season.seasonNumber}
          trigger={
            <button className="w-28 shrink-0 snap-start text-left sm:w-32" aria-label={`Staffel ${season.seasonNumber} anfragen`}>
              <div className="aspect-[2/3] overflow-hidden rounded-lg bg-muted opacity-50 ring-1 ring-white/5">
                <Poster src={posterUrl(session, series, 300)} title={`Staffel ${season.seasonNumber}`} />
              </div>
              <p className="mt-1.5 truncate text-sm font-medium">Staffel {season.seasonNumber}</p>
              <p className={season.status.active ? 'truncate text-xs text-primary' : 'truncate text-xs text-muted-foreground'}>
                {season.status.label}
              </p>
            </button>
          }
        />
      ))}
    </Row>
  )
}

function Cast({ item }: { item: BaseItem }) {
  const session = useSession()
  const actors = item.People?.filter((p) => p.Type === 'Actor').slice(0, 20) ?? []
  if (!actors.length) return null

  return (
    <Row title="Besetzung">
      {actors.map((person) => (
        <div key={person.Id + person.Role} className="w-20 shrink-0 snap-start text-center sm:w-24">
          <div className="mx-auto aspect-square overflow-hidden rounded-full bg-muted ring-1 ring-white/10">
            <Poster src={personImageUrl(session, person)} title={person.Name.split(' ').map((w) => w[0]).join('')} />
          </div>
          <p className="mt-1.5 line-clamp-2 text-xs font-medium">{person.Name}</p>
          {person.Role && <p className="line-clamp-1 text-[11px] text-muted-foreground">{person.Role}</p>}
        </div>
      ))}
    </Row>
  )
}

export default function ItemDetail() {
  const { id = '' } = useParams()
  const session = useSession()
  const { folders } = useFolders()
  const { data: item, isLoading, error } = useQuery({ queryKey: ['item', id], queryFn: () => getItem(session, id) })
  const episodeRef = useEpisodeRef(item)
  const scores = useScores(item?.Type === 'Movie' ? item.ProviderIds?.Tmdb : undefined, item?.CriticRating)

  if (isLoading) return <DetailSkeleton />
  if (!item) return <div className="p-4"><EmptyState icon={BurrowMark} title="Dieser Gang führt nirgendwohin" text={error?.message ?? "Titel nicht gefunden"} /></div>

  const folderItem = fromJellyfin(session, item)
  const inFolders = folders.filter((f) => f.items.some((i) => i.key === folderItem.key))
  const director = item.People?.find((p) => p.Type === 'Director')?.Name
  const isSeries = item.Type === 'Series'
  const arr = arrRef(item)

  return (
    <DetailLayout
      title={item.Name}
      backdrop={item.BackdropImageTags?.length ? imageUrl(session, item.Id, 'Backdrop', 1600) : undefined}
      poster={posterUrl(session, item, 500)}
      logo={item.ImageTags?.Logo ? imageUrl(session, item.Id, 'Logo', 600) : undefined}
      meta={[
        item.ProductionYear?.toString(),
        isSeries ? undefined : formatRuntime(ticksToMinutes(item.RunTimeTicks)),
        item.OfficialRating,
        formatRating(item.CommunityRating),
        ...formatScores(scores),
        director && `Regie: ${director}`,
      ]}
      genres={item.Genres}
      tagline={item.Taglines?.[0]}
      overview={item.Overview}
      badges={
        <>
          <Badge>{isSeries ? 'Serie' : 'Film'}</Badge>
          {inFolders.map((f) => (
            <Badge key={f.id} variant="secondary">{f.name}</Badge>
          ))}
        </>
      }
      status={
        <>
          {arr && <ArrStatusCard kind={arr.kind} id={arr.id} inLibrary />}
          {item.Type === 'Movie' && shouldAskRating(item) && <RatingCard item={item} />}
        </>
      }
      actions={
        <>
          <AddToFolder item={folderItem} />
          {item.Type !== 'Episode' && (
            <TrailerButton kind={isSeries ? 'tv' : 'movie'} tmdbId={item.ProviderIds?.Tmdb} url={item.RemoteTrailers?.[0]?.Url} />
          )}
          {arr && <RequestButton kind={arr.kind} id={arr.id} title={item.Name} />}
          {episodeRef && <RequestButton kind="sonarr" id={episodeRef.tvdbId} title={episodeRef.title} episode={episodeRef.episode} />}
          {arr && <FilesButton kind={arr.kind} id={arr.id} title={item.Name} />}
          {episodeRef && <FilesButton kind="sonarr" id={episodeRef.tvdbId} title={item.Name} episode={episodeRef.episode} />}
          {!isDemo(session) && (
            <Button asChild size="lg" variant="secondary">
              <a href={webUrl(session, item.Id)} target="_blank" rel="noreferrer">
                <ExternalLink /> In Jellyfin öffnen
              </a>
            </Button>
          )}
        </>
      }
    >
      {isSeries && <Seasons series={item} />}
      {item.Type === 'Movie' && !shouldAskRating(item) && (
        <div className="mt-8 max-w-md">
          <RatingCard item={item} />
        </div>
      )}
      <Cast item={item} />
    </DetailLayout>
  )
}
