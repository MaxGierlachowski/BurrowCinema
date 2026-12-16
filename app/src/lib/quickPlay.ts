import { router } from 'expo-router'
import { getNextUp, type Session } from '@shared/jellyfin'
import { itemHref, playHref } from '@/lib/routes'

/**
 * TV convention: Play/Pause on a focused card plays it. A movie or an episode continues where it stopped, a series
 * with its next episode; a series without one opens its page.
 */
/** `type` is Jellyfin's item type. */
export async function quickPlay(session: Session, id: string, type: string) {
  if (type !== 'Series') return router.push(playHref(id))
  const [next] = await getNextUp(session, { seriesId: id, limit: 1 })
  router.push(next ? playHref(next.Id) : itemHref(id))
}
