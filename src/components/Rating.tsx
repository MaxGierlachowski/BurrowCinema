import { Star } from 'lucide-react'
import { useRating } from '@shared/hooks/useRating'
import type { BaseItem } from '@shared/jellyfin'
import { MAX_STARS, ratingQuestion, shouldAskRating, STAR_LABEL } from '@shared/ratings'
import { cn } from '@/lib/utils'

/** Five stars. Clicking the current star again clears the rating. */
export function RatingStars({ stars, onRate, small }: { stars: number; onRate: (stars: number) => void; small?: boolean }) {
  return (
    <div role="radiogroup" aria-label="Bewertung" className="flex">
      {Array.from({ length: MAX_STARS }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={n === stars}
          aria-label={`${n} von ${MAX_STARS} Sternen`}
          onClick={() => onRate(n)}
          className={cn('grid place-items-center rounded-md transition hover:scale-110', small ? 'size-5.5' : 'size-11')}
        >
          <Star className={cn(small ? 'size-4' : 'size-7', n <= stars ? 'fill-primary text-primary' : 'text-muted-foreground')} />
        </button>
      ))}
    </div>
  )
}

/** "Deine Bewertung" for a movie; asks after watching when there is no rating yet. */
export function RatingCard({ item }: { item: BaseItem }) {
  const { stars, rate } = useRating(item)
  const ask = shouldAskRating(item) && stars === 0
  return (
    <div className={cn('space-y-1 rounded-2xl border bg-card p-4', ask ? 'border-primary/50' : 'border-border')}>
      <p className="font-semibold">{ask ? ratingQuestion(item) : 'Deine Bewertung'}</p>
      <div className="flex flex-wrap items-center gap-x-3">
        <RatingStars stars={stars} onRate={rate} />
        <span className="text-sm text-muted-foreground">{STAR_LABEL[stars]}</span>
      </div>
    </div>
  )
}

/** Compact stars under a season card. */
export function SeasonRating({ season }: { season: BaseItem }) {
  const { stars, rate } = useRating(season)
  return <RatingStars stars={stars} onRate={rate} small />
}
