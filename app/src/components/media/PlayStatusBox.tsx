import { CalendarClock, CircleCheck, LoaderCircle, TriangleAlert } from 'lucide-react-native'
import { useEffect } from 'react'
import { View } from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import type { BoxAction, PlayBox } from '@shared/playFlow'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Text } from '@/components/ui/text'
import { useEntering } from '@/lib/useEntering'
import { cn } from '@/lib/utils'
import { t } from '@shared/i18n'

const STEPS = [t('Suchen'), t('Bereitstellen'), 'Jellyfin']
// docs/tv-design.md: transform and opacity only, ease out.
const EASE = Easing.bezier(0.2, 0, 0, 1)

/** One part of the track: full when done, the progress (or a calm sweep) while running, empty when ahead. */
function Segment({ fill, running, problem }: { fill: number; running: boolean; problem: boolean }) {
  const scale = useSharedValue(fill)
  const opacity = useSharedValue(1)
  useEffect(() => {
    cancelAnimation(scale)
    cancelAnimation(opacity)
    if (running && fill === 0) {
      // No progress known: sweep across and fade, again and again.
      scale.value = withRepeat(withSequence(withTiming(0.05, { duration: 0 }), withTiming(1, { duration: 1200, easing: EASE })), -1)
      opacity.value = withRepeat(withSequence(withTiming(1, { duration: 0 }), withTiming(0.2, { duration: 1200 })), -1)
    } else {
      scale.value = withTiming(fill, { duration: 600, easing: EASE })
      opacity.value = withTiming(1, { duration: 200 })
    }
  }, [fill, running, scale, opacity])
  const style = useAnimatedStyle(() => ({ transform: [{ scaleX: scale.value }], opacity: opacity.value }))
  return (
    <View className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
      <Animated.View
        style={[{ transformOrigin: 'left' }, style]}
        className={cn('h-full w-full rounded-full', problem ? 'bg-destructive' : 'bg-primary')}
      />
    </View>
  )
}

function Spinner() {
  const turn = useSharedValue(0)
  useEffect(() => {
    turn.value = withRepeat(withTiming(1, { duration: 1000, easing: Easing.linear }), -1)
    return () => cancelAnimation(turn)
  }, [turn])
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 360}deg` }] }))
  return (
    <Animated.View style={style}>
      <Icon as={LoaderCircle} size={16} color="primary" />
    </Animated.View>
  )
}

function StateIcon({ tone }: { tone: PlayBox['tone'] }) {
  return (
    <View
      className={cn(
        'size-7 items-center justify-center rounded-full',
        tone === 'problem' ? 'bg-destructive/15' : tone === 'ready' ? 'bg-emerald-400/15' : 'bg-primary/15',
      )}
    >
      {tone === 'busy' ? (
        <Spinner />
      ) : (
        <Icon
          as={tone === 'problem' ? TriangleAlert : tone === 'ready' ? CircleCheck : CalendarClock}
          size={16}
          color={tone === 'problem' ? 'destructive' : tone === 'ready' ? 'like' : 'primary'}
        />
      )}
    </View>
  )
}

type Props = {
  box: PlayBox
  /** "On Demand · HD-1080p". */
  tag?: string
  release?: string
  onAction?: (action: BoxAction) => void
  actionBusy?: boolean
}

/**
 * Detail page box while Abspielen brings a title into Jellyfin: search → provide → Jellyfin, with the live state of
 * Radarr/Sonarr and one action when something needs the user.
 */
export function PlayStatusBox({ box, tag, release, onAction, actionBusy }: Props) {
  const problem = box.tone === 'problem'
  const boxEntering = useEntering(FadeInDown.duration(220))
  const textEntering = useEntering(FadeIn.duration(220))
  return (
    <Animated.View
      entering={boxEntering}
      accessibilityLiveRegion="polite"
      className={cn(
        'gap-3 rounded-2xl border bg-card/90 p-4',
        problem ? 'border-destructive/40' : box.tone === 'ready' ? 'border-emerald-400/30' : 'border-border',
      )}
    >
      <View className="flex-row items-center gap-3">
        <StateIcon tone={box.tone} />
        {/* A new state fades in instead of jumping. */}
        <Animated.View key={box.title} entering={textEntering} className="min-w-0 flex-1">
          <Text className="font-semibold">{box.title}</Text>
          {box.detail && <Text className="text-sm text-muted-foreground">{box.detail}</Text>}
        </Animated.View>
        {tag && (
          <View className="rounded-full bg-secondary px-2 py-0.5">
            <Text className="text-xs font-medium text-muted-foreground">{tag}</Text>
          </View>
        )}
      </View>
      {box.step !== undefined && (
        <View className="gap-1.5">
          <View className="flex-row gap-1.5">
            {STEPS.map((name, index) => (
              <Segment
                key={name}
                fill={index < box.step! ? 1 : index === box.step ? (box.progress ?? (box.tone === 'problem' ? 1 : 0)) : 0}
                running={index === box.step && box.tone === 'busy'}
                problem={problem && index === box.step}
              />
            ))}
          </View>
          <View className="flex-row gap-1.5">
            {STEPS.map((name, index) => (
              <Text
                key={name}
                className={cn('flex-1 text-xs', index === box.step ? 'font-medium text-foreground' : 'text-muted-foreground')}
              >
                {name}
              </Text>
            ))}
          </View>
        </View>
      )}
      {box.message && (
        <View className="rounded-lg bg-destructive/10 px-3 py-2">
          <Text className="text-xs text-destructive">{box.message}</Text>
        </View>
      )}
      {release && (
        <Text className="text-xs text-muted-foreground" numberOfLines={1}>
          {release}
        </Text>
      )}
      {box.action && box.actionLabel && onAction && (
        <View className="flex-row flex-wrap gap-2">
          <Button size="sm" variant={problem ? 'default' : 'secondary'} loading={actionBusy} onPress={() => onAction(box.action!)}>
            {box.actionLabel}
          </Button>
          {box.secondary && (
            <Button size="sm" variant="secondary" onPress={() => onAction(box.secondary!)}>
              {box.secondaryLabel}
            </Button>
          )}
        </View>
      )}
    </Animated.View>
  )
}
