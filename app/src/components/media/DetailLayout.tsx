import { Image } from 'expo-image'
import { LinearGradient } from 'expo-linear-gradient'
import { router } from 'expo-router'
import { ArrowLeft } from 'lucide-react-native'
import { useEffect, useState, type ReactElement, type ReactNode } from 'react'
import { FlatList, ScrollView, useWindowDimensions, View } from 'react-native'
import Animated, { Easing, FadeInDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { colors } from '@shared/theme'
import { Poster } from '@/components/PosterCard'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Text } from '@/components/ui/text'
import { isTV, TV, tvListProps, tvScale, tvPageScrollProps, tvScrollProps, useScreenVisible } from '@/lib/tv'
import { useEntering } from '@/lib/useEntering'
import { cn } from '@/lib/utils'
import { t } from '@shared/i18n'

type Props = {
  title: string
  /** Small line above the title, e.g. the series of an episode. */
  kicker?: ReactNode
  backdrop?: string
  poster?: string
  logo?: string
  meta: (string | undefined)[]
  genres?: string[]
  tagline?: string
  overview?: string
  badges?: ReactNode
  scores?: ReactNode
  /** Shown above the actions, e.g. the Radarr/Sonarr status. */
  status?: ReactNode
  actions?: ReactNode
  children?: ReactNode
}

/** Side padding; TVs keep text and buttons out of the overscan area at the screen edges. */
const PAD = isTV ? 'px-12' : 'px-4' // px-12 = TV.safeX

/** Same as the web: 38% of the screen height, at least 14rem. */
function useBackdropHeight() {
  const { height } = useWindowDimensions()
  return Math.max(height * 0.38, 224)
}

/** Back arrow over the backdrop. Not on TV, where the remote's back key does this. */
export function BackButton() {
  const insets = useSafeAreaInsets()
  if (isTV) return null
  return (
    <Button
      variant="secondary"
      size="icon"
      icon={ArrowLeft}
      accessibilityLabel={t('Zurück')}
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      className="absolute left-4 z-10 rounded-full bg-black/40"
      style={{ top: insets.top + 8 }}
    />
  )
}

function Title({ title, logo }: { title: string; logo?: string }) {
  const [failed, setFailed] = useState(false)
  if (logo && !failed) {
    return (
      <Image
        source={logo}
        contentFit="contain"
        contentPosition="left"
        onError={() => setFailed(true)}
        accessibilityLabel={title}
        style={{ height: isTV ? 72 * tvScale : 56, width: '100%' }}
      />
    )
  }
  return <Text className={cn('leading-tight font-bold tracking-tight', isTV ? 'text-4xl' : 'text-2xl')}>{title}</Text>
}

/** The backdrop glides from a slight zoom into place when a title opens (phones). */
function SettleIn({ children, style }: { children: ReactNode; style?: object }) {
  const zoom = useSharedValue(1.08)
  useEffect(() => {
    zoom.value = withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) })
  }, [zoom])
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: zoom.value }] }))
  return <Animated.View style={[style, animated]}>{children}</Animated.View>
}

/** True a moment after mount: secondary sections wait until the page transition is done (TV performance). */
export function useDeferredMount(delay = 300) {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let idle: number | undefined
    const timer = setTimeout(() => {
      idle = requestIdleCallback(() => setReady(true))
    }, delay)
    return () => {
      clearTimeout(timer)
      if (idle !== undefined) cancelIdleCallback(idle)
    }
  }, [delay])
  return ready
}

/**
 * TV detail: the backdrop fills the screen and stays, a left and a bottom scrim carry the text. Title, facts and
 * actions sit on the left; seasons, cast and similar titles scroll up under the keyline once the page is shown.
 */
