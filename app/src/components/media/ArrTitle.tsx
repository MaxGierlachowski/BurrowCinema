import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { CloudOff, ExternalLink, Play } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { Linking, View } from 'react-native'
import { getArrItem, type ArrKind } from '@shared/arr'
import { fromArr } from '@shared/folders'
import { formatRating, formatRuntime, plural } from '@shared/format'
import { useFolders } from '@shared/hooks/useFolders'
import { useLibraryMatch } from '@shared/hooks/useLibraryMatch'
import { EmptyState } from '@/components/EmptyState'
import { AddToFolder } from '@/components/media/AddToFolder'
import { ArrStatusCard } from '@/components/media/ArrStatus'
import { DetailLayout, DetailMessage, DetailSkeleton } from '@/components/media/DetailLayout'
import { MoreActions } from '@/components/media/MoreActions'
import { usePlayMissing } from '@/components/media/PlayMissing'
import { RequestButton } from '@/components/media/RequestButton'
import { TrailerButton } from '@/components/media/TrailerButton'
import { TitleScores } from '@/components/Scores'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { playHref } from '@/lib/routes'
import { t } from '@shared/i18n'

type Props = {
  source: ArrKind
  id: string
  /** Entdecken: why the title is suggested, above the status. */
  why?: ReactNode
  /** Entdecken: Schon gesehen and Nicht interessiert. */
  extraActions?: ReactNode
  children?: ReactNode
}

/** Page of a film or series that Radarr or Sonarr knows, whether or not it is in Jellyfin yet. */
export function ArrTitle({ source, id, why, extraActions, children }: Props) {
  const { folders } = useFolders()
  const {
    data: item,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['arr-item', source, id],
    queryFn: () => getArrItem(source, id),
  })
  // Once the download reached Jellyfin the title can be played from here.
  const match = useLibraryMatch(source, id, item?.title)
  // Not in Jellyfin yet: Abspielen brings it there (a series from its first episode) and starts the player.
  const missing = usePlayMissing(
    source === 'radarr'
      ? { kind: 'radarr', id, title: item?.title ?? '', runtimeMinutes: item?.runtime }
      : { kind: 'sonarr', id, title: item?.title ?? '', season: 1, episode: 1 },
  )

  if (isLoading) return <DetailSkeleton />
  if (!item) {
    const saved = folders.flatMap((f) => f.items).find((i) => i.key === `${source}:${id}`)
    return (
      <DetailMessage>
        <EmptyState icon={CloudOff} title={saved?.title ?? t('Titel nicht verfügbar')} text={error?.message}>
          <Button variant="secondary" onPress={() => router.navigate('/settings')}>
            {t('Einstellungen öffnen')}
          </Button>
        </EmptyState>
      </DetailMessage>
    )
  }

  const folderItem = fromArr(item)
  const inFolders = folders.filter((f) => f.items.some((i) => i.key === folderItem.key))

  return (
    <DetailLayout
      title={item.title}
      backdrop={item.fanart}
      poster={item.poster}
      meta={[
        item.year?.toString(),
        source === 'radarr'
          ? formatRuntime(item.runtime)
          : item.seasonCount
            ? plural(item.seasonCount, t('Staffel'), t('Staffeln'))
            : undefined,
        item.network,
        formatRating(item.rating),
      ]}
      genres={item.genres}
      overview={item.overview}
      badges={
        <>
          {/* Missing titles have Abspielen instead; the status box says what happens. */}
          {match && <Badge variant="default">{t('In Jellyfin')}</Badge>}
          {inFolders.map((f) => (
            <Badge key={f.id} variant="secondary">
              {f.name}
            </Badge>
          ))}
        </>
      }
      scores={<TitleScores tmdbId={source === 'radarr' ? id : undefined} />}
      status={
        <View className="gap-3">
          {why}
          {match ? (
            <ArrStatusCard kind={source} id={id} inLibrary />
          ) : (
            (missing.box ?? (
              <View className="gap-3">
                <ArrStatusCard kind={source} id={id} />
                {missing.line}
              </View>
            ))
          )}
        </View>
      }
      actions={
        <>
          {match ? (
            <Button
              size="lg"
              icon={Play}
              preferredFocus
              onPress={() => router.push(source === 'radarr' ? playHref(match.Id) : `/item/${match.Id}`)}
            >
              {source === 'radarr' ? t('Abspielen') : t('Zur Serie')}
            </Button>
          ) : (
            missing.button
          )}
          <TrailerButton kind={source === 'radarr' ? 'movie' : 'tv'} tmdbId={item.tmdbId} url={item.trailer} />
          {/* Rarer actions behind Optionen, so the page leads with Abspielen. A series is also requested in parts. */}
          <MoreActions>
            {!match && missing.otherChoice}
            {(match || source === 'sonarr') && <RequestButton kind={source} id={id} title={item.title} inArr={item.inArr} />}
            <AddToFolder item={folderItem} variant="secondary" />
            {item.imdbId && (
              <Button
                size="lg"
                variant="secondary"
                icon={ExternalLink}
                onPress={() => Linking.openURL(`https://www.imdb.com/title/${item.imdbId}`)}
              >
                IMDb
              </Button>
            )}
          </MoreActions>
          {extraActions}
          {!match && missing.sheet}
        </>
      }
    >
      {children}
    </DetailLayout>
  )
}
