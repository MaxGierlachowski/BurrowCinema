import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { getArrFiles, type ArrFile, type ArrKind } from '../arr'

const toggle = (list: number[], ids: number[], on: boolean) =>
  on ? [...new Set([...list, ...ids])] : list.filter((id) => !ids.includes(id))

/**
 * The files sheet: what Radarr/Sonarr keep for a title (or one season or episode of it), loaded when the sheet
 * opens, and which of them are chosen for deleting. Files of a series come grouped by season.
 */
export function useArrFiles(kind: ArrKind, id: string, only: { season?: number; episode?: number }, open: boolean) {
  const [chosen, setChosen] = useState<number[]>([])
  const query = useQuery({
    queryKey: ['arr-files', kind, id, only],
    queryFn: () => getArrFiles(kind, id, only),
    enabled: open,
    staleTime: 10_000,
  })
  const files = query.data ?? []
  const seasons = [...new Set(files.map((f) => f.season))].map((season) => {
    const ids = files.filter((f) => f.season === season).map((f) => f.id)
    return { season, files: files.filter((f) => f.season === season), all: ids.every((i) => chosen.includes(i)), ids }
  })

  return {
    /** One group per season; a movie has a single group without season. */
    groups: seasons,
    count: files.length,
    loading: query.isLoading,
    error: query.error?.message,
    chosen,
    toggle: (file: ArrFile) => setChosen((list) => toggle(list, [file.id], !list.includes(file.id))),
    toggleGroup: (group: (typeof seasons)[number]) => setChosen((list) => toggle(list, group.ids, !group.all)),
    clear: () => setChosen([]),
  }
}
