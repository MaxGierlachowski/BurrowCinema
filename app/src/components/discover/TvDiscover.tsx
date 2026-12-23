import { Image } from 'expo-image'
import { LinearGradient } from 'expo-linear-gradient'
import { router } from 'expo-router'
import { Compass, Info, Layers, Sparkles, ThumbsDown } from 'lucide-react-native'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { FlatList, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import type { Pick } from '@shared/discover/types'
import { useDiscover } from '@shared/hooks/useDiscover'
import { colors } from '@shared/theme'
import { EmptyState } from '@/components/EmptyState'
import { Row } from '@/components/media/DetailLayout'
import { Poster } from '@/components/PosterCard'
import { Screen } from '@/components/Screen'
import { Button } from '@/components/ui/button'
import { Text } from '@/components/ui/text'
import { haptic } from '@/lib/haptics'
import { discoverHref } from '@/lib/routes'
import { CardTitle, Focusable, FocusFrame, TV, tvListProps, tvPageScrollProps, tvScale, tvScrollProps } from '@/lib/tv'
import { NoSource, useHideWithToast } from './DiscoverFeed'
import { crewLine, FactChips, pickFacts, RankCard, RANK_WIDTH, ReasonTag, usePickDetails } from './parts'
import { t } from '@shared/i18n'

const POSTER = 150 * tvScale
const PANEL = 280 * tvScale
/** The info panel opens after this pause, so moving quickly along a row stays calm. */
const PEEK_DELAY = 400

// The focused card tints the page behind the rows; kept outside React state so moving the focus renders only that.
let focused: Pick | undefined
const listeners = new Set<() => void>()
const focusPick = (pick: Pick) => {
  focused = pick
  listeners.forEach((listener) => listener())
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The picture of the focused card, dimmed, behind the rows. No blur: it costs a lot on low end TV GPUs. */
function Ambient() {
  const pick = useSyncExternalStore(subscribe, () => focused)
  if (!pick?.backdrop) return null
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Image source={pick.backdrop} contentFit="cover" transition={300} style={{ position: 'absolute', top: 0, right: 0, width: '70%', height: '60%', opacity: 0.25 }} />
      <LinearGradient colors={[colors.background, `${colors.background}00`]} start={{ x: 0, y: 0 }} end={{ x: 0.6, y: 0 }} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={[`${colors.background}00`, colors.background]} locations={[0, 0.6]} style={StyleSheet.absoluteFill} />
    </View>
  )
}

/** The top of the page: the best pick big, with its facts, story, crew and the buttons. */
function Spotlight({ hero, discover }: { hero?: Pick; discover: ReturnType<typeof useDiscover> }) {
  const { height } = useWindowDimensions()
  const hideWithToast = useHideWithToast()
  const details = usePickDetails(hero).data
  const { ai } = discover
  if (!hero) return <View style={{ height: height * 0.5 }} />
  const crew = crewLine(details)
  return (
    // While its buttons have the focus the page scrolls all the way up, so title and picture show above them.
    <View style={{ minHeight: height * 0.62 }} scrollSnapOffset={TV.safeY} collapsable={false} className="justify-end gap-3 pb-2">
      {hero.backdrop && (
        <View pointerEvents="none" style={{ position: 'absolute', top: -TV.safeY, right: -TV.safeX, width: '80%', height: height * 0.72 }}>
          <Image source={hero.backdrop} contentFit="cover" transition={300} style={StyleSheet.absoluteFill} />
          <LinearGradient colors={[colors.background, `${colors.background}b3`, `${colors.background}00`]} locations={[0, 0.3, 0.75]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
          <LinearGradient colors={[`${colors.background}00`, colors.background]} locations={[0.45, 1]} style={StyleSheet.absoluteFill} />
        </View>
      )}
      <View className="w-3/5 gap-3">
        {hero.reason && <ReasonTag reason={hero.reason} large />}
        <Text className="text-5xl font-extrabold tracking-tight" numberOfLines={2}>
          {hero.title}
        </Text>
        <FactChips facts={pickFacts(hero, discover.genreName(hero.genres[0]), details)} />
        {!!hero.overview && (
          <Text className="text-sm leading-relaxed text-foreground/85" numberOfLines={3}>
            {hero.overview}
          </Text>
        )}
        {!!crew && (
          <Text className="text-xs text-muted-foreground" numberOfLines={1}>
            {crew}
          </Text>
        )}
      </View>
      <View className="mt-2 flex-row gap-3">
        <Button size="lg" icon={Info} preferredFocus onPress={() => router.push(discoverHref(hero))}>
          {t('Details')}
        </Button>
        <Button size="lg" variant="secondary" icon={Layers} onPress={() => router.push('/swipe')}>
          {t('Swipen')}
        </Button>
        <Button size="lg" variant="secondary" icon={ThumbsDown} onPress={() => hideWithToast(hero)}>
          {t('Nicht interessiert')}
        </Button>
        {ai.enabled && (
          <Button size="lg" variant="secondary" icon={Sparkles} loading={ai.running} onPress={() => ai.ask()}>
            {t('Neue KI Vorschläge')}
          </Button>
        )}
      </View>
    </View>
  )
}

/** A wide 16:9 card with the title on the picture, for the first row under the spotlight. */
function BackdropCard({ pick }: { pick: Pick }) {
  return (
    <Focusable focusStyle="none" accessibilityLabel={pick.title} onFocus={() => focusPick(pick)} onPress={() => openPick(pick)}>
      {({ focused }) => (
        <FocusFrame artwork focused={focused} className="aspect-video border border-border">
          <Poster src={pick.backdrop ?? pick.poster} title={pick.title} />
          <LinearGradient colors={['#0000', '#0009']} locations={[0.45, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
          <Text className="absolute bottom-2 left-3 right-3 text-sm font-semibold" numberOfLines={1}>
            {pick.title}
          </Text>
        </FocusFrame>
      )}
    </Focusable>
  )
}

function openPick(pick: Pick) {
  haptic.tap()
  router.push(discoverHref(pick))
}

/** A poster that slides an info panel open to its right once it keeps the focus for a moment. */
function PeekCard({ pick, genre }: { pick: Pick; genre?: string }) {
  const [hasFocus, setHasFocus] = useState(false)
  const [open, setOpen] = useState(false)
  const width = useSharedValue(0)
  useEffect(() => {
    if (!hasFocus) return
    const timer = setTimeout(() => setOpen(true), PEEK_DELAY)
    return () => clearTimeout(timer)
  }, [hasFocus])
  useEffect(() => {
    width.value = withTiming(open ? PANEL : 0, { duration: 220 })
  }, [open, width])
  const panel = useAnimatedStyle(() => ({ width: width.value }))

  return (
    <Focusable
      focusStyle="none"
      accessibilityLabel={[pick.title, pick.year].filter(Boolean).join(', ')}
      onFocus={() => {
        setHasFocus(true)
        focusPick(pick)
      }}
      onBlur={() => {
        setHasFocus(false)
        setOpen(false)
      }}
      onPress={() => openPick(pick)}
    >
      {({ focused }) => (
        <View className="flex-row items-start">
          <View style={{ width: POSTER }}>
            <FocusFrame artwork focused={focused} className="aspect-[2/3] border border-border">
              <Poster src={pick.poster} title={pick.title} />
            </FocusFrame>
            <CardTitle title={pick.title} focused={focused} />
          </View>
          <Animated.View style={[panel, { height: POSTER * 1.5, overflow: 'hidden' }]}>
            <View className="ml-3 flex-1 gap-1.5 rounded-xl bg-card p-4" style={{ width: PANEL - 12 * tvScale }}>
              <Text className="text-xs font-semibold tracking-wider text-primary uppercase" numberOfLines={1}>
                {[pick.kind === 'movie' ? t('Film') : t('Serie'), pick.year, genre].filter(Boolean).join(' · ')}
              </Text>
              <Text className="text-xl leading-tight font-bold tracking-tight" numberOfLines={2}>
                {pick.title}
              </Text>
              {!!pick.rating && <Text className="text-xs text-foreground/80">★ {pick.rating.toFixed(1)}</Text>}
              {pick.reason && <ReasonTag reason={pick.reason} />}
              {!!pick.overview && (
                <Text className="mt-auto text-xs leading-normal text-muted-foreground" numberOfLines={4}>
                  {pick.overview}
                </Text>
              )}
            </View>
          </Animated.View>
        </View>
      )}
    </Focusable>
  )
}

/** A row of posters; items size themselves, so the open panel pushes the next posters to the right. */
function PeekRow({ title, picks, genreName }: { title: string; picks: Pick[]; genreName: (id?: number) => string | undefined }) {
  return (
    <View className="mt-6" scrollSnapOffset={TV.keyline} collapsable={false}>
      <Text className="text-xl font-semibold">{title}</Text>
      <FlatList
        horizontal
        data={picks}
        keyExtractor={(pick) => `${pick.kind}:${pick.id}`}
        renderItem={({ item }) => (
          <View scrollSnapAlign="start" collapsable={false}>
            <PeekCard pick={item} genre={genreName(item.genres[0])} />
          </View>
        )}
        showsHorizontalScrollIndicator={false}
        removeClippedSubviews={false}
        {...tvScrollProps}
        {...tvListProps}
        style={{ marginHorizontal: -TV.focusRoom }}
        contentContainerStyle={{ paddingHorizontal: TV.focusRoom, paddingVertical: TV.focusRoom, gap: TV.gap }}
      />
    </View>
  )
}

/** TV: Entdecken as its own entry in the sidebar, with the best pick as spotlight on top. */
export function TvDiscover() {
  const discover = useDiscover()
  const { ai, rows, hero } = discover
  const error = discover.library.error ?? discover.feed.error ?? (ai.running ? null : ai.error)
  const lists = [
    ...(ai.picks.length > 1 ? [{ key: 'ai', title: t('KI Tipps für dich'), items: ai.picks }] : []),
    ...rows,
  ].map((row) => ({ ...row, items: row.items.filter((p) => p !== hero) }))
  const [first, ...rest] = lists
  return (
    <Screen>
      <Ambient />
      <ScrollView {...tvPageScrollProps} contentContainerStyle={{ paddingHorizontal: TV.safeX, paddingTop: TV.safeY, paddingBottom: 320 }}>
        {!discover.source ? (
          <NoSource />
        ) : (
          <>
            <Spotlight hero={hero} discover={discover} />
            {ai.running && <Text className="mt-4 text-sm text-muted-foreground">{ai.steps.at(-1) ?? t('Suche passende Titel für dich')}</Text>}
            {error && <EmptyState icon={Compass} title={t('Entdecken nicht verfügbar')} text={error.message} />}
            {first && (
              <Row title={first.title} data={first.items} itemWidth={TV.wide} keyExtractor={(p) => `${p.kind}:${p.id}`} renderItem={(p) => <BackdropCard pick={p} />} />
            )}
            {rest.map((row) =>
              row.key === 'trending' ? (
                <Row
                  key={row.key}
                  title={row.title}
                  data={row.items.map((pick, i) => ({ pick, rank: i + 1 }))}
                  itemWidth={RANK_WIDTH}
                  keyExtractor={({ pick }) => `${pick.kind}:${pick.id}`}
                  renderItem={({ pick, rank }) => <RankCard pick={pick} rank={rank} onFocus={() => focusPick(pick)} />}
                />
              ) : (
                <PeekRow key={row.key} title={row.title} picks={row.items} genreName={discover.genreName} />
              ),
            )}
          </>
        )}
      </ScrollView>
    </Screen>
  )
}
