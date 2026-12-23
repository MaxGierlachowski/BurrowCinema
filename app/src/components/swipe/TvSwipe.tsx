import { Image } from 'expo-image'
import { router, useIsFocused } from 'expo-router'
import { ArrowDown, ArrowUp, Eye, Heart, ThumbsDown, ThumbsUp, X, type LucideIcon } from 'lucide-react-native'
import { useEffect, useState } from 'react'
import { StyleSheet, useWindowDimensions, View } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { titleKey, type Pick } from '@shared/discover/types'
import { plural } from '@shared/format'
import { useSwipeDeck } from '@shared/hooks/useSwipe'
import { t } from '@shared/i18n'
import type { Answer } from '@shared/swipe/learn'
import { colors } from '@shared/theme'
import { crewLine, FactChips, ReasonTag } from '@/components/discover/parts'
import { Stamp } from '@/components/draws/SwipeDeck'
import { Poster } from '@/components/PosterCard'
import { Icon } from '@/components/ui/icon'
import { Text } from '@/components/ui/text'
import { discoverHref } from '@/lib/routes'
import { Focusable, FocusGuide, TV, tvScale, useBackHandler, useRemoteKeys, useScreenVisible } from '@/lib/tv'
import { cn } from '@/lib/utils'
import { NoCards, Scores, TASTE_HREF, useCardFacts } from './parts'

const CARD = { width: 640 * tvScale, height: 368 * tvScale }
const LEAVE_MS = 260

function SeenQuestion({ title }: { title: string }) {
  return (
    <View className="flex-1 justify-center gap-3 p-8">
      <View className="flex-row items-center gap-2">
        <Icon as={Eye} size={18} color="primary" />
        <Text className="text-sm font-medium text-primary">{t('Schon gesehen')}</Text>
      </View>
      <Text className="text-3xl leading-tight font-bold tracking-tight" numberOfLines={4}>
        {t`Wie fandest du „${title}“?`}
      </Text>
      <Text className="text-sm leading-relaxed text-foreground/75">
        {t('Deine Antwort zählt für deinen Geschmack. Der Titel kommt nicht wieder und landet nicht in „Will ich sehen“.')}
      </Text>
    </View>
  )
}

function CardFace({ pick, asking }: { pick: Pick; asking: boolean }) {
  const { facts, details } = useCardFacts(pick)
  const crew = crewLine(details)
  return (
    <View className="size-full flex-row overflow-hidden rounded-2xl border border-white/10 bg-card">
      <View className="aspect-[2/3] h-full bg-muted">
        <Poster src={pick.poster} title={pick.title} />
      </View>
      {asking ? (
        <SeenQuestion title={pick.title} />
      ) : (
        <View className="flex-1 justify-center gap-3 p-6">
          {pick.reason && <ReasonTag reason={pick.reason} />}
          <Text className="text-3xl leading-tight font-extrabold tracking-tight" numberOfLines={2}>
            {pick.title}
          </Text>
          <FactChips facts={facts} />
          <Scores pick={pick} />
          {!!pick.overview && (
            <Text className="text-sm leading-relaxed text-foreground/85" numberOfLines={5}>
              {pick.overview}
            </Text>
          )}
          {!!crew && (
            <Text className="text-xs text-muted-foreground" numberOfLines={1}>
              {crew}
            </Text>
          )}
        </View>
      )}
    </View>
  )
}