function TvDetailLayout(props: Props) {
  const { title, kicker, backdrop, logo, meta, genres, overview, badges, scores, status, actions, children } = props
  const { height } = useWindowDimensions()
  const ready = useDeferredMount()
  const visible = useScreenVisible()
  const top = Math.round(height * 0.2)
  const entering = useEntering(FadeInDown.duration(260))

  return (
    <View className="flex-1 bg-background">
      {/* No zoom on TV: scaling a full screen image costs weak TV GPUs every frame of the page transition. */}
      {backdrop && visible && (
        <Image
          source={backdrop}
          contentFit="cover"
          contentPosition="top right"
          priority="high"
          transition={300}
          style={{ position: 'absolute', inset: 0 }}
        />
      )}
      <LinearGradient
        colors={[`${colors.background}f2`, `${colors.background}b3`, `${colors.background}00`]}
        locations={[0, 0.45, 0.8]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={{ position: 'absolute', inset: 0 }}
      />
      <LinearGradient
        colors={[`${colors.background}00`, `${colors.background}cc`, colors.background]}
        locations={[0.35, 0.7, 1]}
        style={{ position: 'absolute', inset: 0 }}
      />
      <ScrollView
        {...tvPageScrollProps}
        snapToItemPadding={Math.round(height * 0.15)}
        contentContainerStyle={{ paddingTop: top, paddingBottom: height * 0.5 }}
      >
        <View className="w-3/5 gap-3 px-12">
          {/* Only the text animates in: views that take the first TV focus must not start invisible. */}
          <Animated.View entering={entering} className="gap-3">
            {kicker}
            <Title title={title} logo={logo} />
            <Text className="text-base text-foreground/80">{meta.filter(Boolean).join(' · ')}</Text>
            {badges && <View className="flex-row flex-wrap gap-1.5">{badges}</View>}
            {scores}
            {!!genres?.length && <Text className="text-sm text-muted-foreground">{genres.join(' · ')}</Text>}
            {overview && (
              <Text className="text-base leading-relaxed text-foreground/85" numberOfLines={4}>
                {overview}
              </Text>
            )}
          </Animated.View>
          {/* Focused buttons scroll only as far as needed to sit above the bottom edge, so the title stays in view. */}
          {status && (
            <View scrollSnapAlign="end" collapsable={false}>
              {status}
            </View>
          )}
        </View>
        {/* The whole width, so the buttons stay in one line: the remote's right key does not reach a second one. */}
        {actions && (
          <View scrollSnapAlign="end" collapsable={false} className="mt-5 flex-row flex-wrap gap-3 px-12">
            {actions}
          </View>
        )}
        {ready && <View className="px-12">{children}</View>}
      </ScrollView>
    </View>
  )
}

export function DetailLayout(props: Props) {
  if (isTV) return <TvDetailLayout {...props} />
  return <PhoneDetailLayout {...props} />
}

function PhoneDetailLayout(props: Props) {
  const { title, kicker, backdrop, poster, logo, meta, genres, tagline, overview, badges, scores, status, actions, children } = props
  const insets = useSafeAreaInsets()
  const height = useBackdropHeight()

  return (
    <View className="flex-1 bg-background">
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
        <View className="overflow-hidden" style={{ height }}>
          {backdrop && (
            <SettleIn style={{ width: '100%', height: '100%' }}>
              <Image
                source={backdrop}
                contentFit="cover"
                contentPosition="top"
                transition={200}
                style={{ width: '100%', height: '100%' }}
              />
            </SettleIn>
          )}
          <LinearGradient
            colors={[`${colors.background}00`, `${colors.background}80`, colors.background]}
            style={{ position: 'absolute', inset: 0 }}
          />
        </View>

        <View className={cn('-mt-28 flex-row gap-x-4', PAD)}>
          <View className="aspect-[2/3] w-28 overflow-hidden rounded-xl border border-white/10 bg-muted">
            <Poster src={poster} title={title} />
          </View>
          <View className="min-w-0 flex-1 gap-2 self-end">
            {kicker}
            <Title title={title} logo={logo} />
            <Text className="text-sm text-muted-foreground">{meta.filter(Boolean).join(' · ')}</Text>
            {badges && <View className="flex-row flex-wrap gap-1.5">{badges}</View>}
          </View>
        </View>

        <View className={cn('mt-6 gap-5', PAD)}>
          {scores}
          {status}
          {actions && <View className="flex-row flex-wrap gap-2">{actions}</View>}
          {!!genres?.length && (
            <View className="flex-row flex-wrap gap-1.5">
              {genres.map((g) => (
                <Badge key={g} variant="outline">
                  {g}
                </Badge>
              ))}
            </View>
          )}
          {tagline && <Text className="text-lg text-foreground/90 italic">{tagline}</Text>}
          {overview && <Text className="leading-relaxed text-muted-foreground">{overview}</Text>}
        </View>

        <View className={PAD}>{children}</View>
      </ScrollView>
      <BackButton />
    </View>
  )
}

export function DetailSkeleton() {
  const height = useBackdropHeight()
  if (isTV) {
    return (
      <View className="flex-1 justify-center gap-4 bg-background px-12">
        <Skeleton className="h-10 w-1/3" />
        <Skeleton className="h-4 w-1/4" />
        <Skeleton className="h-16 w-1/2" />
        <View className="mt-2 flex-row gap-3">
          <Skeleton className="h-12 w-36 rounded-full" />
          <Skeleton className="h-12 w-36 rounded-full" />
        </View>
      </View>
    )
  }
  return (
    <View className="flex-1 bg-background">
      <View style={{ height }}>
        <Skeleton className="size-full rounded-none" />
      </View>
      <View className={cn('-mt-28 flex-row gap-4', PAD)}>
        <Skeleton className="aspect-[2/3] w-28 rounded-xl" />
        <View className="flex-1 gap-3 self-end">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </View>
      </View>
      <BackButton />
    </View>
  )
}

/** Error or not found state of a detail screen, with a way back. */
export function DetailMessage({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets()
  return (
    <View className={cn('flex-1 bg-background', PAD)} style={{ paddingTop: insets.top + 64 }}>
      {children}
      <BackButton />
    </View>
  )
}

type RowProps<T> = {
  title: string
  data: T[]
  itemWidth: number
  keyExtractor: (item: T) => string
  renderItem: (item: T) => ReactElement
  className?: string
  /** TV: where the focused row lands, from the top of the page's scroll view. */
  snapOffset?: number
}

/** Width of the detail backdrops: sharp on a 1080p TV behind the scrims, a third less to decode than 1600. */
export const BACKDROP = 1280

const GAP = isTV ? TV.gap : 12
/** Rows run edge to edge, their content keeps the page padding. */
const ROW_PAD = isTV ? TV.safeX : 16

/**
 * Horizontal list with a heading. On TV the focused card stays at the left keyline and the row slides under it,
 * and the vertical page brings the focused row to its keyline.
 */
export function Row<T>({
  title,
  data,
  itemWidth,
  keyExtractor,
  renderItem,
  className = isTV ? 'mt-6' : 'mt-10',
  snapOffset = TV.keyline,
}: RowProps<T>) {
  return (
    <View className={className} scrollSnapOffset={isTV ? snapOffset : undefined} collapsable={false}>
      <Text className={cn('font-semibold', isTV ? 'text-xl' : 'mb-3 text-lg')}>{title}</Text>
      <FlatList
        horizontal
        data={data}
        keyExtractor={keyExtractor}
        renderItem={({ item }) => (
          <View style={{ width: itemWidth }} scrollSnapAlign={isTV ? 'start' : undefined} collapsable={false}>
            {renderItem(item)}
          </View>
        )}
        showsHorizontalScrollIndicator={false}
        snapToInterval={isTV ? undefined : itemWidth + GAP}
        decelerationRate="fast"
        removeClippedSubviews={false}
        {...tvScrollProps}
        {...tvListProps}
        snapToItemPadding={isTV ? ROW_PAD : undefined}
        style={{ marginHorizontal: -ROW_PAD }}
        // TV: room above and below for the focus scale and ring.
        contentContainerStyle={{
          paddingHorizontal: ROW_PAD,
          paddingVertical: isTV ? TV.focusRoom : 0,
          paddingBottom: isTV ? TV.focusRoom : 8,
          gap: GAP,
        }}
      />
    </View>
  )
}
