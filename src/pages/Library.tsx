import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router'
import { Page, PageHeader } from '@/components/AppShell'
import { BurrowMark } from '@/components/BurrowMark'
import { EmptyState } from '@/components/EmptyState'
import { LoadMore, PosterCard, PosterGrid, PosterGridSkeleton } from '@/components/PosterCard'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useSession } from '@shared/hooks/useAuth'
import { fromJellyfin } from '@shared/folders'
import { getGenres, getItems, type ItemType, type SortKey } from '@shared/jellyfin'

const SORTS: Record<SortKey, string> = {
  DateCreated: 'Neu hinzugefügt',
  SortName: 'Name',
  ProductionYear: 'Erscheinungsjahr',
  CommunityRating: 'Bewertung',
}

export default function Library() {
  const session = useSession()
  const [params, setParams] = useSearchParams()
  const type = (params.get('type') ?? 'Movie') as ItemType
  const sort = (params.get('sort') ?? 'DateCreated') as SortKey
  const genre = params.get('genre') ?? ''
  const genres = useQuery({ queryKey: ['genres', type], queryFn: () => getGenres(session, type), staleTime: 10 * 60_000 })

  const setParam = (key: string, value: string) =>
    setParams((p) => {
      if (value) p.set(key, value)
      else p.delete(key)
      // Genres differ between movies and series.
      if (key === 'type') p.delete('genre')
      return p
    }, { replace: true })

  const query = useInfiniteQuery({
    queryKey: ['items', type, sort, undefined, genre],
    queryFn: ({ pageParam }) => getItems(session, { type, sort, genres: genre || undefined, start: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.Items.length, 0)
      return loaded < last.TotalRecordCount ? loaded : undefined
    },
  })

  const items = query.data?.pages.flatMap((p) => p.Items) ?? []
  const total = query.data?.pages[0]?.TotalRecordCount

  return (
    <Page>
      <PageHeader title="Bibliothek" subtitle={total !== undefined ? `${total} Titel` : undefined}>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:flex-nowrap">
          <Tabs value={type} onValueChange={(v) => setParam('type', v)} className="w-full sm:w-auto sm:flex-1">
            <TabsList className="w-full">
              <TabsTrigger value="Movie">Filme</TabsTrigger>
              <TabsTrigger value="Series">Serien</TabsTrigger>
            </TabsList>
          </Tabs>
          <Select value={genre || 'all'} onValueChange={(v) => setParam('genre', v === 'all' ? '' : v)}>
            <SelectTrigger className="flex-1 sm:w-40 sm:flex-none" aria-label="Genre">
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              <SelectItem value="all">Alle Genres</SelectItem>
              {genres.data?.map((name) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={sort} onValueChange={(v) => setParam('sort', v)}>
            <SelectTrigger className="flex-1 sm:w-40 sm:flex-none" aria-label="Sortierung">
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              {Object.entries(SORTS).map(([key, label]) => (
                <SelectItem key={key} value={key}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </PageHeader>

      {query.isLoading && <PosterGridSkeleton />}
      {query.isError && <EmptyState icon={BurrowMark} title="Bibliothek konnte nicht geladen werden" text={query.error.message} />}
      {query.isSuccess && items.length === 0 && (
        <EmptyState icon={BurrowMark} title={genre ? 'Nichts in diesem Genre' : 'Der Bau ist noch leer'} />
      )}

      <PosterGrid>
        {items.map((item) => (
          <PosterCard key={item.Id} item={fromJellyfin(session, item)} />
        ))}
      </PosterGrid>
      {query.isFetchingNextPage && <div className="mt-4"><PosterGridSkeleton count={6} /></div>}
      <LoadMore onVisible={query.fetchNextPage} enabled={query.hasNextPage && !query.isFetchingNextPage} />
    </Page>
  )
}
