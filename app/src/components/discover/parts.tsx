import { Bot, Flame, Sparkles } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { View } from 'react-native'
import { titleKey, type Pick, type Reason } from '@shared/discover/types'
import type { FolderItem } from '@shared/folders'
import { PosterCard } from '@/components/PosterCard'
import { Icon } from '@/components/ui/icon'
import { Text } from '@/components/ui/text'
import { discoverHref } from '@/lib/routes'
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
