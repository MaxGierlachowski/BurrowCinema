import { Star } from 'lucide-react-native'
import { View } from 'react-native'
import { useRating } from '@shared/hooks/useRating'
import type { BaseItem } from '@shared/jellyfin'
import { MAX_STARS, ratingQuestion, shouldAskRating, STAR_LABEL, starsOf } from '@shared/ratings'
import { colors } from '@shared/theme'
import { Text } from '@/components/ui/text'
import { haptic } from '@/lib/haptics'
import { Focusable } from '@/lib/tv'
import { cn } from '@/lib/utils'
import { t } from '@shared/i18n'

/** Five stars, each a 44 dp target. Tapping the current star again clears the rating. */
export function RatingStars({ stars, onRate }: { stars: number; onRate: (stars: number) => void }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={t('Bewertung')} className="flex-row">
      {Array.from({ length: MAX_STARS }, (_, i) => i + 1).map((n) => (
        <Focusable
          key={n}
          accessibilityRole="radio"
          accessibilityLabel={t`${n} von ${MAX_STARS} Sternen`}
          accessibilityState={{ checked: n === stars }}
          onPress={() => {
            haptic.select()
            onRate(n)
          }}
          className="size-11 items-center justify-center rounded-lg"
        >
          <Star size={28} color={n <= stars ? colors.primary : colors.mutedForeground} fill={n <= stars ? colors.primary : 'transparent'} />
        </Focusable>
      ))}
    </View>
  )
}

/** "Deine Bewertung" for a movie or season; asks after watching when there is no rating yet. */
export function RatingCard({ item }: { item: BaseItem }) {
  const { stars, rate } = useRating(item)
  const ask = shouldAskRating(item) && stars === 0
  return (
    <View className={cn('gap-1 rounded-2xl border bg-card p-4', ask ? 'border-primary/50' : 'border-border')}>
      <Text className="font-semibold">
        {ask ? ratingQuestion(item) : item.Type === 'Season' ? t`Deine Bewertung für ${item.Name}` : t('Deine Bewertung')}
      </Text>
      <View className="flex-row flex-wrap items-center gap-x-3">
        <RatingStars stars={stars} onRate={rate} />
        <Text className="text-sm text-muted-foreground">{STAR_LABEL[stars]}</Text>
      </View>
    </View>
  )
}

/** Small "★ 4" for season cards and lists; nothing when not rated. */
export function StarsBadge({ item }: { item: BaseItem }) {
  const stars = starsOf(item)
  if (!stars) return null
  return (
    <View accessibilityLabel={t`Deine Bewertung: ${stars} von ${MAX_STARS} Sternen`} className="flex-row items-center gap-1">
      <Star size={12} color={colors.primary} fill={colors.primary} />
      <Text className="text-xs font-medium text-primary">{stars}</Text>
    </View>
  )
}
