import { useQuery } from '@tanstack/react-query'
import { discoverSource } from '../discover/source'
import type { Kind } from '../discover/types'
import { useSession } from './useAuth'

/** Trailer of a film or series: from the Entdecken source (TMDB, in the user's language), else the one already known. */
export function useTrailer(kind: Kind, tmdbId?: string | number, known?: string) {
  const session = useSession()
  const source = discoverSource(session)
  const id = Number(tmdbId)
  const { data } = useQuery({
    queryKey: ['discover-details', kind, id],
    queryFn: () => source!.details(kind, id),
    enabled: !!source && !!id,
    staleTime: 6 * 3_600_000,
  })
  return data?.trailer ?? known
}
