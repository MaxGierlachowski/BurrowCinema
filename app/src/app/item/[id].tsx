import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { ChevronLeft, ChevronRight, ExternalLink, Film, ListVideo, Play } from 'lucide-react-native'
import { useState } from 'react'
import { Linking, View } from 'react-native'
import { getArrSettings, type ArrKind } from '@shared/arr'
import { isDemo } from '@shared/demo'
import { fromJellyfin } from '@shared/folders'
import { formatRating, formatRuntime, plural, streamSummary, ticksToMinutes } from '@shared/format'
import { useSession } from '@shared/hooks/useAuth'
import { useSonarrSeasons } from '@shared/hooks/useArrStatus'
import { useEpisodeRef } from '@shared/hooks/useEpisodeRef'
import { useFolders } from '@shared/hooks/useFolders'
import {
  backdropUrl,
  getAdjacentEpisodes,
  getEpisodes,
  getItem,
  getNextUp,
  getSeasons,
  getSimilar,
  imageUrl,
  personImageUrl,
  posterUrl,
  seriesPosterUrl,
  webUrl,
  type BaseItem,
} from '@shared/jellyfin'
import { shouldOfferResume } from '@shared/playback'
import { shouldAskRating } from '@shared/ratings'
import { BurrowMark } from '@/components/BurrowMark'
import { EmptyState } from '@/components/EmptyState'
import { AddToFolder } from '@/components/media/AddToFolder'
import { ArrStatusCard } from '@/components/media/ArrStatus'
import { BACKDROP, DetailLayout, DetailMessage, DetailSkeleton, Row } from '@/components/media/DetailLayout'
import { nextEpisodeOf } from '@/components/media/EpisodeList'
import { FavoriteButton } from '@/components/media/FavoriteButton'
import { MoreActions } from '@/components/media/MoreActions'
import { episodeCode, PersonCard, Thumb } from '@/components/media/MediaCard'
import { PlayActions } from '@/components/media/PlayActions'
import { RatingCard, StarsBadge } from '@/components/media/Rating'
import { FilesButton } from '@/components/media/FilesButton'
import { RequestButton } from '@/components/media/RequestButton'
import { VersionPicker } from '@/components/media/VersionPicker'
import { WatchedButton } from '@/components/media/WatchedButton'
import { Poster, PosterCard } from '@/components/PosterCard'
import { TitleScores } from '@/components/Scores'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Text } from '@/components/ui/text'
import { features } from '@/lib/features'
import { qk } from '@/lib/queryKeys'
import { itemHref, playHref, seasonHref } from '@/lib/routes'
import { Focusable, FocusFrame, isTV, TV } from '@/lib/tv'
import { t } from '@shared/i18n'

/** Gap between a card's artwork and its text; on TV it leaves room for the focus ring. */
const CARD_TEXT = isTV ? TV.focusRoom - 4 : 6

/** Radarr movie (TMDB id) or Sonarr series (TVDB id) behind a Jellyfin title, when that one is set up. */
function arrRef(item: BaseItem): { kind: ArrKind; id: string } | undefined {
  const kind: ArrKind | undefined = item.Type === 'Movie' ? 'radarr' : item.Type === 'Series' ? 'sonarr' : undefined
  const id = kind && item.ProviderIds?.[kind === 'radarr' ? 'Tmdb' : 'Tvdb']
  return kind && id && getArrSettings()[kind] ? { kind, id } : undefined
}

/** A Sonarr season that is not in Jellyfin yet: shows its state and requests it on press. */
function MissingSeason({
  series,
  tvdbId,
  season,
}: {
  series: BaseItem
  tvdbId: string
  season: ReturnType<typeof useSonarrSeasons>[number]
}) {
  const session = useSession()
  const name = t`Staffel ${season.seasonNumber}`
  return (
    <RequestButton
      kind="sonarr"
      id={tvdbId}
      title={series.Name}
      season={season.seasonNumber}
      trigger={(open) => (
        <Focusable accessibilityLabel={t`${name} anfragen`} onPress={open} focusStyle="none">
          {({ focused }) => (
            <>
              <FocusFrame artwork focused={focused} className="aspect-[2/3] border border-white/5">
                <View className="size-full opacity-40">
                  <Poster src={posterUrl(session, series, 300)} title={name} />
                </View>
              </FocusFrame>
              <Text className="text-sm font-medium" style={{ marginTop: CARD_TEXT }} numberOfLines={1}>
                {name}
              </Text>
              <Text className={season.status.active ? 'text-xs text-primary' : 'text-xs text-muted-foreground'} numberOfLines={1}>
                {season.status.label}
              </Text>
            </>
          )}
        </Focusable>
      )}
    />
  )
}

