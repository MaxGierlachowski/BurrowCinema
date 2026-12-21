import { router } from 'expo-router'
import { Play, RotateCcw } from 'lucide-react-native'
import { View } from 'react-native'
import { formatRuntime, ticksToMinutes } from '@shared/format'
import type { BaseItem } from '@shared/jellyfin'
import { shouldOfferResume } from '@shared/playback'
import { ProgressBar, progressPercent } from '@/components/media/MediaCard'
import { Button } from '@/components/ui/button'
import { Text } from '@/components/ui/text'
import { features } from '@/lib/features'
import { playHref } from '@/lib/routes'
import { t } from '@shared/i18n'

type Props = {
  item: BaseItem
  mediaSourceId?: string
  /** TV: the play button gets the focus when the screen opens. */
  preferredFocus?: boolean
  /** Shown next to the progress, e.g. "S1:F2" when the button plays an episode of a series page. */
  caption?: string
  /** Picture and sound of the version, e.g. "4K HDR · Deutsch 5.1". */
  summary?: string
}

/** "Abspielen", or "Fortsetzen" plus "Von vorne" with a progress bar when the item was started. */
export function PlayActions({ item, mediaSourceId, preferredFocus, caption, summary }: Props) {
  if (!features.player) return null
  const resume = shouldOfferResume(item)
  const percent = resume ? progressPercent(item) : undefined
  const left = item.RunTimeTicks
    ? formatRuntime(ticksToMinutes(item.RunTimeTicks - (item.UserData?.PlaybackPositionTicks ?? 0)))
    : undefined
  const line = [caption, resume && left && t`Noch ${left}`, summary].filter(Boolean).join(' · ')
  const play = (start: 'resume' | 'beginning') => router.push(playHref(item.Id, { start, mediaSourceId }))

  return (
    <>
      {(percent !== undefined || !!line) && (
        <View className="w-full gap-1.5">
          <Text className="text-xs text-muted-foreground" numberOfLines={1}>
            {line}
          </Text>
          {percent !== undefined && <ProgressBar percent={percent} />}
        </View>
      )}
      <Button size="lg" icon={Play} preferredFocus={preferredFocus} onPress={() => play(resume ? 'resume' : 'beginning')}>
        {resume ? t('Fortsetzen') : t('Abspielen')}
      </Button>
      {resume && (
        <Button size="lg" variant="secondary" icon={RotateCcw} onPress={() => play('beginning')}>
          {t('Von vorne')}
        </Button>
      )}
    </>
  )
}
