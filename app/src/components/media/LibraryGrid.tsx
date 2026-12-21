import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDown } from 'lucide-react-native'
import { useMemo, useState, type ReactElement } from 'react'
import { RefreshControl, View } from 'react-native'
import { fromJellyfin } from '@shared/folders'
import { useSession } from '@shared/hooks/useAuth'
import { getGenres, getItems, type ItemFilter, type ItemType, type SortKey } from '@shared/jellyfin'
import { load, save } from '@shared/storage'
import { colors } from '@shared/theme'
import { BurrowMark } from '@/components/BurrowMark'
import { EmptyState } from '@/components/EmptyState'
import { OptionList } from '@/components/media/OptionList'
import { Segmented } from '@/components/media/Segmented'
import { PosterCard, PosterGrid, PosterGridSkeleton } from '@/components/PosterCard'
import { PageHeader } from '@/components/Screen'
import { Icon } from '@/components/ui/icon'
import { Sheet } from '@/components/ui/sheet'
import { Text } from '@/components/ui/text'
import { Focusable, isTV, useFocusMemory } from '@/lib/tv'
import { cn } from '@/lib/utils'
import { t } from '@shared/i18n'

const SORTS: Record<SortKey, string> = {
  DateCreated: t('Neu hinzugefügt'),
  SortName: 'Name',
  ProductionYear: t('Erscheinungsjahr'),
  CommunityRating: t('Bewertung'),
}

const TYPES: { value: ItemType; label: string }[] = [
  { value: 'Movie', label: t('Filme') },
  { value: 'Series', label: t('Serien') },
]

type Status = 'all' | ItemFilter

const STATUS: { value: Status; label: string }[] = [
  { value: 'all', label: t('Alle') },
  { value: 'IsUnplayed', label: t('Ungesehen') },
  { value: 'IsPlayed', label: t('Gesehen') },
  { value: 'IsFavorite', label: t('Favoriten') },
]

/** Empty string: all genres. */
type Prefs = { sort: SortKey; status: Status; genre: string }

/** Sort, status and genre, remembered per library type. Unknown stored values fall back to the defaults. */
function loadPrefs(type: ItemType): Prefs {
  const stored = load<Partial<Prefs>>(`bc.library.${type}`, {})
  return {
    sort: stored.sort && Object.hasOwn(SORTS, stored.sort) ? stored.sort : 'DateCreated',
    status: STATUS.find((s) => s.value === stored.status)?.value ?? 'all',
    genre: typeof stored.genre === 'string' ? stored.genre : '',
  }
}

/** A field that opens a sheet with the options (sort, genre). */
function Picker({
  title,
  value,
  options,
  onChange,
}: {
  title: string
  value: string
  options: { value: string; label: string }[]
  onChange: (value: string) => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Focusable
        accessibilityLabel={title}
        onPress={() => setOpen(true)}
        // TV: a cream border like text fields; a ring would reach into the controls next to it.
        focusStyle="none"
        focusedClassName="border-2 border-foreground"
        className="h-11 flex-1 flex-row items-center justify-between gap-2 rounded-lg border border-input bg-input/30 px-3"
      >
        <Text className="shrink text-sm" numberOfLines={1}>
          {options.find((o) => o.value === value)?.label ?? title}
        </Text>
        <Icon as={ChevronDown} size={16} color="mutedForeground" />
      </Focusable>
      <Sheet open={open} onOpenChange={setOpen} title={title}>
        <OptionList
          value={value}
          options={options}
          onChange={(next) => {
            onChange(next)
            setOpen(false)
          }}
        />
      </Sheet>
    </>
  )
}

const SORT_OPTIONS = Object.entries(SORTS).map(([key, label]) => ({ value: key as SortKey, label }))

type Props = {
  title: string
  type: ItemType
  /** Shows the Filme/Serien switch. Without it the grid stays on one type (library route). */
  onTypeChange?: (type: ItemType) => void
  /** Content between the page header and the grid controls, e.g. the home rows. */
  rows?: ReactElement
  paddingBottom?: number
  /** TV: the first poster takes the focus when the screen opens (pushed library route). */
  focusFirst?: boolean
  /** Next to the title, e.g. the settings gear on the phone home. */
  headerAction?: ReactElement
}

