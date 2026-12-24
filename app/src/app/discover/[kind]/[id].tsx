import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { CloudOff, Eye, ThumbsDown } from 'lucide-react-native'
import { View } from 'react-native'
import { getArrSettings } from '@shared/arr'
import { discoverSource } from '@shared/discover/source'
import type { Kind, Pick, Reason } from '@shared/discover/types'
import { formatRating, formatRuntime, plural } from '@shared/format'
import { useSession } from '@shared/hooks/useAuth'
import { useLibrary } from '@shared/hooks/useDiscover'
import { kindLabel, PickRow, useHideWithToast } from '@/components/discover/DiscoverFeed'
import { pickItem, WhyCard } from '@/components/discover/parts'
import { EmptyState } from '@/components/EmptyState'
import { AddToFolder } from '@/components/media/AddToFolder'
import { ArrTitle } from '@/components/media/ArrTitle'
import { DetailLayout, DetailMessage, DetailSkeleton } from '@/components/media/DetailLayout'
import { TrailerButton } from '@/components/media/TrailerButton'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Text } from '@/components/ui/text'
import { t } from '@shared/i18n'

/** More like this, without what is in the library. */
function Similar({ kind, id }: { kind: Kind; id: number }) {
  const session = useSession()
  const library = useLibrary()
  const { data = [] } = useQuery({
    queryKey: ['discover-similar', kind, id],
    queryFn: () => discoverSource(session)!.recommendations(kind, id),
    staleTime: 6 * 3_600_000,
  })
  const picks = data.filter((title) => !library.data?.has(title)).slice(0, 20)
  return picks.length ? <PickRow title={t('Ähnliche Titel')} picks={picks} /> : null
}

/**
 * Title page of an Entdecken suggestion. With Radarr or Sonarr it is the usual page of a missing title (Abspielen
 * brings it to Jellyfin); without them it shows what TMDB knows.
 */
export default function DiscoverTitle() {
  const params = useLocalSearchParams<{ kind: Kind; id: string; why?: string; tone?: Reason['tone'] }>()
  const kind = params.kind === 'tv' ? 'tv' : 'movie'
  const id = Number(params.id)
  const session = useSession()
  const hideWithToast = useHideWithToast()
  const source = discoverSource(session)
  const details = useQuery({
    queryKey: ['discover-details', kind, id],
    queryFn: () => source!.details(kind, id),
    enabled: !!source,
    staleTime: 6 * 3_600_000,
  })
  const reason: Reason | undefined = params.why ? { text: params.why, tone: params.tone ?? 'trend' } : undefined

  if (details.isLoading) return <DetailSkeleton />
  const item = details.data
  if (!item) {
    return (
      <DetailMessage>
        <EmptyState icon={CloudOff} title={t('Titel nicht verfügbar')} text={details.error?.message} />
      </DetailMessage>
    )
  }

  const pick: Pick = { ...item, reason }
  const hide = (text: string) => {
    hideWithToast(pick, text)
    router.back()
  }
  const why = reason && <WhyCard reason={reason} source={source?.label} />
  const feedback = (
    <>
      <Button size="lg" variant="secondary" icon={Eye} onPress={() => hide(t('Als gesehen markiert'))}>
        {t('Schon gesehen')}
      </Button>
      <Button size="lg" variant="ghost" icon={ThumbsDown} onPress={() => hide(t('Wird nicht mehr vorgeschlagen'))}>
        {t('Nicht interessiert')}
      </Button>
    </>
  )
  const similar = <Similar kind={kind} id={id} />

  // Radarr knows films by TMDB id, Sonarr series by TVDB id.
  const arrId = kind === 'movie' ? id : item.tvdbId
  const arrKind = kind === 'movie' ? 'radarr' : 'sonarr'
  if (arrId && getArrSettings()[arrKind]) {
    return (
      <ArrTitle source={arrKind} id={String(arrId)} why={why} extraActions={feedback}>
        {similar}
      </ArrTitle>
    )
  }

  return (
    <DetailLayout
      title={item.title}
      backdrop={item.backdrop}
      poster={item.poster}
      meta={[
        item.year?.toString(),
        kind === 'movie' ? formatRuntime(item.runtime) : item.seasons ? plural(item.seasons, t('Staffel'), t('Staffeln')) : undefined,
        formatRating(item.rating),
      ]}
      genres={item.genreNames}
      tagline={item.tagline}
      overview={item.overview}
      badges={
        <>
          <Badge>{kindLabel(pick)}</Badge>
          <Badge variant="secondary">{t('Nicht in der Bibliothek')}</Badge>
        </>
      }
      status={
        <View className="gap-3">
          {why}
          <Text className="text-sm text-muted-foreground">
            {kind === 'movie'
              ? t('Verbinde Radarr in den Einstellungen, um den Film anzufragen und abzuspielen.')
              : t('Verbinde Sonarr in den Einstellungen, um die Serie anzufragen und abzuspielen.')}
          </Text>
        </View>
      }
      actions={
        <>
          {arrId && <AddToFolder item={{ ...pickItem(pick), key: `${arrKind}:${arrId}`, id: String(arrId) }} />}
          <TrailerButton kind={kind} tmdbId={id} />
          {feedback}
        </>
      }
    >
      {similar}
    </DetailLayout>
  )
}
