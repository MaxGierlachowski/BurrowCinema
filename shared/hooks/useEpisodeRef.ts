import { useQuery } from '@tanstack/react-query'
import { getArrSettings } from '../arr'
import { getItem, type BaseItem } from '../jellyfin'
import { useSession } from './useAuth'

/** The Sonarr series (TVDB id) and numbers of a Jellyfin episode, to request it again or pick a version of it. */
export function useEpisodeRef(item: BaseItem | undefined) {
  const session = useSession()
  const seriesId = item?.Type === 'Episode' && getArrSettings().sonarr ? item.SeriesId : undefined
  const { data: series } = useQuery({
    queryKey: ['item', seriesId],
    queryFn: () => getItem(session, seriesId!),
    enabled: !!seriesId,
  })
  const tvdbId = series?.ProviderIds?.Tvdb
  if (!item || !tvdbId || item.ParentIndexNumber === undefined || item.IndexNumber === undefined) return undefined
  return { tvdbId, title: item.SeriesName ?? series.Name, episode: { season: item.ParentIndexNumber, number: item.IndexNumber } }
}
