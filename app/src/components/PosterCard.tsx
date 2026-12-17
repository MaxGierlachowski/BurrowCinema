import { FlashList } from '@shopify/flash-list'
import { Image } from 'expo-image'
import { LinearGradient } from 'expo-linear-gradient'
import { router, type Href } from 'expo-router'
import { Star } from 'lucide-react-native'
import { memo, useLayoutEffect, useState, type ReactElement, type ReactNode } from 'react'
import { FlatList, useWindowDimensions, View, type RefreshControlProps, type ScrollViewProps, type ViewStyle } from 'react-native'
import { itemLink, type FolderItem } from '@shared/folders'
import { useSession } from '@shared/hooks/useAuth'
import { colors } from '@shared/theme'
import { haptic } from '@/lib/haptics'
import { quickPlay } from '@/lib/quickPlay'
import { Focusable, FocusFrame, isTV, TV, tvScale, tvListProps, tvPageScrollProps, useArtworkSlot } from '@/lib/tv'
import { cn } from '@/lib/utils'
import { BurrowMark } from './BurrowMark'
import { Skeleton } from './ui/skeleton'
import { Text } from './ui/text'

export function Poster({ src, title, className }: { src?: string; title: string; className?: string }) {
  const [failed, setFailed] = useState(false)
  // Apple TV: the FocusFrame draws the image natively, with the system focus effect.
  const slot = useArtworkSlot()
  const claim = slot?.claim
  useLayoutEffect(() => claim?.(src), [claim, src])
  if (slot && src && !slot.failed) return null
  if (!src || failed || slot?.failed) {
    // No artwork (e.g. a title Jellyfin did not identify): a designed card instead of an empty grey box.
    return (
      <View className={cn('size-full items-center justify-center gap-2 bg-muted p-3', className)}>
        <LinearGradient colors={[`${colors.primary}33`, `${colors.primary}00`]} style={{ position: 'absolute', inset: 0 }} />
        <BurrowMark size={26} color={colors.primary} />
        <Text className="text-center text-xs font-semibold" numberOfLines={4}>
          {title}
        </Text>
      </View>
    )
  }
  return (
    <Image
      source={src}
      recyclingKey={src}
      cachePolicy="memory-disk"
      transition={150}
      contentFit="cover"
      // TV: 16 bit pixels halve the memory of every poster on low end TVs; posters have no transparency.
      decodeFormat={isTV ? 'rgb' : undefined}
      onError={() => setFailed(true)}
      style={{ width: '100%', height: '100%', backgroundColor: colors.muted }}
      accessibilityLabel={title}
    />
  )
}

type CardProps = {
  item: FolderItem
  badge?: ReactNode
  action?: ReactNode
  /** TV: focus this card when the screen opens or comes back (see useFocusMemory). */
  preferredFocus?: boolean
  /** Called before opening the title, e.g. to remember the card for the TV focus. */
  onPress?: () => void
  /** TV: the card got the focus, e.g. to show it in the hero. */
  onFocus?: () => void
}

export const PosterCard = memo(function PosterCard({ item, badge, action, preferredFocus, onPress, onFocus }: CardProps) {
  const session = useSession()
  return (
    <View>
      <Focusable
        accessibilityLabel={[item.title, item.year].filter(Boolean).join(', ')}
        // Radarr and Sonarr results are not in the library yet, so there is nothing to play.
        onPlayPause={
          item.source === 'jellyfin'
            ? () => {
                onPress?.()
                void quickPlay(session, item.id, item.type === 'series' ? 'Series' : 'Movie')
              }
            : undefined
        }
        preferredFocus={preferredFocus}
        focusStyle="none"
        onFocus={onFocus}
        onPress={() => {
          haptic.tap()
          onPress?.()
          router.push(itemLink(item) as Href)
        }}
      >
        {({ focused }) => (
          <>
            <FocusFrame artwork focused={focused} className="aspect-[2/3] border border-border">
              <Poster src={item.poster} title={item.title} />
              {badge && <View className="absolute bottom-1.5 left-1.5">{badge}</View>}
            </FocusFrame>
            <Text
              className={cn('text-sm font-medium', isTV && !focused && 'text-muted-foreground')}
              style={{ marginTop: isTV ? TV.focusRoom - 4 * tvScale : 6 }}
              numberOfLines={1}
            >
              {item.title}
            </Text>
            <View className="flex-row justify-between">
              <Text className="text-xs text-muted-foreground">{item.year ?? ' '}</Text>
              {!!item.rating && (
                <View className="flex-row items-center gap-0.5">
                  <Star size={12} color={colors.primary} fill={colors.primary} />
                  <Text className="text-xs text-muted-foreground">{item.rating.toFixed(1)}</Text>
                </View>
              )}
            </View>
          </>
        )}
      </Focusable>
      {action && <View className="absolute top-1.5 right-1.5">{action}</View>}
    </View>
  )
})