type SeasonEntry = { number: number; season?: BaseItem; missing?: ReturnType<typeof useSonarrSeasons>[number] }

/** Seasons in Jellyfin, plus the ones Sonarr knows that are not downloaded yet, so they can be requested. */
function Seasons({ series }: { series: BaseItem }) {
  const session = useSession()
  const { data: seasons = [] } = useQuery({ queryKey: qk.seasons(series.Id), queryFn: () => getSeasons(session, series.Id) })
  const tvdbId = arrRef(series)?.id
  const sonarr = useSonarrSeasons(tvdbId)
  const have = new Set(seasons.map((s) => s.IndexNumber))
  const entries: SeasonEntry[] = [
    ...seasons.map((season) => ({ number: season.IndexNumber ?? 0, season })),
    ...sonarr.filter((s) => !have.has(s.seasonNumber)).map((missing) => ({ number: missing.seasonNumber, missing })),
  ].sort((a, b) => a.number - b.number)
  if (!entries.length) return null

  return (
    <Row
      title={plural(entries.length, t('Staffel'), t('Staffeln'))}
      data={entries}
      itemWidth={isTV ? TV.poster : 112}
      keyExtractor={(entry) => entry.season?.Id ?? `sonarr-${entry.number}`}
      renderItem={({ season, missing }) =>
        missing ? <MissingSeason series={series} tvdbId={tvdbId!} season={missing} /> : <JellyfinSeason series={series} season={season!} />
      }
    />
  )
}

function JellyfinSeason({ series, season }: { series: BaseItem; season: BaseItem }) {
  const session = useSession()
  return (
    <Focusable accessibilityLabel={season.Name} onPress={() => router.push(seasonHref(season.Id, series.Id))} focusStyle="none">
      {({ focused }) => (
        <>
          <FocusFrame artwork focused={focused} className="aspect-[2/3] border border-white/5">
            <Poster src={posterUrl(session, season, 300) ?? posterUrl(session, series, 300)} title={season.Name} />
          </FocusFrame>
          <Text className="text-sm font-medium" style={{ marginTop: CARD_TEXT }} numberOfLines={1}>
            {season.Name}
          </Text>
          <View className="flex-row items-center gap-2">
            {season.ChildCount !== undefined && (
              <Text className="text-xs text-muted-foreground">{plural(season.ChildCount, t('Folge'), t('Folgen'))}</Text>
            )}
            <StarsBadge item={season} />
          </View>
        </>
      )}
    </Focusable>
  )
}

function Cast({ item }: { item: BaseItem }) {
  const session = useSession()
  const actors = item.People?.filter((p) => p.Type === 'Actor' || p.Type === 'GuestStar').slice(0, 20) ?? []
  if (!actors.length) return null

  return (
    <Row
      title={t('Besetzung')}
      data={actors}
      itemWidth={isTV ? TV.person : 80}
      keyExtractor={(person) => person.Id + person.Role}
      renderItem={(person) => <PersonCard id={person.Id} name={person.Name} role={person.Role} image={personImageUrl(session, person)} />}
    />
  )
}

function Similar({ item }: { item: BaseItem }) {
  const session = useSession()
  const { data = [] } = useQuery({ queryKey: qk.similar(item.Id), queryFn: () => getSimilar(session, item.Id) })
  if (!data.length) return null
  return (
    <Row
      title={t('Ähnliche Titel')}
      data={data}
      itemWidth={isTV ? TV.poster : 112}
      keyExtractor={(similar) => similar.Id}
      renderItem={(similar) => <PosterCard item={fromJellyfin(session, similar)} />}
    />
  )
}