/** Poster grid of the whole library with sorting, status filter, endless loading and pull to refresh. */
export function LibraryGrid({ title, type, onTypeChange, rows, paddingBottom = 24, focusFirst, headerAction }: Props) {
  const session = useSession()
  const client = useQueryClient()
  const [prefs, setPrefs] = useState(() => loadPrefs(type))
  const [prefsType, setPrefsType] = useState(type)
  if (prefsType !== type) {
    // The Filme/Serien switch changes the type in place: load that library's choice.
    setPrefsType(type)
    setPrefs(loadPrefs(type))
  }
  const { sort, status, genre } = prefs
  const [refreshing, setRefreshing] = useState(false)
  const filters = status === 'all' ? undefined : status
  const focus = useFocusMemory(`library:${type}`)
  // Until the user picks a card or changes the sort or filter; afterwards the focus memory decides.
  const [initialFocus, setInitialFocus] = useState(!!focusFirst)
  const changePrefs = (change: Partial<Prefs>) => {
    setInitialFocus(false)
    const next = { ...prefs, ...change }
    setPrefs(next)
    save(`bc.library.${type}`, next)
  }
  const setSort = (sort: SortKey) => changePrefs({ sort })
  const setStatus = (status: Status) => changePrefs({ status })
  const setGenre = (genre: string) => changePrefs({ genre })

  const genres = useQuery({ queryKey: ['genres', type], queryFn: () => getGenres(session, type), staleTime: 10 * 60_000 })
  const genreOptions = [{ value: '', label: t('Alle Genres') }, ...(genres.data ?? []).map((name) => ({ value: name, label: name }))]

  const query = useInfiniteQuery({
    queryKey: ['items', type, sort, status, genre],
    queryFn: ({ pageParam }) => getItems(session, { type, sort, filters, genres: genre || undefined, start: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.Items.length, 0)
      return loaded < last.TotalRecordCount ? loaded : undefined
    },
  })

  const items = useMemo(
    () => query.data?.pages.flatMap((p) => p.Items.map((item) => fromJellyfin(session, item))) ?? [],
    [query.data, session],
  )
  const total = query.data?.pages[0]?.TotalRecordCount

  const refresh = async () => {
    setRefreshing(true)
    // The home rows above the grid are refreshed by the same pull.
    await Promise.all([query.refetch(), rows ? client.invalidateQueries({ queryKey: ['home'] }) : undefined])
    setRefreshing(false)
  }

  // TV shows the sort inline (reachable with the D pad); the genre list is long, so it opens a sheet everywhere.
  const pickers = (
    <View className={cn('w-full flex-row', isTV ? 'gap-4' : 'gap-2')}>
      <Picker title="Genre" value={genre} options={genreOptions} onChange={setGenre} />
      {isTV ? (
        <Segmented value={sort} onChange={setSort} options={SORT_OPTIONS} className="flex-[2]" />
      ) : (
        <Picker title={t('Sortierung')} value={sort} options={SORT_OPTIONS} onChange={(value) => setSort(value as SortKey)} />
      )}
    </View>
  )
  const controls = (
    <View className={cn('w-full', isTV ? 'gap-4' : 'gap-2')}>
      {onTypeChange && <Segmented value={type} onChange={onTypeChange} options={TYPES} />}
      {pickers}
    </View>
  )

  const header = (
    <View className={cn('px-1.5 pb-5', isTV ? 'gap-4' : 'gap-2')}>
      <PageHeader title={title} subtitle={total !== undefined ? t`${total} Titel` : undefined}>
        {!rows && controls}
        {headerAction}
      </PageHeader>
      {rows && <View className="-mt-5 mb-8">{rows}</View>}
      {rows && controls}
      <Segmented value={status} onChange={setStatus} options={STATUS} />
    </View>
  )

  const empty = query.isLoading ? (
    <View className="-mx-2.5">
      <PosterGridSkeleton />
    </View>
  ) : (
    <View className="px-1.5">
      {query.isError && <EmptyState icon={BurrowMark} title={t('Bibliothek konnte nicht geladen werden')} text={query.error.message} />}
      {query.isSuccess && (
        <EmptyState icon={BurrowMark} title={status === 'all' && !genre ? t('Der Bau ist noch leer') : t('Nichts passt zu diesem Filter')} />
      )}
    </View>
  )

  return (
    <PosterGrid
      data={items}
      keyExtractor={(item) => item.key}
      renderItem={(item) => (
        <PosterCard
          item={item}
          preferredFocus={focus.preferred(item.key) || (initialFocus && item.key === items[0]?.key)}
          onPress={() => {
            setInitialFocus(false)
            focus.remember(item.key)
          }}
        />
      )}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      ListFooterComponent={
        query.isFetchingNextPage ? (
          <View className="-mx-2.5">
            <PosterGridSkeleton count={6} />
          </View>
        ) : null
      }
      onEndReached={() => {
        if (query.hasNextPage && !query.isFetchingNextPage) query.fetchNextPage()
      }}
      onEndReachedThreshold={1}
      refreshControl={
        isTV ? undefined : (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
            progressBackgroundColor={colors.card}
          />
        )
      }
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ paddingBottom }}
    />
  )
}