/** Same breakpoints as the web grid: 3 columns on phones, more on tablets. TVs (960 dp wide at 1080p) get smaller posters. */
export function useGridColumns() {
  const { width } = useWindowDimensions()
  if (isTV) return Math.max(6, Math.round(width / (160 * tvScale)))
  return width < 600 ? 3 : width < 900 ? 4 : width < 1200 ? 5 : 6
}

type GridProps<T> = {
  data: readonly T[]
  keyExtractor: (item: T) => string
  renderItem: (item: T) => ReactNode
  ListHeaderComponent?: ReactElement | null
  ListEmptyComponent?: ReactElement | null
  ListFooterComponent?: ReactElement | null
  onEndReached?: () => void
  onEndReachedThreshold?: number
  refreshControl?: ReactElement<RefreshControlProps>
  contentInsetAdjustmentBehavior?: ScrollViewProps['contentInsetAdjustmentBehavior']
  contentContainerStyle?: ViewStyle
}

/**
 * Virtualised poster grid; only visible posters are mounted.
 * TV uses FlatList without clipping, because FlashList recycling loses the D pad focus.
 */
export function PosterGrid<T>({
  renderItem,
  contentContainerStyle,
  ListHeaderComponent,
  ListEmptyComponent,
  ListFooterComponent,
  ...props
}: GridProps<T>) {
  const columns = useGridColumns()
  const { height } = useWindowDimensions()
  // TV: posters keep the safe area at the edges and 20 dp between each other.
  const style = { paddingHorizontal: isTV ? TV.safeX - TV.gap / 2 : 10, ...contentContainerStyle }
  if (isTV) {
    return (
      <FlatList
        numColumns={columns}
        key={columns}
        renderItem={({ item }) => (
          // The focused row lands at a quarter of the screen.
          <View
            scrollSnapOffset={Math.round(height * 0.25)}
            collapsable={false}
            style={{ width: `${100 / columns}%`, paddingHorizontal: TV.gap / 2, paddingTop: TV.focusRoom, paddingBottom: 8 }}
          >
            {renderItem(item)}
          </View>
        )}
        removeClippedSubviews={false}
        {...tvPageScrollProps}
        {...tvListProps}
        initialNumToRender={columns * 3}
        maxToRenderPerBatch={columns * 2}
        contentContainerStyle={{ paddingBottom: height * 0.4, ...style }}
        ListHeaderComponent={ListHeaderComponent ?? undefined}
        ListEmptyComponent={ListEmptyComponent ?? undefined}
        ListFooterComponent={ListFooterComponent ?? undefined}
        {...props}
      />
    )
  }
  return (
    <FlashList
      numColumns={columns}
      key={columns}
      renderItem={({ item }) => <View className="px-1.5 pb-4">{renderItem(item)}</View>}
      contentContainerStyle={style}
      ListHeaderComponent={ListHeaderComponent}
      ListEmptyComponent={ListEmptyComponent}
      ListFooterComponent={ListFooterComponent}
      {...props}
    />
  )
}

export function PosterGridSkeleton({ count = 9 }: { count?: number }) {
  const columns = useGridColumns()
  return (
    <View className="flex-row flex-wrap px-2.5">
      {Array.from({ length: count }, (_, i) => (
        <View key={i} className="px-1.5 pb-4" style={{ width: `${100 / columns}%` }}>
          <Skeleton className="aspect-[2/3] rounded-lg" />
          <Skeleton className="mt-2 h-3 w-3/4" />
        </View>
      ))}
    </View>
  )
}