/** Next Up episode of a series, else the next unwatched episode of its first season. */
function useSeriesTarget(series: BaseItem) {
  const session = useSession()
  const nextUp = useQuery({
    queryKey: qk.nextUpSeries(series.Id),
    queryFn: () => getNextUp(session, { seriesId: series.Id, limit: 1, resumable: true }),
  })
  const seasons = useQuery({ queryKey: qk.seasons(series.Id), queryFn: () => getSeasons(session, series.Id) })
  const first = seasons.data?.find((season) => (season.IndexNumber ?? 0) > 0) ?? seasons.data?.[0]
  const episodes = useQuery({
    queryKey: qk.episodes(first?.Id ?? ''),
    queryFn: () => getEpisodes(session, series.Id, first!.Id),
    enabled: !!first && nextUp.isSuccess && !nextUp.data.length,
  })
  const next = nextUp.data?.[0]
  return { next, target: next ?? (episodes.data?.length ? nextEpisodeOf(episodes.data) : undefined) }
}

function NextEpisode({ episode }: { episode: BaseItem }) {
  const code = episodeCode(episode)
  return (
    <View className="mt-10">
      <Text className="mb-3 text-lg font-semibold">{t('Nächste Folge')}</Text>
      <View className="flex-row gap-3">
        <Focusable accessibilityLabel={episode.Name} onPress={() => router.push(itemHref(episode.Id))} focusStyle="none" className="w-40">
          {({ focused }) => <Thumb item={episode} focused={focused} />}
        </Focusable>
        <View className="min-w-0 flex-1 gap-1.5">
          <Text className="font-medium" numberOfLines={2}>
            {code ? `${code} · ${episode.Name}` : episode.Name}
          </Text>
          {!!episode.Overview && (
            <Text className="text-sm text-muted-foreground" numberOfLines={3}>
              {episode.Overview}
            </Text>
          )}
          {features.player && (
            <Button
              size="sm"
              icon={Play}
              className="mt-1 self-start"
              onPress={() => router.push(playHref(episode.Id, { start: shouldOfferResume(episode) ? 'resume' : 'beginning' }))}
            >
              {t('Abspielen')}
            </Button>
          )}
        </View>
      </View>
    </View>
  )
}

/** Previous and next episode plus the way to the whole season. */
function EpisodeNav({ episode }: { episode: BaseItem }) {
  const session = useSession()
  const seriesId = episode.SeriesId ?? ''
  const { data } = useQuery({
    queryKey: ['adjacent', episode.Id],
    queryFn: () => getAdjacentEpisodes(session, seriesId, episode.Id),
    enabled: !!seriesId,
  })
  return (
    <View className="mt-8 flex-row flex-wrap gap-2">
      {data?.previous && (
        <Button variant="secondary" icon={ChevronLeft} onPress={() => router.replace(itemHref(data.previous!.Id))}>
          {t('Vorherige Folge')}
        </Button>
      )}
      {data?.next && (
        <Button variant="secondary" icon={ChevronRight} onPress={() => router.replace(itemHref(data.next!.Id))}>
          {t('Nächste Folge')}
        </Button>
      )}
      {!!episode.SeasonId && !!seriesId && (
        <Button variant="secondary" icon={ListVideo} onPress={() => router.push(seasonHref(episode.SeasonId!, seriesId))}>
          {t('Alle Folgen')}
        </Button>
      )}
    </View>
  )
}

function SeriesPlay({ series }: { series: BaseItem }) {
  const { target } = useSeriesTarget(series)
  if (!target) return null
  return <PlayActions item={target} caption={episodeCode(target)} preferredFocus />
}

function SeriesNextUp({ series }: { series: BaseItem }) {
  const { next } = useSeriesTarget(series)
  return next ? <NextEpisode episode={next} /> : null
}

