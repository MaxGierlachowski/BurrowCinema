/**
 * Everything TV specific goes through this file, nothing else imports TV APIs from react-native.
 * Implementation for react-native-tvos; with plain React Native only this file changes.
 */
import { useIsFocused } from 'expo-router'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactElement,
  type ReactNode,
  type Ref,
} from 'react'
import {
  AppState,
  BackHandler,
  Platform,
  Pressable,
  StyleSheet,
  TVFocusGuideView,
  useTVEventHandler,
  View,
  type PressableProps,
  type StyleProp,
  type TVRemoteEvent,
  type ViewStyle,
} from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { withUniwind } from 'uniwind'
import { colors } from '@shared/theme'
import { Text } from '@/components/ui/text'
import { cn } from '@/lib/utils'
import { TvArtworkView, TvMarqueeLabelView } from '../../modules/tv-artwork'

/**
 * Android: one APK for phone and TV, decided at runtime from the UI mode (also true on Fire TV).
 * Apple: the build is Apple TV only (config-tv `isTV`), so this is always true there.
 */
export const isTV = Platform.isTV

/** Apple TV: native tvOS navigation (sidebar) and player instead of the Android TV sidebar and controls. */
export const isAppleTV = isTV && Platform.OS === 'ios'

/**
 * Apple TV lays out on 1920 × 1080 points, Android TV on 960 × 540 dp, so every size is twice as large on Apple TV
 * (react-native-tvos issue 57). Tailwind sizes double through rem (metro.config.js); other numbers multiply by this.
 */
export const tvScale = isAppleTV ? 2 : 1

/** TV layout and focus tokens (dp on the 960 × 540 canvas, times tvScale), see docs/tv-design.md. */
export const TV = {
  /** Content distance to the screen edges (overscan); backgrounds bleed. */
  safeX: 48 * tvScale,
  safeY: 27 * tvScale,
  /** Collapsed sidebar rail. */
  rail: 72 * tvScale,
  gap: 20 * tvScale,
  /** Card widths in rows: 2:3 poster, 16:9 landscape (continue watching, episodes), round person. */
  poster: 124 * tvScale,
  wide: 228 * tvScale,
  person: 80 * tvScale,
  /** Room every row and grid keeps around cards for the focus scale and ring. */
  focusRoom: 16 * tvScale,
  ring: 3 * tvScale,
  ringGap: 4 * tvScale,
  cardScale: 1.08,
  buttonScale: 1.05,
  /** Where the focused row of a page lands, from the top of the scroll view. */
  keyline: 40 * tvScale,
} as const

const CARD_PARALLAX = { enabled: false } as const

const FOCUS_TIMING = { duration: 160, easing: Easing.bezier(0.2, 0, 0, 1) }

/** Press feedback: a quick dip, then a soft spring that overshoots once (the small wobble). */
function bounce(press: SharedValue<number>) {
  press.value = withSequence(withTiming(1, { duration: 80 }), withSpring(0, { damping: 8, stiffness: 260, mass: 0.6 }))
}
const PRESS_DIP = 0.06

/** Native TV scroll that moves the focused item to its keyline marker (scrollSnapAlign or scrollSnapOffset). */
export const tvScrollProps = isTV
  ? ({ snapToAlignment: 'item', scrollAnimationDuration: 280, scrollAnimationEasing: 'ease-out' } as const)
  : {}

/**
 * Vertical pages: snapping like tvScrollProps. No fading edge: on Android 10 it copies the screen behind it
 * (Skia saveBehind, glCopyTexSubImage2D), and that copy crashes the Mali driver of Sony Bravia TVs.
 */
export const tvPageScrollProps = tvScrollProps

/**
 * Lists on TV keep about two screens of cards mounted instead of the default ten in each direction, and render
 * new ones in small batches: much less memory for posters and less work per D pad press on low end TVs.
 */
export const tvListProps = isTV
  ? ({ windowSize: 5, initialNumToRender: 8, maxToRenderPerBatch: 6, updateCellsBatchingPeriod: 60 } as const)
  : {}

/** 0 → 1 while focused, animated on the UI thread. */
function useFocusProgress(focused: boolean) {
  const progress = useSharedValue(0)
  useEffect(() => {
    progress.value = withTiming(focused ? 1 : 0, FOCUS_TIMING)
  }, [focused, progress])
  return progress
}

