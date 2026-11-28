import { Image } from 'expo-image'
import { LinearGradient } from 'expo-linear-gradient'
import { router } from 'expo-router'
import { ArrowLeft } from 'lucide-react-native'
import { useState, type ReactElement, type ReactNode } from 'react'
import { FlatList, ScrollView, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { colors } from '@shared/theme'
import { Poster } from '@/components/PosterCard'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Text } from '@/components/ui/text'
import { isTV } from '@/lib/tv'
import { cn } from '@/lib/utils'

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
  /** Shown above the actions, e.g. the Radarr/Sonarr status. */
  status?: ReactNode
  actions?: ReactNode
  children?: ReactNode
}

/** Side padding; TVs keep text and buttons out of the overscan area at the screen edges. */
const PAD = isTV ? 'px-12' : 'px-4'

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
      accessibilityLabel="Zurück"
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
        style={{ height: 56, width: '100%' }}
      />
    )
  }
  return <Text className="text-2xl leading-tight font-bold tracking-tight">{title}</Text>
}

export function DetailLayout(props: Props) {
  const { title, kicker, backdrop, poster, logo, meta, genres, tagline, overview, badges, status, actions, children } = props
  const insets = useSafeAreaInsets()
  const height = useBackdropHeight()

  return (
    <View className="flex-1 bg-background">
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
        <View className="overflow-hidden" style={{ height }}>
          {backdrop && <Image source={backdrop} contentFit="cover" contentPosition="top" transition={200} style={{ width: '100%', height: '100%' }} />}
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
}

const GAP = 12

/** Horizontal, snapping list with a heading, like the web Row. */
export function Row<T>({ title, data, itemWidth, keyExtractor, renderItem, className = 'mt-10' }: RowProps<T>) {
  return (
    <View className={className}>
      <Text className="mb-3 text-lg font-semibold">{title}</Text>
      <FlatList
        horizontal
        data={data}
        keyExtractor={keyExtractor}
        renderItem={({ item }) => <View style={{ width: itemWidth }}>{renderItem(item)}</View>}
        showsHorizontalScrollIndicator={false}
        snapToInterval={isTV ? undefined : itemWidth + GAP}
        decelerationRate="fast"
        removeClippedSubviews={false}
        style={{ marginHorizontal: -16 }}
        // TV: room for the focus ring and zoom.
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: isTV ? 8 : 0, paddingBottom: isTV ? 12 : 8, gap: GAP }}
      />
    </View>
  )
}
