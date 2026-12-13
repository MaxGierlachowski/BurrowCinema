import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { describeRelease, searchReleases, type ArrKind, type ArrRelease, type RequestOptions, type SeriesScope } from '../arr'

/** Long lists are cut, a TV would struggle with hundreds of rows and nobody scrolls that far. */
const SHOWN = 100

const releaseKey = (r: ArrRelease) => `${r.indexerId}:${r.guid}`

/**
 * The interactive search of the request sheet: runs once the release list is opened (the indexers take a while)
 * and keeps the result for a few minutes, so going back and forth does not search again.
 */
export function useReleaseSearch(
  kind: ArrKind,
  id: string,
  scope: SeriesScope | undefined,
  options: RequestOptions | undefined,
  open: boolean,
) {
  const [selected, setSelected] = useState<string>()
  const query = useQuery({
    queryKey: ['arr-releases', kind, id, scope],
    queryFn: () => searchReleases(kind, id, options!, scope),
    enabled: open && !!options,
    staleTime: 5 * 60_000,
    retry: false,
  })
  const releases = query.data ?? []

  return {
    releases: releases.slice(0, SHOWN).map((release) => ({ key: releaseKey(release), ...describeRelease(release) })),
    total: releases.length,
    loading: query.isFetching && !query.data,
    error: query.error?.message,
    selected,
    select: setSelected,
    /** The chosen release, to grab it. */
    release: releases.find((r) => releaseKey(r) === selected),
  }
}
