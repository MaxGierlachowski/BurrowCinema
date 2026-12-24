import { LinearGradient } from 'expo-linear-gradient'
import { CircleQuestionMark, Eye, Heart, Undo2, X } from 'lucide-react-native'
import { useImperativeHandle, useRef, type ReactNode, type Ref } from 'react'
import { useWindowDimensions, View } from 'react-native'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets'
import type { DrawItem } from '@shared/draws'
import { colors } from '@shared/theme'
import { Poster } from '@/components/PosterCard'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Text } from '@/components/ui/text'
import { haptic } from '@/lib/haptics'
import { cn } from '@/lib/utils'
import { t } from '@shared/i18n'

const THRESHOLD = 100
const FLING_VELOCITY = 900
const LEAVE_MS = 220
/** Height of everything else on the detail screen: header, progress, buttons and gaps. */
const RESERVED = 214

type Props<T extends { key: string }> = {
  items: T[]
  renderFace: (item: T) => ReactNode
  onSwipe: (item: T, like: boolean) => void
  onUndo: () => void
  canUndo: boolean
  /** Swipen: a third answer next to yes and no. */
  onSeen?: () => void
  /** Swipen: cannot say yet; also a swipe down. */
  onLater?: (item: T) => void
}

type Direction = 'left' | 'right' | 'down'
type CardHandle = { fly: (to: Direction) => void }

/** 0 at rest, 1 at the swipe threshold. */
const progress = (distance: number) => {
  'worklet'
  return interpolate(distance, [0, THRESHOLD], [0, 1], Extrapolation.CLAMP)
}

/** Out here on purpose: inside a worklet the React Compiler moves it out without its 'worklet'. */
const flung = (velocity: number, way: number) => {
  'worklet'
  return Math.abs(velocity) > FLING_VELOCITY && Math.sign(velocity) === Math.sign(way)
}

// Plain JS functions, called from the UI thread with scheduleOnRN.
const feedback = (to: Direction) => (to === 'right' ? haptic.success() : haptic.tap())
const crossed = () => haptic.select()

/** The face of an Auslosung card. */
export function DrawCardFace({ item }: { item: DrawItem }) {
  const meta = [item.year, item.type === 'series' ? t('Serie') : t('Film'), item.rating && `★ ${item.rating.toFixed(1)}`].filter(Boolean).join(' · ')
  return (
    <View className="size-full overflow-hidden rounded-2xl border border-white/10 bg-muted">
      <Poster src={item.poster} title={item.title} />
      <LinearGradient
        colors={['transparent', 'rgba(0,0,0,0.5)', 'rgba(0,0,0,0.9)']}
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 16, paddingBottom: 16, paddingTop: 64 }}
      >
        <Text className="text-xl leading-tight font-bold text-white">{item.title}</Text>
        <View className="mt-1 flex-row items-center gap-2">
          <Text className="text-sm text-white/75">{meta}</Text>
          {item.source !== 'jellyfin' && (
            <Badge variant="secondary" className="bg-white/15">
              {t('Nicht geladen')}
            </Badge>
          )}
        </View>
      </LinearGradient>
    </View>
  )
}

const STAMP_PLACE = {
  left: { left: 20, transform: [{ rotate: '-12deg' }] },
  right: { right: 20, transform: [{ rotate: '12deg' }] },
  center: { alignSelf: 'center' },
} as const

/** "WILL ICH", "NÖ" or "WEISS NICHT"; fades in with the drag distance in its direction. */
export function Stamp({ label, color, side, distance }: { label: string; color: string; side: keyof typeof STAMP_PLACE; distance: SharedValue<number> }) {
  const direction = side === 'right' ? -1 : 1
  const style = useAnimatedStyle(() => ({ opacity: progress(distance.get() * direction) }))
  return (
    <Animated.View
      pointerEvents="none"
      className="absolute top-6 rounded-lg border-2 px-3 py-1"
      style={[{ borderColor: color }, STAMP_PLACE[side], style]}
    >
      <Text className="text-lg font-bold tracking-wide" style={{ color }}>
        {label}
      </Text>
    </Animated.View>
  )
}

