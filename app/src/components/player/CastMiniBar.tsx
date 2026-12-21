import { Image } from 'expo-image'
import { router, useSegments } from 'expo-router'
import { Pause, Play } from 'lucide-react-native'
import { ActivityIndicator, Pressable, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useAuth } from '@shared/hooks/useAuth'
import { seriesPosterUrl } from '@shared/jellyfin'
import { colors } from '@shared/theme'
import { Button } from '@/components/ui/button'
import { Text } from '@/components/ui/text'
import { useCastPlayback } from '@/lib/castPlayback'
import { haptic } from '@/lib/haptics'
import { playHref } from '@/lib/routes'
import { episodeCode } from './UpNextCard'
import { t } from '@shared/i18n'

/** Height of the Material bottom navigation (NativeTabs) above the system inset. */
const TAB_BAR = 80

/** Minimized cast controls across the app; tapping opens the full cast screen again. */
export function CastMiniBar() {
  const cast = useCastPlayback()
  const { session } = useAuth()
  const segments = useSegments()
  const insets = useSafeAreaInsets()
  if (!cast?.current || !session || segments[0] === 'player') return null

  const { item } = cast.current
  const poster = seriesPosterUrl(session, item, 120)
  const title = item.Type === 'Episode' ? (item.SeriesName ?? item.Name) : item.Name
  const subtitle = item.Type === 'Episode' ? [episodeCode(item), item.Name].filter(Boolean).join(' · ') : t('Auf Chromecast')
  const progress = cast.duration > 0 ? Math.min(1, cast.position / cast.duration) : 0
  const bottom = (segments[0] === '(tabs)' ? TAB_BAR : 0) + insets.bottom + 8

  return (
    <View className="absolute inset-x-3" style={{ bottom }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t`${title}, Cast Steuerung öffnen`}
        onPress={() => {
          haptic.tap()
          router.push(playHref(item.Id))
        }}
        className="overflow-hidden rounded-2xl border border-border bg-card active:opacity-90"
        style={{ elevation: 8 }}
      >
        <View className="flex-row items-center gap-3 p-2 pr-1">
          <View className="h-14 w-10 overflow-hidden rounded-md bg-muted">
            {poster && <Image source={poster} contentFit="cover" style={{ width: '100%', height: '100%' }} />}
          </View>
          <View className="min-w-0 flex-1">
            <Text className="font-medium" numberOfLines={1}>
              {title}
            </Text>
            <Text className="text-xs text-muted-foreground" numberOfLines={1}>
              {subtitle}
            </Text>
          </View>
          <Button
            variant="ghost"
            size="icon"
            icon={cast.busy ? undefined : cast.paused ? Play : Pause}
            accessibilityLabel={cast.paused ? t('Wiedergabe fortsetzen') : t('Wiedergabe pausieren')}
            onPress={cast.togglePause}
            disabled={!cast.ours}
          >
            {cast.busy && <ActivityIndicator color={colors.foreground} />}
          </Button>
        </View>
        <View className="h-0.5 bg-muted">
          <View className="h-full bg-primary" style={{ width: `${progress * 100}%` }} />
        </View>
      </Pressable>
    </View>
  )
}
