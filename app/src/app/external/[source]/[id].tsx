import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { CloudOff, ExternalLink, Play } from 'lucide-react-native'
import { Linking } from 'react-native'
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
import { useOnDemandPlay } from '@/components/media/OnDemandPlay'
import { RequestButton } from '@/components/media/RequestButton'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { features } from '@/lib/features'

export default function ExternalDetail() {
  const { source = 'radarr', id = '' } = useLocalSearchParams<{ source: ArrKind; id: string }>()
  const { folders } = useFolders()
  const {
    data: item,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['arr-item', source, id],
    queryFn: () => getArrItem(source, id),
  })
  // Movies play like on a streaming service: requested on demand when needed. Series go to Jellyfin once there.
  const onDemand = useOnDemandPlay(id, item?.title, source === 'radarr' && features.player)
  const seriesMatch = useLibraryMatch(source, id, source === 'sonarr' ? item?.title : undefined)
  const match = onDemand.match ?? seriesMatch

  if (isLoading) return <DetailSkeleton />
  if (!item) {
    const saved = folders.flatMap((f) => f.items).find((i) => i.key === `${source}:${id}`)
    return (
      <DetailMessage>
        <EmptyState icon={CloudOff} title={saved?.title ?? 'Titel nicht verfügbar'} text={error?.message}>
          <Button variant="secondary" onPress={() => router.navigate('/settings')}>
            Einstellungen öffnen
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
        source === 'radarr' ? formatRuntime(item.runtime) : item.seasonCount ? plural(item.seasonCount, 'Staffel', 'Staffeln') : undefined,
        item.network,
        formatRating(item.rating),
      ]}
      genres={item.genres}
      overview={item.overview}
      badges={
        <>
          <Badge variant={match ? 'default' : 'destructive'}>{match ? 'In Jellyfin' : 'Nicht in Jellyfin'}</Badge>
          {inFolders.map((f) => (
            <Badge key={f.id} variant="secondary">
              {f.name}
            </Badge>
          ))}
        </>
      }
      status={<ArrStatusCard kind={source} id={id} inLibrary={!!match} />}
      actions={
        <>
          {onDemand.button}
          {source === 'sonarr' && match && (
            <Button size="lg" icon={Play} onPress={() => router.push(`/item/${match.Id}`)}>
              Zur Serie
            </Button>
          )}
          {source === 'sonarr' && <RequestButton kind={source} id={id} title={item.title} inArr={item.inArr} />}
          <MoreActions>
            {source === 'radarr' && <RequestButton kind={source} id={id} title={item.title} inArr={item.inArr} />}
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
          {onDemand.details}
        </>
      }
    />
  )
}