type DeckCardProps = {
  children: ReactNode
  isTop: boolean
  screenWidth: number
  drag: SharedValue<number>
  /** Down is a direction too. */
  canLater: boolean
  onDecide: (to: Direction) => void
  ref?: Ref<CardHandle>
}

/**
 * One card of the deck. The same instance moves from second place to the top, so its poster stays loaded.
 * On top, its position lives in shared values and the pan callbacks are worklets: dragging runs entirely
 * on the UI thread, only the decision goes back to JS with scheduleOnRN. Behind, it grows with the drag.
 */
function DeckCard({ children, isTop, screenWidth, drag, canLater, onDecide, ref }: DeckCardProps) {
  const x = useSharedValue(0)
  const y = useSharedValue(0)
  const pastThreshold = useSharedValue(false)
  const leaving = useSharedValue(false)
  /** How far the card is dragged down rather than to a side. */
  const down = useDerivedValue(() => (canLater ? Math.max(0, y.get() - Math.abs(x.get())) : 0))

  useAnimatedReaction(
    () => Math.max(Math.abs(x.get()), down.get()),
    (value) => {
      if (isTop) drag.set(value)
    },
    [isTop],
  )

  const fly = (to: Direction) => {
    'worklet'
    if (leaving.get()) return
    leaving.set(true)
    scheduleOnRN(feedback, to)
    const done = (finished?: boolean) => {
      'worklet'
      if (finished) scheduleOnRN(onDecide, to)
    }
    if (to === 'down') {
      y.set(withTiming(screenWidth * 2.5, { duration: LEAVE_MS }, done))
    } else {
      y.set(withTiming(y.get() + 40, { duration: LEAVE_MS }))
      x.set(withTiming((to === 'right' ? 1 : -1) * screenWidth * 1.5, { duration: LEAVE_MS }, done))
    }
  }

  /** Where the card goes when it is let go here; undefined: back to the middle. */
  const direction = (dx: number, dy: number, vx = 0, vy = 0): Direction | undefined => {
    'worklet'
    if (canLater && dy > Math.abs(dx)) return dy > THRESHOLD || flung(vy, dy) ? 'down' : undefined
    if (Math.abs(dx) > THRESHOLD || flung(vx, dx)) return dx > 0 ? 'right' : 'left'
  }

  // The buttons below the deck trigger the same animation.
  useImperativeHandle(ref, () => ({ fly: (to: Direction) => scheduleOnUI(fly, to) }))

  const pan = usePanGesture({
    enabled: isTop,
    // Horizontal drags move the card, vertical ones still scroll the screen; in Swipen down is an answer.
    activeOffsetX: [-10, 10],
    activeOffsetY: canLater ? 10 : undefined,
    onUpdate: (e) => {
      'worklet'
      if (leaving.get()) return
      x.set(e.translationX)
      y.set(e.translationY)
      const past = !!direction(e.translationX, e.translationY)
      if (past !== pastThreshold.get()) {
        pastThreshold.set(past)
        if (past) scheduleOnRN(crossed)
      }
    },
    onDeactivate: (e) => {
      'worklet'
      pastThreshold.set(false)
      if (leaving.get()) return
      const to = direction(e.translationX, e.translationY, e.velocityX, e.velocityY)
      if (to) {
        fly(to)
      } else {
        x.set(withSpring(0))
        y.set(withSpring(0))
      }
    },
  })

  const style = useAnimatedStyle(() => {
    if (isTop) {
      return { zIndex: 2, opacity: 1, transform: [{ translateX: x.get() }, { translateY: y.get() }, { rotate: `${x.get() / 18}deg` }, { scale: 1 }] }
    }
    const p = progress(drag.get())
    return { zIndex: 1, opacity: 0.6 + p * 0.4, transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: '0deg' }, { scale: 0.95 + p * 0.05 }] }
  }, [isTop])

  return (
    <GestureDetector gesture={pan}>
      <Animated.View className="absolute inset-0" style={style}>
        {children}
        {isTop && <Stamp label={t('WILL ICH')} color={colors.like} side="left" distance={x} />}
        {isTop && <Stamp label={t('NÖ')} color={colors.destructive} side="right" distance={x} />}
        {isTop && canLater && <Stamp label={t('WEISS NICHT')} color={colors.foreground} side="center" distance={down} />}
      </Animated.View>
    </GestureDetector>
  )
}

