import type { BaseItem } from './jellyfin'
import { t } from './i18n'

/**
 * Personal ratings: 1 to 5 stars, stored in Jellyfin as 2 to 10 (UserData.Rating) per user.
 * Movies are rated as a whole, series season by season.
 */
export const MAX_STARS = 5

export const starsOf = (item?: BaseItem) => {
  const rating = item?.UserData?.Rating
  return rating && rating > 0 ? Math.round(rating / 2) : 0
}

export const ratingForStars = (stars: number) => stars * 2

export const STAR_LABEL = [t('Noch nicht bewertet'), t('Schlecht'), t('Geht so'), t('Gut'), t('Sehr gut'), t('Großartig')]

/** Movies and seasons can be rated; a season counts as seen once all its episodes are. */
export const isRateable = (item: BaseItem) => item.Type === 'Movie' || item.Type === 'Season'

/** Seen and not rated yet: worth asking. */
export const shouldAskRating = (item: BaseItem) =>
  isRateable(item) && starsOf(item) === 0 && (item.UserData?.Played || (item.Type === 'Season' && item.UserData?.UnplayedItemCount === 0))

export function ratingQuestion(item: BaseItem) {
  if (item.Type === 'Season') return t`Du hast ${item.Name} gesehen. Wie fandest du sie?`
  return t`Du hast ${item.Name} gesehen. Wie fandest du ihn?`
}