function ItemDetail({ id }: { id: string }) {
  const session = useSession()
  const { folders } = useFolders()
  const [sourceId, setSourceId] = useState<string>()
  const { data: item, isLoading, error, refetch } = useQuery({ queryKey: qk.item(id), queryFn: () => getItem(session, id) })
  const episodeRef = useEpisodeRef(item)

  if (isLoading) return <DetailSkeleton />
  if (!item) {
    return (
      <DetailMessage>
        <EmptyState icon={BurrowMark} title={t('Dieser Gang führt nirgendwohin')} text={error?.message ?? t('Titel nicht gefunden')}>
          {error && (
            <Button variant="secondary" preferredFocus onPress={() => refetch()}>
              {t('Erneut versuchen')}
            </Button>
          )}
        </EmptyState>
      </DetailMessage>
    )
  }

  const folderItem = fromJellyfin(session, item)
  const inFolders = folders.filter((f) => f.items.some((i) => i.key === folderItem.key))
  const director = item.People?.find((p) => p.Type === 'Director')?.Name
  const isSeries = item.Type === 'Series'
  const isEpisode = item.Type === 'Episode'
  const trailer = item.RemoteTrailers?.[0]?.Url
  const seriesBackdrop = item.SeriesId ? imageUrl(session, item.SeriesId, 'Backdrop', BACKDROP) : undefined
  const arr = arrRef(item)
  const source = item.MediaSources?.find((s) => s.Id === sourceId) ?? item.MediaSources?.[0]

  return (
    <DetailLayout
      title={item.Name}
      kicker={
        isEpisode && item.SeriesId ? (
          <Focusable
            accessibilityRole="link"
            hitSlop={12}
            onPress={() => router.push(itemHref(item.SeriesId!))}
            className="self-start rounded-md"
          >
            <Text className="text-sm font-medium text-primary" numberOfLines={1}>
              {item.SeriesName}
            </Text>
          </Focusable>
        ) : undefined
      }
      backdrop={backdropUrl(session, item, BACKDROP) ?? (isEpisode ? seriesBackdrop : undefined)}
      poster={seriesPosterUrl(session, item, 500)}
      logo={item.ImageTags?.Logo ? imageUrl(session, item.Id, 'Logo', 600) : undefined}
      meta={[
        episodeCode(item),
        item.ProductionYear?.toString(),
        isSeries ? undefined : formatRuntime(ticksToMinutes(item.RunTimeTicks)),
        item.OfficialRating,
        formatRating(item.CommunityRating),
        director && t`Regie: ${director}`,
      ]}
      genres={item.Genres}
      tagline={item.Taglines?.[0]}
      overview={item.Overview}
      badges={
        <>
          <Badge>{isSeries ? t('Serie') : isEpisode ? t('Folge') : t('Film')}</Badge>
          {inFolders.map((f) => (
            <Badge key={f.id} variant="secondary">
              {f.name}
            </Badge>
          ))}
        </>
      }
      scores={<TitleScores tmdbId={item.Type === 'Movie' ? item.ProviderIds?.Tmdb : undefined} critics={item.CriticRating} />}
      status={
        <>
          {arr && <ArrStatusCard kind={arr.kind} id={arr.id} inLibrary />}
          {item.Type === 'Movie' && shouldAskRating(item) && <RatingCard item={item} />}
        </>
      }
      actions={
        <>
          {isSeries ? (
            <SeriesPlay series={item} />
          ) : (
            <>
              <VersionPicker sources={item.MediaSources} value={sourceId} onChange={setSourceId} />
              <PlayActions item={item} mediaSourceId={sourceId} preferredFocus summary={streamSummary(source?.MediaStreams)} />
            </>
          )}
          <WatchedButton item={item} />
          <FavoriteButton item={item} />
          <MoreActions>
            {!isEpisode && <AddToFolder item={folderItem} variant="secondary" />}
            {arr && <RequestButton kind={arr.kind} id={arr.id} title={item.Name} />}
            {episodeRef && <RequestButton kind="sonarr" id={episodeRef.tvdbId} title={episodeRef.title} episode={episodeRef.episode} />}
            {arr && <FilesButton kind={arr.kind} id={arr.id} title={item.Name} />}
            {episodeRef && <FilesButton kind="sonarr" id={episodeRef.tvdbId} title={item.Name} episode={episodeRef.episode} />}
            {!!trailer && (
              <Button size="lg" variant="secondary" icon={Film} onPress={() => Linking.openURL(trailer)}>
                Trailer
              </Button>
            )}
            {!isTV && !isDemo(session) && (
              <Button size="lg" variant="secondary" icon={ExternalLink} onPress={() => Linking.openURL(webUrl(session, item.Id))}>
                {t('In Jellyfin öffnen')}
              </Button>
            )}
          </MoreActions>
        </>
      }
    >
      {isEpisode && <EpisodeNav episode={item} />}
      {isSeries && <SeriesNextUp series={item} />}
      {isSeries && <Seasons series={item} />}
      {item.Type === 'Movie' && !shouldAskRating(item) && (
        <View className="mt-8">
          <RatingCard item={item} />
        </View>
      )}
      <Cast item={item} />
      {!isEpisode && <Similar item={item} />}
    </DetailLayout>
  )
}

export default function ItemRoute() {
  const { id = '' } = useLocalSearchParams<{ id: string }>()
  // A new key per title, so switching to the next episode starts with fresh state.
  return <ItemDetail key={id} id={id} />
}