/** Cream ring with air around the element, faded in with the focus. */
function FocusRing({ progress, radius }: { progress: SharedValue<number>; radius: number }) {
  const style = useAnimatedStyle(() => ({ opacity: progress.value }))
  const inset = -(TV.ring + TV.ringGap)
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        {
          top: inset,
          left: inset,
          right: inset,
          bottom: inset,
          borderWidth: TV.ring,
          borderColor: colors.foreground,
          borderRadius: radius - inset,
        },
        style,
      ]}
    />
  )
}

/**
 * Artwork of a card: scales up and gets the ring while the card is focused (TV). The card's text stays below,
 * outside the frame, so the ring never touches it.
 */
/** Apple TV: a Poster inside a FocusFrame hands its image to the frame, which draws it natively. */
type ArtworkSlot = { claim: (src: string | undefined) => void; failed: boolean }
const ArtworkSlotContext = createContext<ArtworkSlot | null>(null)

/** The FocusFrame around a Poster on Apple TV; null elsewhere. */
export function useArtworkSlot() {
  return useContext(ArtworkSlotContext)
}

/**
 * Apple TV: the system focus effect instead of scale and ring. tvOS lifts the artwork, tilts it with the touch
 * surface and draws its highlight while the card has the focus; overlays float with it (modules/tv-artwork).
 */
function AppleTvFocusFrame({ radius, className, children }: { radius: number; className?: string; children: ReactNode }) {
  const [artwork, setArtwork] = useState<string>()
  const [failed, setFailed] = useState(false)
  const claim = useCallback((src: string | undefined) => {
    setArtwork(src)
    setFailed(false)
  }, [])
  const slot = useMemo(() => ({ claim, failed }), [claim, failed])
  return (
    <View className={cn('bg-muted', className)} style={{ borderRadius: radius }}>
      <TvArtworkView
        source={failed ? undefined : artwork}
        cornerRadius={radius}
        onError={() => setFailed(true)}
        style={StyleSheet.absoluteFill}
      >
        <ArtworkSlotContext.Provider value={slot}>{children}</ArtworkSlotContext.Provider>
      </TvArtworkView>
    </View>
  )
}

/** Apple TV: Tailwind's text-sm (0.875rem, line 1.25rem) at the Apple TV rem of 32; the app's font (global.css). */
const CARD_TITLE = { fontFamily: 'Geist', fontSize: 28, lineHeight: 40 } as const

/**
 * A card's title under its image: one line, bright while the card has the focus. Apple TV scrolls a title that does
 * not fit while its card has the focus, as Apple's apps do (modules/tv-artwork).
 */
export function CardTitle({ title, focused }: { title: string; focused: boolean }) {
  const marginTop = isTV ? TV.focusRoom - 4 * tvScale : 6
  if (isAppleTV) {
    return (
      <TvMarqueeLabelView
        text={title}
        color={focused ? colors.foreground : colors.mutedForeground}
        fontFamily={CARD_TITLE.fontFamily}
        fontSize={CARD_TITLE.fontSize}
        style={{ marginTop, height: CARD_TITLE.lineHeight }}
      />
    )
  }
  return (
    <Text className={cn('text-sm font-medium', isTV && !focused && 'text-muted-foreground')} style={{ marginTop }} numberOfLines={1}>
      {title}
    </Text>
  )
}

export function FocusFrame({
  focused,
  artwork = false,
  radius = 10,
  className,
  children,
}: {
  focused: boolean
  /** The Poster inside is the card's image: on Apple TV the frame draws it with the system focus effect. */
  artwork?: boolean
  radius?: number
  className?: string
  children: ReactNode
}) {
  if (isAppleTV && artwork) {
    return (
      <AppleTvFocusFrame radius={radius} className={className}>
        {children}
      </AppleTvFocusFrame>
    )
  }
  return (
    <ScaledFocusFrame focused={focused} radius={radius} className={className}>
      {children}
    </ScaledFocusFrame>
  )
}

/** Android TV and phones: the card scales and gets a ring while focused (docs/tv-design.md). */
function ScaledFocusFrame({
  focused,
  radius,
  className,
  children,
}: {
  focused: boolean
  radius: number
  className?: string
  children: ReactNode
}) {
  const progress = useFocusProgress(focused)
  const scale = useAnimatedStyle(() => ({ transform: [{ scale: 1 + (TV.cardScale - 1) * progress.value }] }))
  return (
    <Animated.View style={[{ borderRadius: radius }, isTV && scale]}>
      <View className={cn('overflow-hidden bg-muted', className)} style={{ borderRadius: radius }}>
        {children}
      </View>
      {isTV && <FocusRing progress={progress} radius={radius} />}
    </Animated.View>
  )
}

