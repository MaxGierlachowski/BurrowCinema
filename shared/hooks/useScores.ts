import { useQuery } from '@tanstack/react-query'
import { getArrSettings, movieScores } from '../arr'

/**
 * IMDb (0 to 10) and Rotten Tomatoes (percent). Films ask Radarr by TMDB id. `critics` is Jellyfin's CriticRating,
 * which is the Rotten Tomatoes score, for films and for some series.
 */
export function useScores(tmdbId?: string | number, critics?: number) {
  const { data } = useQuery({
    queryKey: ['scores', String(tmdbId)],
    queryFn: () => movieScores(Number(tmdbId)),
    enabled: !!tmdbId && !!getArrSettings().radarr,
    staleTime: 24 * 3_600_000,
  })
  return { imdb: data?.imdb, tomatoes: data?.tomatoes ?? critics }
}
