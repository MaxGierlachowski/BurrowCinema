import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import {
  describeRelease,
  releaseLanguages,
  searchReleases,
  type ArrKind,
  type ArrRelease,
  type RequestOptions,
  type SeriesScope,
} from '../arr'
import { t } from '../i18n'

/** Long lists are cut, a TV would struggle with hundreds of rows and nobody scrolls that far. */
const SHOWN = 100

export type ReleaseSort = 'best' | 'newest' | 'quality' | 'size' | 'seeders'

export const RELEASE_SORTS: { value: ReleaseSort; label: string }[] = [
  { value: 'best', label: t('Empfohlen') },
  { value: 'newest', label: t('Neueste') },
  { value: 'quality', label: t('Qualität') },
  { value: 'size', label: t('Größe') },
  { value: 'seeders', label: t('Seeder') },
]

// Missing values sort last; equal ones keep Radarr's and Sonarr's own order.
const byKey: Record<ReleaseSort, (r: ArrRelease) => number> = {
  best: () => 0,
  newest: (r) => r.ageHours ?? Infinity,
  quality: (r) => -(r.qualityWeight ?? -Infinity),
  size: (r) => -(r.size ?? -Infinity),
  seeders: (r) => -(r.seeders ?? -Infinity),
}

const sortReleases = (releases: ArrRelease[], sort: ReleaseSort) =>
  [...releases].sort((a, b) => byKey[sort](a) - byKey[sort](b) || (a.releaseWeight ?? 0) - (b.releaseWeight ?? 0))

const releaseKey = (r: ArrRelease) => `${r.indexerId}:${r.guid}`

/** Every language found, the most common first, to filter the list by one. */
function languageOptions(releases: ArrRelease[]) {
  const counts = new Map<string, number>()
  for (const language of releases.flatMap(releaseLanguages)) counts.set(language, (counts.get(language) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([language]) => language)
}

/**
 * The interactive search of the request sheet: runs once the release list is opened (the indexers take a while)
 * and keeps the result for a few minutes, so going back and forth does not search again. The list can be sorted
 * and filtered by language.
 */
export function useReleaseSearch(
  kind: ArrKind,
  id: string,
  scope: SeriesScope | undefined,
  options: RequestOptions | undefined,
  open: boolean,
) {
  const [selected, setSelected] = useState<string>()
  const [sort, setSort] = useState<ReleaseSort>('best')
  const [language, setLanguage] = useState<string>()
  const query = useQuery({
    queryKey: ['arr-releases', kind, id, scope],
    queryFn: () => searchReleases(kind, id, options!, scope),
    enabled: open && !!options,
    staleTime: 5 * 60_000,
    retry: false,
  })
  const releases = query.data ?? []
  const shown = sortReleases(language ? releases.filter((r) => releaseLanguages(r).includes(language)) : releases, sort)

  return {
    releases: shown.slice(0, SHOWN).map((release) => ({ key: releaseKey(release), ...describeRelease(release) })),
    total: shown.length,
    loading: query.isFetching && !query.data,
    error: query.error?.message,
    sort,
    setSort,
    languages: languageOptions(releases),
    /** Undefined shows every language. */
    language,
    setLanguage,
    selected,
    select: setSelected,
    /** The chosen release, to grab it. */
    release: releases.find((r) => releaseKey(r) === selected),
  }
}