/** Instance of a View or Pressable, for refs and FocusGuide destinations (View is a function component in RN 0.88 types). */
export type ViewRef = ComponentRef<typeof View>

export type RemoteKey =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'select'
  | 'playPause'
  | 'play'
  | 'pause'
  | 'rewind'
  | 'fastForward'
  | 'next'
  | 'previous'
  | 'menu'
  | 'info'

/** Android TV sends keys on release ('up'). A held key sends 'long' once while held and 'up' when released. */
export type RemoteEvent = { key: RemoteKey; action: 'down' | 'up' | 'long' }

const KEYS = new Set<string>([
  'up',
  'down',
  'left',
  'right',
  'select',
  'playPause',
  'play',
  'pause',
  'rewind',
  'fastForward',
  'next',
  'previous',
  'menu',
  'info',
])

function toRemoteEvent(evt: TVRemoteEvent): RemoteEvent | undefined {
  const isLong = evt.eventType.startsWith('long')
  const name = isLong ? evt.eventType[4].toLowerCase() + evt.eventType.slice(5) : evt.eventType
  if (!KEYS.has(name)) return undefined // focus, blur and keys we do not use
  const released = String(evt.eventKeyAction) === '1'
  return { key: name as RemoteKey, action: released ? 'up' : isLong ? 'long' : 'down' }
}

/** Remote control and media keys. The handler may change on every render. */
export function useRemoteKeys(handler: (e: RemoteEvent) => void, enabled = true) {
  const latest = useRef(handler)
  useEffect(() => {
    latest.current = handler
  })
  const listener = useCallback(
    (evt: TVRemoteEvent) => {
      const event = enabled ? toRemoteEvent(evt) : undefined
      if (event) latest.current(event)
    },
    [enabled],
  )
  useTVEventHandler(listener)
}

/** Hardware back (and the TV remote's back key). Return true when the press was handled. */
export function useBackHandler(handler: () => boolean, enabled = true) {
  const latest = useRef(handler)
  useEffect(() => {
    latest.current = handler
  })
  useEffect(() => {
    if (!enabled) return
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => latest.current())
    return () => subscription.remove()
  }, [enabled])
}

export type FocusableProps = Omit<PressableProps, 'children' | 'style'> & {
  /** Gets the focus when the screen opens (hasTVPreferredFocus). Use once per pushed screen. */
  preferredFocus?: boolean
  className?: string
  /** Extra classes while focused (TV only). */
  focusedClassName?: string
  /**
   * How focus shows on TV: 'ring' scales slightly and draws a ring with air around it, 'lift' only scales
   * (the element changes its own colours, like buttons), 'none' leaves it to the children (cards with FocusFrame).
   */
  focusStyle?: 'ring' | 'lift' | 'none'
  /** Corner radius of the ring, matching the element. */
  ringRadius?: number
  /** TV: the remote's Play/Pause (or Play) key while this element has the focus, e.g. to play a card. */
  onPlayPause?: () => void
  style?: StyleProp<ViewStyle>
  children: ReactNode | ((state: { focused: boolean }) => ReactNode)
}

const AnimatedPressable = withUniwind(Animated.createAnimatedComponent(Pressable))

/** Listens only while mounted, so of all cards just the focused one has a listener. */
function PlayPauseKey({ onPress }: { onPress: () => void }) {
  useRemoteKeys(({ key, action }) => {
    if (action === 'up' && (key === 'playPause' || key === 'play')) onPress()
  })
  return null
}

