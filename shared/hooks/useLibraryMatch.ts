import { useQuery } from '@tanstack/react-query'
import type { ArrKind } from '../arr'
import { getItems } from '../jellyfin'
import { useSession } from './useAuth'

/**
 * The Jellyfin item of a Radarr/Sonarr title (TMDB or TVDB id), looked up by title and matched by id. Until it is
 * there the lookup repeats (every 15 s, or `interval`), so a page waiting for a download gets its play button once
 * Jellyfin has it.
 */
export function useLibraryMatch(kind: ArrKind, externalId: string, title: string | undefined, interval = 15_000) {
  const session = useSession()
  const { data } = useQuery({
    queryKey: ['library-match', kind, externalId],
    queryFn: async () => {
      const { Items } = await getItems(session, { type: kind === 'radarr' ? 'Movie' : 'Series', search: title, limit: 20 })
      return Items.find((i) => i.ProviderIds?.[kind === 'radarr' ? 'Tmdb' : 'Tvdb'] === externalId) ?? null
    },
    enabled: !!title,
    refetchInterval: (query) => (query.state.data ? false : interval),
  })
  return data ?? undefined
}