/** A button below the deck, with its name when there are more than three. */
function Action({ label, children }: { label?: string; children: ReactNode }) {
  if (!label) return children
  return (
    <View className="w-16 items-center gap-1">
      <View className="h-14 justify-center">{children}</View>
      <Text className="text-xs text-muted-foreground">{label}</Text>
    </View>
  )
}

/** Whatever is left of the screen after header, progress and buttons, at the 2:3 poster ratio. */
function useCardSize(reserved: number) {
  const { width, height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const available = Math.max(288, height - insets.top - insets.bottom - reserved)
  const cardWidth = Math.min(width - 32, 384, (available * 2) / 3)
  return { width: cardWidth, height: (cardWidth * 3) / 2, screenWidth: width }
}

export function SwipeDeck<T extends { key: string }>({ items, renderFace, onSwipe, onUndo, canUndo, onSeen, onLater }: Props<T>) {
  const size = useCardSize(onSeen ? RESERVED + 20 : RESERVED)
  const drag = useSharedValue(0)
  const card = useRef<CardHandle>(null)
  const [top, next] = items

  return (
    <View className="items-center gap-4">
      <View style={{ width: size.width, height: size.height }}>
        {[next, top].map(
          (item) =>
            item && (
              <DeckCard
                key={item.key}
                ref={item === top ? card : undefined}
                isTop={item === top}
                screenWidth={size.screenWidth}
                drag={drag}
                canLater={!!onLater}
                onDecide={(to) => (to === 'down' ? onLater?.(item) : onSwipe(item, to === 'right'))}
              >
                {renderFace(item)}
              </DeckCard>
            ),
        )}
      </View>

      <View className={cn('flex-row items-center', onSeen ? 'gap-0.5' : 'gap-5')}>
        <Action label={onSeen && t('Nö')}>
          <Button size="icon-lg" variant="secondary" haptics={false} accessibilityLabel={t('Gerade nicht')} onPress={() => card.current?.fly('left')}>
            <Icon as={X} color="destructive" size={26} />
          </Button>
        </Action>
        <Action label={onSeen && t('Zurück')}>
          <Button size="icon" variant="ghost" icon={Undo2} accessibilityLabel={t('Rückgängig')} disabled={!canUndo} onPress={onUndo} className="rounded-full" />
        </Action>
        {onLater && (
          <Action label={t('Weiß nicht')}>
            <Button size="icon" variant="ghost" icon={CircleQuestionMark} haptics={false} accessibilityLabel={t('Weiß nicht')} onPress={() => card.current?.fly('down')} className="rounded-full" />
          </Action>
        )}
        {onSeen && (
          <Action label={t('Gesehen')}>
            <Button size="icon" variant="ghost" icon={Eye} accessibilityLabel={t('Schon gesehen')} onPress={onSeen} className="rounded-full" />
          </Action>
        )}
        <Action label={onSeen && t('Will ich')}>
          <Button size="icon-lg" haptics={false} accessibilityLabel={t('Will ich sehen')} onPress={() => card.current?.fly('right')}>
            <Icon as={Heart} color="primaryForeground" fill={colors.primaryForeground} size={26} />
          </Button>
        </Action>
      </View>
    </View>
  )
}
