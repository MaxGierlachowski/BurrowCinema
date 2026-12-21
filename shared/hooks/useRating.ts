import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { setUserRating, type BaseItem } from '../jellyfin'
import { getPlatform } from '../platform'
import { ratingForStars, starsOf } from '../ratings'
import { useSession } from './useAuth'
import { t } from '../i18n'

/** The user's stars for a movie or season, saved to Jellyfin right away. Tapping the same star again clears it. */
export function useRating(item: BaseItem) {
  const session = useSession()
  const client = useQueryClient()
  const [optimistic, setOptimistic] = useState<number>()
  const stars = optimistic ?? starsOf(item)

  const mutation = useMutation({
    mutationFn: (next: number) => setUserRating(session, item.Id, ratingForStars(next)),
    onMutate: (next) => setOptimistic(next),
    onSuccess: (data) => {
      client.setQueryData<BaseItem>(['item', item.Id], (old) => old && { ...old, UserData: { ...old.UserData, ...data } })
    },
    onError: () => getPlatform().notify.error(t('Bewertung konnte nicht gespeichert werden')),
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['item', item.Id] }),
        item.SeriesId ? client.invalidateQueries({ queryKey: ['seasons', item.SeriesId] }) : undefined,
      ])
      setOptimistic(undefined)
    },
  })

  return { stars, rate: (next: number) => mutation.mutate(next === stars ? 0 : next) }
}