/** Pressable that shows focus on TV (see focusStyle) and behaves like a normal Pressable on phones. */
export function Focusable({
  preferredFocus,
  className,
  focusedClassName,
  focusStyle = 'ring',
  ringRadius = 12,
  style,
  children,
  onFocus,
  onBlur,
  onPress,
  onPlayPause,
  ref,
  accessibilityRole = 'button',
  ...props
}: FocusableProps & { ref?: Ref<ViewRef> }): ReactElement {
  const [focused, setFocused] = useState(false)
  const showFocus = isTV && focused
  const progress = useFocusProgress(showFocus)
  const press = useSharedValue(0)
  const scale = isTV && focusStyle !== 'none' ? TV.buttonScale : 1
  const lift = useAnimatedStyle(() => ({ transform: [{ scale: (1 + (scale - 1) * progress.value) * (1 - PRESS_DIP * press.value) }] }))
  return (
    <AnimatedPressable
      ref={ref}
      accessibilityRole={accessibilityRole}
      hasTVPreferredFocus={isTV && preferredFocus}
      // Apple TV cards: the artwork tilts with the system effect (FocusFrame), not the whole card as well.
      tvParallaxProperties={isAppleTV && focusStyle === 'none' ? CARD_PARALLAX : undefined}
      onFocus={(e) => {
        setFocused(true)
        onFocus?.(e)
      }}
      onBlur={(e) => {
        setFocused(false)
        onBlur?.(e)
      }}
      onPress={
        onPress &&
        ((e) => {
          bounce(press)
          onPress(e)
        })
      }
      className={cn(!isTV && 'active:opacity-80', className, showFocus && focusedClassName)}
      style={[style, lift]}
      {...props}
    >
      {typeof children === 'function' ? children({ focused: showFocus }) : children}
      {isTV && focusStyle === 'ring' && <FocusRing progress={progress} radius={ringRadius} />}
      {showFocus && onPlayPause && <PlayPauseKey onPress={onPlayPause} />}
    </AnimatedPressable>
  )
}

const FocusGuideView = withUniwind(TVFocusGuideView)

/** Steers focus between areas that are not aligned (TVFocusGuideView); a plain View on phones. */
export function FocusGuide({
  children,
  className,
  style,
  autoFocus,
  trapFocusLeft,
  trapFocusRight,
  trapFocusUp,
  trapFocusDown,
  destinations,
}: {
  children: ReactNode
  className?: string
  style?: StyleProp<ViewStyle>
  autoFocus?: boolean
  trapFocusLeft?: boolean
  trapFocusRight?: boolean
  trapFocusUp?: boolean
  trapFocusDown?: boolean
  destinations?: (ViewRef | null)[]
}): ReactElement {
  if (!isTV) {
    return (
      <View className={className} style={style}>
        {children}
      </View>
    )
  }
  return (
    <FocusGuideView
      className={className}
      style={style}
      autoFocus={autoFocus}
      trapFocusLeft={trapFocusLeft}
      trapFocusRight={trapFocusRight}
      trapFocusUp={trapFocusUp}
      trapFocusDown={trapFocusDown}
      destinations={destinations?.filter((d) => d !== null)}
    >
      {children}
    </FocusGuideView>
  )
}

/**
 * TV: turns false a moment after another screen covered this one (after its transition), so the big images of
 * screens further down the stack free their memory. True again as soon as the screen is shown. Always true on phones.
 */
export function useScreenVisible() {
  const focused = useIsFocused()
  const [hidden, setHidden] = useState(false)
  useEffect(() => {
    if (focused || !isTV) return
    const timer = setTimeout(() => setHidden(true), 600)
    return () => {
      clearTimeout(timer)
      setHidden(false)
    }
  }, [focused])
  return focused || !hidden
}

const lastChosen = new Map<string, string>()

/**
 * Remembers the last chosen card per screen. When the screen is focused again (back navigation),
 * preferred(key) turns true for that card, which moves the TV focus back to it.
 */
export function useFocusMemory(screenKey: string) {
  const screenFocused = useIsFocused()
  const preferred = useCallback(
    (itemKey: string) => isTV && screenFocused && lastChosen.get(screenKey) === itemKey,
    [screenKey, screenFocused],
  )
  const remember = useCallback((itemKey: string) => void lastChosen.set(screenKey, itemKey), [screenKey])
  return { preferred, remember }
}

/**
 * For buttons that open another app: call leave() on press. Back in this app, `returned` turns true, which as
 * preferredFocus moves the TV focus back to the button; Android otherwise drops it somewhere on the page.
 */
export function useFocusOnReturn() {
  const [away, setAway] = useState(false)
  const [returned, setReturned] = useState(false)
  useEffect(() => {
    if (!away) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return
      // Android places its own focus first.
      timer = setTimeout(() => {
        setAway(false)
        setReturned(true)
      }, 300)
    })
    return () => {
      clearTimeout(timer)
      subscription.remove()
    }
  }, [away])
  const leave = () => {
    setReturned(false)
    setAway(true)
  }
  return { returned, leave }
}
