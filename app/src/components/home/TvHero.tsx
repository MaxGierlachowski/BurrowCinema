import { Image } from 'expo-image'
import { LinearGradient } from 'expo-linear-gradient'
import { router } from 'expo-router'
import { Info, Play } from 'lucide-react-native'
import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { formatRating, formatRuntime, ticksToMinutes } from '@shared/format'
import { useSession } from '@shared/hooks/useAuth'
import { backdropUrl, type BaseItem } from '@shared/jellyfin'
import { shouldOfferResume } from '@shared/playback'
import { colors } from '@shared/theme'
import { useLatest, useLibraryViews, useResume, type FocusMemory } from '@/components/home/HomeRows'
import { episodeCode, ProgressBar, progressPercent } from '@/components/media/MediaCard'
import { Button } from '@/components/ui/button'
import { Text } from '@/components/ui/text'
import { feature, useFeatured } from '@/lib/featured'
import { features } from '@/lib/features'
import { itemHref, playHref } from '@/lib/routes'
import { TV, tvScale, useScreenVisible } from '@/lib/tv'
import { t } from '@shared/i18n'

/** The first title to continue, otherwise the newest movie. */
export function useHeroItem(): BaseItem | undefined {
  const resume = useResume()
  const views = useLibraryViews()
  const movies = views.data?.find((view) => view.CollectionType === 'movies')
  // Only fall back once Weiterschauen is known, so the hero does not switch titles while loading.
  const latest = useLatest(resume.isPending || resume.data?.length ? undefined : movies?.Id)
  return resume.data?.[0] ?? latest.data?.[0]
}

/** Backdrop of the featured title, anchored top right and fading into the page; crossfades when it changes. */
export function FeaturedBackdrop({ hero, height }: { hero?: BaseItem; height: number }) {
  const session = useSession()
  const item = useFeatured() ?? hero
  const visible = useScreenVisible()
  const source = visible && item && backdropUrl(session, item, 1280)
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, right: 0, width: '80%', height }}>
      {!!source && (
        <Image
          source={source}
          contentFit="cover"
          contentPosition="top"
          priority="high"
          transition={400}
          style={{ position: 'absolute', inset: 0 }}
        />
      )}
      <LinearGradient
        colors={[colors.background, `${colors.background}cc`, `${colors.background}00`]}
        locations={[0, 0.3, 0.75]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        // Reaches a little past the image, so its first pixel column never shows as a line.
        style={{ position: 'absolute', top: 0, bottom: 0, right: 0, left: -4 }}
      />
      <LinearGradient
        colors={[`${colors.background}00`, `${colors.background}99`, colors.background]}
        locations={[0.45, 0.75, 1]}
        style={{ position: 'absolute', inset: 0 }}
      />
    </View>
  )
}

function metaLine(item: BaseItem) {
  const code = episodeCode(item)
  return [
    code ? `${code} · ${item.Name}` : item.ProductionYear?.toString(),
    formatRuntime(ticksToMinutes(item.RunTimeTicks)),
    item.OfficialRating,
    formatRating(item.CommunityRating),
  ]
    .filter(Boolean)
    .join(' · ')
}

const BUTTONS_H = 64 * tvScale

/**
 * Top of the TV start screen: the featured title (the hero item, or the focused card) with title, facts and two
 * lines of overview, always sitting right above the rows. Play and Details belong to the hero item: they show while
 * they have the focus and lift the text above them; otherwise they fade out but stay reachable with Up.
 */
export function FeaturedInfo({
  hero,
  height,
  preferredFocus,
  focus,
}: {
  hero?: BaseItem
  height: number
  preferredFocus?: boolean
  focus: FocusMemory
}) {
  // Only the hero reads the focused card, so moving the focus does not render the rows again.
  const item = useFeatured() ?? hero
  const [active, setActive] = useState(false)
  const blurTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const onButtonFocus = () => {
    clearTimeout(blurTimer.current)
    setActive(true)
    if (hero) feature(hero, 0)
  }
  // Moving between the two buttons blurs one before the other gets the focus.
  const onButtonBlur = () => {
    blurTimer.current = setTimeout(() => setActive(false), 80)
  }
  const shown = useSharedValue(0)
  useEffect(() => {
    shown.value = withTiming(active ? 1 : 0, { duration: 220 })
  }, [active, shown])
  const buttonsStyle = useAnimatedStyle(() => ({ opacity: shown.value }))
  // The text fades in and rises a little whenever another title is featured, and moves up over the buttons.
  const text = useSharedValue(1)
  useEffect(() => {
    text.value = 0
    text.value = withTiming(1, { duration: 260 })
  }, [item?.Id, text])
  const textStyle = useAnimatedStyle(() => ({
    opacity: text.value,
    transform: [{ translateY: (1 - text.value) * 8 - shown.value * BUTTONS_H }],
  }))
  if (!item) return <View style={{ height }} />

  const percent = progressPercent(item)
  const resume = hero && shouldOfferResume(hero)
  const title = item.Type === 'Episode' ? (item.SeriesName ?? item.Name) : item.Name

  return (
    <View style={{ height }}>
      <Animated.View style={[{ position: 'absolute', left: TV.safeX, bottom: 8, width: '55%', gap: 8 }, textStyle]}>
        <Text className="text-4xl leading-tight font-bold tracking-tight" numberOfLines={2}>
          {title}
        </Text>
        <Text className="text-base text-foreground/80">{metaLine(item)}</Text>
        {!!item.Overview && (
          <Text className="text-sm leading-relaxed text-foreground/75" numberOfLines={2}>
            {item.Overview}
          </Text>
        )}
        {percent !== undefined && <ProgressBar percent={percent} className="mt-1 w-56" />}
      </Animated.View>
      {hero && (
        // Padding so the focused button can grow without being clipped by this animated row.
        <Animated.View
          style={[{ position: 'absolute', left: TV.safeX - 8, bottom: 0, flexDirection: 'row', gap: 12, padding: 8 }, buttonsStyle]}
        >
          {features.player && (
            <Button
              icon={Play}
              preferredFocus={preferredFocus || focus.preferred('hero:play')}
              onFocus={onButtonFocus}
              onBlur={onButtonBlur}
              onPress={() => {
                focus.remember('hero:play')
                router.push(playHref(hero.Id, { start: resume ? 'resume' : 'beginning' }))
              }}
            >
              {resume ? t('Fortsetzen') : t('Abspielen')}
            </Button>
          )}
          <Button
            variant="secondary"
            icon={Info}
            preferredFocus={(preferredFocus && !features.player) || focus.preferred('hero:details')}
            onFocus={onButtonFocus}
            onBlur={onButtonBlur}
            onPress={() => {
              focus.remember('hero:details')
              router.push(itemHref(hero.Id))
            }}
          >
            Details
          </Button>
        </Animated.View>
      )}
    </View>
  )
}
