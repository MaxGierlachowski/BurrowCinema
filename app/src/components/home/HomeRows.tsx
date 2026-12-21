import { useQuery } from '@tanstack/react-query'
import { memo, useMemo } from 'react'
import { View } from 'react-native'
import { fromJellyfin } from '@shared/folders'
import { useSession } from '@shared/hooks/useAuth'
import { getLatest, getNextUp, getResume, getUserViews, seriesPosterUrl, type BaseItem, type UserView } from '@shared/jellyfin'
import { Row } from '@/components/media/DetailLayout'
import { MediaCard } from '@/components/media/MediaCard'
import { PosterCard } from '@/components/PosterCard'
import { qk } from '@/lib/queryKeys'
import { isTV, TV } from '@/lib/tv'
import { t } from '@shared/i18n'

/** What useFocusMemory returns: which card gets the TV focus back, and remembering the chosen one. */
export type FocusMemory = { preferred: (key: string) => boolean; remember: (key: string) => void }

/** TV start screen: a card got the focus (the hero shows it), and where focused rows land. */
type TvRows = { onFocusItem?: (item: BaseItem) => void; snapOffset?: number }

const WIDE = isTV ? TV.wide : 240
const POSTER = isTV ? TV.poster : 112
const LIBRARY_TYPES = new Set(['movies', 'tvshows'])

export function useResume(enabled = true) {
  const session = useSession()
  return useQuery({ queryKey: qk.homeResume, queryFn: () => getResume(session), enabled })
}

export function useNextUp(enabled = true) {
  const session = useSession()
  return useQuery({ queryKey: qk.homeNextUp, queryFn: () => getNextUp(session), enabled })
}

/** Movie and series libraries of the user, in the server's order. */
export function useLibraryViews() {
  const session = useSession()
  return useQuery({
    queryKey: qk.homeViews,
    queryFn: () => getUserViews(session),
    select: (views) => views.filter((view) => LIBRARY_TYPES.has(view.CollectionType ?? '')),
  })
}

export function useLatest(viewId?: string) {
  const session = useSession()
  return useQuery({ queryKey: qk.homeLatest(viewId ?? ''), queryFn: () => getLatest(session, viewId!), enabled: !!viewId })
}

function WideRow({
  title,
  rowKey,
  items,
  focus,
  tv,
}: {
  title: string
  rowKey: string
  items?: BaseItem[]
  focus: FocusMemory
  tv: TvRows
}) {
  if (!items?.length) return null
  return (
    <Row
      title={title}
      className={isTV ? 'mb-4' : 'mt-6'}
      snapOffset={tv.snapOffset}
      data={items}
      itemWidth={WIDE}
      keyExtractor={(item) => item.Id}
      renderItem={(item) => {
        const key = `${rowKey}:${item.Id}`
        return (
          <MediaCard
            item={item}
            preferredFocus={focus.preferred(key)}
            onPress={() => focus.remember(key)}
            onFocus={() => tv.onFocusItem?.(item)}
          />
        )
      }}
    />
  )
}

function LatestRow({ view, focus, tv }: { view: UserView; focus: FocusMemory; tv: TvRows }) {
  const session = useSession()
  const { data } = useLatest(view.Id)
  if (!data?.length) return null
  return (
    <Row
      title={t`Zuletzt hinzugefügt: ${view.Name}`}
      className={isTV ? 'mb-4' : 'mt-6'}
      snapOffset={tv.snapOffset}
      data={data}
      itemWidth={POSTER}
      keyExtractor={(item) => item.Id}
      renderItem={(item) => {
        const key = `latest:${item.Id}`
        // Single new episodes come back as episodes; show the series poster for them.
        const card = { ...fromJellyfin(session, item), poster: seriesPosterUrl(session, item) }
        return (
          <PosterCard
            item={card}
            preferredFocus={focus.preferred(key)}
            onPress={() => focus.remember(key)}
            onFocus={() => tv.onFocusItem?.(item)}
          />
        )
      }}
    />
  )
}

/** Weiterschauen, Nächste Folgen and the newest titles per library. Empty rows are left out. */
export const HomeRows = memo(function HomeRows({ focus, onFocusItem, snapOffset }: { focus: FocusMemory } & TvRows) {
  const tv = useMemo(() => ({ onFocusItem, snapOffset }), [onFocusItem, snapOffset])
  const resume = useResume()
  const nextUp = useNextUp()
  const views = useLibraryViews()

  return (
    <View>
      <WideRow title={t('Weiterschauen')} rowKey="resume" items={resume.data} focus={focus} tv={tv} />
      <WideRow title={t('Nächste Folgen')} rowKey="next" items={nextUp.data} focus={focus} tv={tv} />
      {views.data?.map((view) => (
        <LatestRow key={view.Id} view={view} focus={focus} tv={tv} />
      ))}
    </View>
  )
})
