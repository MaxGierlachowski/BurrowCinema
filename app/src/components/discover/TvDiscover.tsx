import { Image } from 'expo-image'
import { LinearGradient } from 'expo-linear-gradient'
import { router } from 'expo-router'
import { Compass, Info, Sparkles, ThumbsDown } from 'lucide-react-native'
import { useSyncExternalStore } from 'react'
import { ScrollView, useWindowDimensions, View } from 'react-native'
import type { Pick } from '@shared/discover/types'
import { formatRating } from '@shared/format'
import { useDiscover } from '@shared/hooks/useDiscover'
import { colors } from '@shared/theme'
import { EmptyState } from '@/components/EmptyState'
import { Screen } from '@/components/Screen'
import { Button } from '@/components/ui/button'
import { Text } from '@/components/ui/text'
import { discoverHref } from '@/lib/routes'
import { TV, tvPageScrollProps } from '@/lib/tv'
import { kindLabel, NoSource, PickRow, useHideWithToast } from './DiscoverFeed'
import { Kicker, ReasonTag } from './parts'
import { t } from '@shared/i18n'

// The focused card, shown big at the top; kept outside React state so moving the focus renders only the top.
let focused: Pick | undefined
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()
const focusPick = (pick: Pick) => {
  clearTimeout(timer)
  timer = setTimeout(() => {
    focused = pick
    listeners.forEach((listener) => listener())
  }, 200)
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function Featured({ hero, ai }: { hero?: Pick; ai: ReturnType<typeof useDiscover>['ai'] }) {
  const { height } = useWindowDimensions()
  const hideWithToast = useHideWithToast()
  const pick = useSyncExternalStore(subscribe, () => focused) ?? hero
  if (!pick) return <View style={{ height: height * 0.5 }} />
  return (
    // While its buttons have the focus the page scrolls all the way up, so title and picture show above them.
    <View style={{ minHeight: height * 0.55 }} scrollSnapOffset={TV.safeY} collapsable={false} className="justify-end gap-3 pb-2">
      {pick.backdrop && (
        <View pointerEvents="none" style={{ position: 'absolute', top: -TV.safeY, right: -TV.safeX, width: '75%', height: height * 0.65 }}>
          <Image source={pick.backdrop} contentFit="cover" transition={300} style={{ position: 'absolute', inset: 0 }} />
          <LinearGradient
            colors={[colors.background, `${colors.background}00`]}
            start={{ x: 0, y: 0 }}
            end={{ x: 0.7, y: 0 }}
            style={{ position: 'absolute', inset: 0 }}
          />
          <LinearGradient colors={[`${colors.background}00`, colors.background]} locations={[0.5, 1]} style={{ position: 'absolute', inset: 0 }} />
        </View>
      )}
      <View className="w-3/5 gap-2">
        <Kicker>{pick === hero ? t('Tipp für dich') : kindLabel(pick)}</Kicker>
        <Text className="text-4xl leading-tight font-bold tracking-tight" numberOfLines={2}>
          {pick.title}
        </Text>
        <Text className="text-base text-foreground/80">{[kindLabel(pick), pick.year, formatRating(pick.rating)].filter(Boolean).join(' · ')}</Text>
        {pick.reason && <ReasonTag reason={pick.reason} large />}
        {!!pick.overview && (
          <Text className="text-sm leading-relaxed text-foreground/75" numberOfLines={2}>
            {pick.overview}
          </Text>
        )}
      </View>
      {hero && (
        <View className="mt-2 flex-row gap-3">
          <Button size="lg" icon={Info} preferredFocus onPress={() => router.push(discoverHref(hero))}>
            {t('Details')}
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
      )}
    </View>
  )
}

/** TV: Entdecken as its own entry in the sidebar, with the focused title big at the top. */
export function TvDiscover() {
  const discover = useDiscover()
  const { ai, rows, hero } = discover
  const error = discover.library.error ?? discover.feed.error ?? (ai.running ? null : ai.error)
  return (
    <Screen>
      <ScrollView {...tvPageScrollProps} contentContainerStyle={{ paddingHorizontal: TV.safeX, paddingTop: TV.safeY, paddingBottom: 320 }}>
        {!discover.source ? (
          <NoSource />
        ) : (
          <>
            <Featured hero={hero} ai={ai} />
            {ai.running && <Text className="mt-4 text-sm text-muted-foreground">{ai.steps.at(-1) ?? t('Suche passende Titel für dich')}</Text>}
            {error && <EmptyState icon={Compass} title={t('Entdecken nicht verfügbar')} text={error.message} />}
            {ai.picks.length > 1 && <PickRow title={t('KI Tipps für dich')} picks={ai.picks.filter((p) => p !== hero)} onFocus={focusPick} />}
            {rows.map((row) => (
              <PickRow key={row.key} title={row.title} picks={row.items.filter((p) => p !== hero)} onFocus={focusPick} />
            ))}
          </>
        )}
      </ScrollView>
    </Screen>
  )
}
