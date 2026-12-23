import { useQuery } from '@tanstack/react-query'
import { Bot, Flame, Sparkles, Star } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { View } from 'react-native'
import { discoverSource } from '@shared/discover/source'
import { titleKey, type Pick, type Reason, type TitleDetails } from '@shared/discover/types'
import type { FolderItem } from '@shared/folders'
import { formatRuntime, plural } from '@shared/format'
import { useSession } from '@shared/hooks/useAuth'
import { colors } from '@shared/theme'
import { PosterCard } from '@/components/PosterCard'
import { Icon } from '@/components/ui/icon'
import { Text } from '@/components/ui/text'
import { discoverHref } from '@/lib/routes'
import { isTV, TV, tvScale } from '@/lib/tv'
import { cn } from '@/lib/utils'
import { t } from '@shared/i18n'

const ICON = { ai: Bot, rule: Sparkles, trend: Flame }

export const pickItem = (pick: Pick): FolderItem => ({
  key: `tmdb:${titleKey(pick)}`,
  source: pick.kind === 'movie' ? 'radarr' : 'sonarr',
  id: String(pick.id),
  type: pick.kind === 'movie' ? 'movie' : 'series',
  title: pick.title,
  year: pick.year,
  rating: pick.rating ? Math.round(pick.rating * 10) / 10 : undefined,
  poster: pick.poster,
})

export function PickCard({ pick, onFocus, preferredFocus }: { pick: Pick; onFocus?: () => void; preferredFocus?: boolean }) {
  return <PosterCard item={pickItem(pick)} href={discoverHref(pick) as string} onFocus={onFocus} preferredFocus={preferredFocus} />
}

export function ReasonTag({ reason, large, className }: { reason: Reason; large?: boolean; className?: string }) {
  return (
    <View className={cn('flex-row items-center gap-1.5', className)}>
      <Icon as={ICON[reason.tone]} size={large ? 16 : 14} color="primary" />
      <Text className={cn('shrink text-foreground/85', large ? 'text-sm' : 'text-xs')} numberOfLines={2}>
        {reason.text}
      </Text>
    </View>
  )
}

/** "Warum für dich" on the title page. */
export function WhyCard({ reason, source }: { reason: Reason; source?: string }) {
  const heading = reason.tone === 'trend' ? t('Warum hier') : t('Warum für dich')
  const origin = { ai: t('KI'), rule: t('Dein Geschmack'), trend: source ?? 'TMDB' }[reason.tone]
  return (
    <View className="gap-2 rounded-2xl border border-primary/40 bg-primary/10 p-4">
      <View className="flex-row items-center justify-between gap-2">
        <View className="flex-row items-center gap-2">
          <Icon as={ICON[reason.tone]} size={18} color="primary" />
          <Text className="font-semibold">{heading}</Text>
        </View>
        <Text className="text-xs text-muted-foreground uppercase">{origin}</Text>
      </View>
      <Text className="text-sm leading-relaxed text-foreground/90">{reason.text}</Text>
    </View>
  )
}

export function Kicker({ children }: { children: ReactNode }) {
  return <Text className="text-xs font-semibold tracking-wider text-primary uppercase">{children}</Text>
}

type Fact = { text: string; tone?: 'solid' | 'outline' | 'rating' }

/** Facts of a title as chips: kind, year, length, age rating, TMDB rating, main genre. */
export function pickFacts(pick: Pick, genre?: string, details?: TitleDetails): Fact[] {
  const length = pick.kind === 'movie' ? formatRuntime(details?.runtime) : details?.seasons && plural(details.seasons, t('Staffel'), t('Staffeln'))
  const age = details?.certification && (/^\d+$/.test(details.certification) ? t`FSK ${details.certification}` : details.certification)
  return [
    { text: pick.kind === 'movie' ? t('Film') : t('Serie'), tone: 'solid' as const },
    { text: pick.year ? String(pick.year) : '' },
    { text: length || '' },
    { text: age || '', tone: 'outline' as const },
    { text: pick.rating ? pick.rating.toFixed(1) : '', tone: 'rating' as const },
    { text: genre ?? '' },
  ].filter((fact) => fact.text)
}

export function FactChip({ text, tone }: Fact) {
  return (
    <View
      className={cn(
        'h-6 flex-row items-center gap-1 rounded-full px-2.5',
        tone === 'solid' ? 'bg-foreground' : tone === 'outline' ? 'border border-foreground/35' : 'bg-foreground/10',
      )}
    >
      {tone === 'rating' && <Star size={12 * tvScale} color={colors.primary} fill={colors.primary} />}
      <Text className={cn('text-xs font-medium', tone === 'solid' && 'text-background')}>{text}</Text>
    </View>
  )
}

export function FactChips({ facts, className }: { facts: Fact[]; className?: string }) {
  return (
    <View className={cn('flex-row flex-wrap gap-1.5', className)}>
      {facts.map((fact) => (
        <FactChip key={fact.text} {...fact} />
      ))}
    </View>
  )
}

/** "Regie … · Mit …" under the spotlight. */
export const crewLine = (details?: TitleDetails) =>
  [details?.director && t`Regie ${details.director}`, details?.cast.length && t`Mit ${details.cast.join(', ')}`].filter(Boolean).join(' · ')

/** Top 10: a big place number with the poster overlapping it. */
export function RankCard({ pick, rank, onFocus }: { pick: Pick; rank: number; onFocus?: () => void }) {
  const font = rank >= 10 ? RANK.font * 0.6 : RANK.font
  return (
    <View className="flex-row items-start">
      <Text
        className="font-black text-foreground/25"
        // Two digits (10) get a smaller number, so every card keeps the same width.
        style={{ fontSize: font, lineHeight: font, width: RANK.number, marginRight: -RANK.overlap, marginTop: RANK.poster * 1.5 - font * 0.82, textAlign: 'right' }}
        numberOfLines={1}
      >
        {rank}
      </Text>
      <View style={{ width: RANK.poster }}>
        <PickCard pick={pick} onFocus={onFocus} />
      </View>
    </View>
  )
}

const RANK_POSTER = isTV ? TV.poster : 112
// The number stays below about 200 px: much larger glyphs crashed the Android emulator's GPU.
export const RANK = { poster: RANK_POSTER, font: 72 * tvScale, number: 52 * tvScale, overlap: RANK_POSTER * 0.06 }
export const RANK_WIDTH = RANK.poster + RANK.number - RANK.overlap

/** The details of a title, shared with its title page. */
export function usePickDetails(pick?: Pick) {
  const session = useSession()
  const source = discoverSource(session)
  return useQuery({
    queryKey: ['discover-details', pick?.kind, pick?.id],
    queryFn: () => source!.details(pick!.kind, pick!.id),
    enabled: !!source && !!pick,
    staleTime: 6 * 3_600_000,
  })
}