/** One card; the next one waits smaller behind the top one and keeps its loaded poster when it moves up. */
function DeckCard({ pick, isTop, asking, leaving, onGone }: { pick: Pick; isTop: boolean; asking: boolean; leaving?: 'left' | 'right'; onGone: () => void }) {
  const { width } = useWindowDimensions()
  const x = useSharedValue(0)
  useEffect(() => {
    if (!leaving) return
    x.set(
      withTiming(leaving === 'right' ? width : -width, { duration: LEAVE_MS }, (finished) => {
        if (finished) scheduleOnRN(onGone)
      }),
    )
    // Only the direction starts the flight.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaving])
  const style = useAnimatedStyle(
    () => ({
      zIndex: isTop ? 2 : 1,
      opacity: isTop ? 1 : 0.5,
      transform: [{ translateX: x.get() }, { translateY: isTop ? 0 : 14 * tvScale }, { rotate: `${(x.get() / width) * 14}deg` }, { scale: isTop ? 1 : 0.95 }],
    }),
    [isTop, width],
  )
  return (
    <Animated.View className="absolute inset-0" style={style}>
      <CardFace pick={pick} asking={asking} />
      <Stamp label={t('WILL ICH')} color={colors.like} side="left" x={x} />
      <Stamp label={t('NÖ')} color={colors.destructive} side="right" x={x} />
    </Animated.View>
  )
}

/** The round sign beside the card: what left and right on the remote do. */
function Side({ icon, label, active, accent }: { icon: LucideIcon; label: string; active: boolean; accent?: boolean }) {
  return (
    <View className="w-24 items-center gap-2">
      <View className={cn('size-16 items-center justify-center rounded-full bg-secondary', accent && 'bg-primary', active && 'bg-foreground')}>
        <Icon as={icon} size={28} color={active ? 'background' : accent ? 'primaryForeground' : 'destructive'} />
      </View>
      <Text className="text-center text-sm font-medium">{label}</Text>
    </View>
  )
}

/** A key of the remote and what it does here. */
function KeyHint({ keyName, label }: { keyName: LucideIcon | string; label: string }) {
  return (
    <View className="flex-row items-center gap-2">
      <View className="h-6 min-w-6 items-center justify-center rounded-full border border-foreground/35 px-1">
        {typeof keyName === 'string' ? <Text className="px-1 text-xs font-semibold">{keyName}</Text> : <Icon as={keyName} size={14} />}
      </View>
      <Text className="text-sm text-muted-foreground">{label}</Text>
    </View>
  )
}

/**
 * TV: the arrow keys of the remote answer, so the card keeps the focus all the time. Up asks how a title was that
 * the user has seen; then left and right mean bad and good.
 */
export function TvSwipe() {
  const deck = useSwipeDeck()
  const focused = useIsFocused()
  const visible = useScreenVisible()
  const [asking, setAsking] = useState(false)
  const [leaving, setLeaving] = useState<'left' | 'right'>()
  const [top, next] = deck.cards

  const answerSeen = (answer: Answer) => {
    setAsking(false)
    deck.answer(top, answer)
  }
  useRemoteKeys(
    ({ key, action }) => {
      if (action !== 'up' || leaving) return
      if (key === 'left' || key === 'right') {
        if (asking) answerSeen(key === 'left' ? 'bad' : 'good')
        else setLeaving(key)
      } else if (key === 'up') setAsking(true)
      else if (key === 'down' && !asking && deck.canUndo) deck.undo()
    },
    focused && !!top,
  )
  useBackHandler(() => {
    setAsking(false)
    return true
  }, focused && asking)

  return (
    <View className="flex-1 bg-background" style={{ paddingHorizontal: TV.safeX, paddingVertical: TV.safeY }}>
      {/* Dimmed, not blurred: a blur costs a lot on low end TV GPUs. */}
      {visible && top?.backdrop && <Image source={top.backdrop} contentFit="cover" transition={300} style={[StyleSheet.absoluteFill, { opacity: 0.15 }]} />}
      <View className="flex-row items-baseline justify-between">
        <Text className="text-2xl font-bold tracking-tight">{t('Swipen')}</Text>
        <Text className="text-sm text-muted-foreground">{deck.modelError?.message ?? plural(deck.count, t('Titel bewertet'), t('Titel bewertet'))}</Text>
      </View>
      {top ? (
        <>
          <View className="flex-1 flex-row items-center justify-center gap-2">
            <Side icon={asking ? ThumbsDown : X} label={asking ? t('Nicht gut') : t('Nö')} active={leaving === 'left'} />
            <FocusGuide trapFocusLeft trapFocusRight trapFocusUp trapFocusDown style={{ zIndex: 2 }}>
              <Focusable
                preferredFocus
                focusStyle="none"
                onPress={() => (asking ? answerSeen('seen') : router.push(discoverHref(top)))}
                onLongPress={() => router.push(TASTE_HREF)}
                style={CARD}
              >
                {[next, top].map(
                  (pick) =>
                    pick && (
                      <DeckCard
                        key={titleKey(pick)}
                        pick={pick}
                        isTop={pick === top}
                        asking={asking && pick === top}
                        leaving={pick === top ? leaving : undefined}
                        onGone={() => {
                          setLeaving(undefined)
                          deck.answer(pick, leaving === 'right' ? 'like' : 'nope')
                        }}
                      />
                    ),
                )}
              </Focusable>
            </FocusGuide>
            <Side icon={asking ? ThumbsUp : Heart} label={asking ? t('Gut') : t('Will ich')} active={leaving === 'right'} accent />
          </View>
          <View className="flex-row justify-center gap-6">
            {asking ? (
              <>
                <KeyHint keyName="OK" label={t('Weiß nicht mehr')} />
                <KeyHint keyName={t('Zurück')} label={t('Doch nicht gesehen')} />
              </>
            ) : (
              <>
                <KeyHint keyName={ArrowUp} label={t('Schon gesehen')} />
                {deck.canUndo && <KeyHint keyName={ArrowDown} label={t('Zurücknehmen')} />}
                <KeyHint keyName="OK" label={t('Details')} />
                <KeyHint keyName={t('OK halten')} label={t('Dein Geschmack')} />
              </>
            )}
          </View>
        </>
      ) : (
        <View className="flex-1 justify-center">
          <NoCards deck={deck} />
        </View>
      )}
    </View>
  )
}
