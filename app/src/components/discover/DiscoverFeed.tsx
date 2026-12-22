import { router } from 'expo-router'
import { Image } from 'expo-image'
import { LinearGradient } from 'expo-linear-gradient'
import { Compass, Play, Settings, Sparkles, ThumbsDown, WandSparkles } from 'lucide-react-native'
import { useState } from 'react'
import { View } from 'react-native'
import { toast } from 'sonner-native'
import type { Pick } from '@shared/discover/types'
import { formatRating } from '@shared/format'
import { useDiscover, useHidden } from '@shared/hooks/useDiscover'
import { colors } from '@shared/theme'
import { EmptyState } from '@/components/EmptyState'
import { Row } from '@/components/media/DetailLayout'
import { Segmented } from '@/components/media/Segmented'
import { PosterGridSkeleton } from '@/components/PosterCard'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Input } from '@/components/ui/input'
import { Text } from '@/components/ui/text'
import { haptic } from '@/lib/haptics'
import { discoverHref } from '@/lib/routes'
import { isTV, TV } from '@/lib/tv'
import { Kicker, PickCard, ReasonTag } from './parts'
import { t } from '@shared/i18n'

type KindFilter = 'all' | 'movie' | 'tv'
const FILTERS: { value: KindFilter; label: string }[] = [
  { value: 'all', label: t('Alle') },
  { value: 'movie', label: t('Filme') },
  { value: 'tv', label: t('Serien') },
]

export const kindLabel = (pick: Pick) => (pick.kind === 'movie' ? t('Film') : t('Serie'))

export function useHideWithToast() {
  const { hide } = useHidden()
  return (pick: Pick, text = t('Wird nicht mehr vorgeschlagen')) => {
    haptic.tap()
    hide(pick).catch(() => toast.warning(t('Nur auf diesem Gerät gespeichert, Jellyfin Profil nicht erreichbar')))
    toast(text, { description: pick.title })
  }
}

/** Without a source there is nothing to discover; says what to set up. */
export function NoSource() {
  return (
    <EmptyState
      icon={Compass}
      title={t('Entdecken einrichten')}
      text={t('Für neue Filme und Serien braucht die App eine Quelle: einen eigenen TMDB Key, Seerr oder den Burrow Cinema Server mit TMDB Key.')}
    >
      <Button variant="secondary" icon={Settings} onPress={() => router.push('/settings')}>
        {t('Einstellungen öffnen')}
      </Button>
    </EmptyState>
  )
}

function PhoneHero({ pick, onHide }: { pick: Pick; onHide: () => void }) {
  return (
    <View className="mt-6 overflow-hidden rounded-2xl border border-border bg-card">
      {pick.backdrop && (
        <Image source={pick.backdrop} contentFit="cover" transition={200} style={{ position: 'absolute', inset: 0, opacity: 0.55 }} />
      )}
      <LinearGradient colors={[`${colors.card}33`, `${colors.card}ee`]} style={{ position: 'absolute', inset: 0 }} />
      <View className="gap-2 p-4 pt-16">
        <Kicker>{t('Tipp für dich')}</Kicker>
        <Text className="text-2xl font-bold">{pick.title}</Text>
        <Text className="text-xs text-muted-foreground">
          {[kindLabel(pick), pick.year, formatRating(pick.rating)].filter(Boolean).join(' · ')}
        </Text>
        {pick.reason && <ReasonTag reason={pick.reason} />}
        <View className="mt-2 flex-row gap-2">
          <Button size="lg" icon={Play} onPress={() => router.push(discoverHref(pick))}>
            {t('Ansehen')}
          </Button>
          <Button size="icon-lg" variant="secondary" icon={ThumbsDown} accessibilityLabel={t('Nicht interessiert')} onPress={onHide} />
        </View>
      </View>
    </View>
  )
}

/** Stage 3: a wish for the model and what it is doing right now. */
function AiPanel({ ai }: { ai: ReturnType<typeof useDiscover>['ai'] }) {
  const [wish, setWish] = useState('')
  if (!ai.enabled) return null
  return (
    <View className="mt-6 gap-3">
      <Text className="text-sm font-medium">{t('Worauf hast du Lust?')}</Text>
      <View className="flex-row items-center gap-3">
        <View className="flex-1 justify-center">
          <Input
            value={wish}
            onChangeText={setWish}
            placeholder={t('Was Leichtes, unter zwei Stunden')}
            returnKeyType="send"
            onSubmitEditing={() => ai.ask(wish)}
            className="pl-11"
          />
          <View pointerEvents="none" className="absolute left-3.5">
            <Icon as={WandSparkles} color="mutedForeground" />
          </View>
        </View>
        <Button size="icon-lg" icon={Sparkles} loading={ai.running} accessibilityLabel={t('KI fragen')} onPress={() => ai.ask(wish)} />
      </View>
      {ai.running && (
        <View className="gap-2 rounded-2xl border border-border bg-card p-4">
          <Text className="font-semibold">{t('Suche passende Titel für dich')}</Text>
          {ai.steps.map((step, i) => (
            <Text key={i} className="text-sm text-muted-foreground">
              ✓ {step}
            </Text>
          ))}
          <View className="flex-row items-center justify-between">
            <Text className="text-xs text-muted-foreground">{t`Modell: ${ai.model ?? ''}`}</Text>
            <Button variant="ghost" size="sm" onPress={ai.cancel}>
              {t('Abbrechen')}
            </Button>
          </View>
        </View>
      )}
      {ai.error && !ai.running && <Text className="text-sm text-destructive">{ai.error.message}</Text>}
    </View>
  )
}

const ofKind = (filter: KindFilter) => (pick: Pick) => filter === 'all' || pick.kind === filter

/** Phone: Entdecken below the search field of the search tab. */
export function DiscoverFeed() {
  const discover = useDiscover()
  const hideWithToast = useHideWithToast()
  const [filter, setFilter] = useState<KindFilter>('all')
  if (!discover.source) return <NoSource />

  const aiPicks = discover.ai.picks.filter(ofKind(filter))
  const rows = discover.rows.map((row) => ({ ...row, items: row.items.filter(ofKind(filter)) })).filter((row) => row.items.length >= 3)
  const hero = aiPicks[0] ?? rows[0]?.items[0]
  const loading = discover.library.isLoading || discover.feed.isLoading
  const error = discover.library.error ?? discover.feed.error

  return (
    <View>
      <Segmented value={filter} onChange={setFilter} options={FILTERS} className="mt-4" />
      <AiPanel ai={discover.ai} />
      {loading && (
        <View className="-mx-4 mt-6">
          <PosterGridSkeleton count={6} />
        </View>
      )}
      {error && (
        <View className="mt-8">
          <EmptyState icon={Compass} title={t('Entdecken nicht verfügbar')} text={error.message}>
            <Button variant="secondary" onPress={() => discover.feed.refetch()}>
              {t('Erneut versuchen')}
            </Button>
          </EmptyState>
        </View>
      )}
      {hero && <PhoneHero pick={hero} onHide={() => hideWithToast(hero)} />}
      {aiPicks.length > 1 && <PickRow title={discover.ai.wish ? t`Für „${discover.ai.wish}“` : t('KI Tipps für dich')} picks={aiPicks.slice(1)} />}
      {rows.map((row) => (
        <PickRow key={row.key} title={row.title} picks={row.items.filter((p) => p !== hero)} />
      ))}
      {!loading && !error && (
        <Text className="mt-8 text-xs text-muted-foreground">
          {t`Quelle: ${discover.source.label}`}
          {discover.personal ? '' : ` · ${t('Bewerte Titel oder schau sie, dann werden die Vorschläge persönlich.')}`}
        </Text>
      )}
    </View>
  )
}

export function PickRow({ title, picks, onFocus }: { title: string; picks: Pick[]; onFocus?: (pick: Pick) => void }) {
  return (
    <Row
      title={title}
      className={isTV ? 'mt-6' : 'mt-8'}
      data={picks}
      itemWidth={isTV ? TV.poster : 112}
      keyExtractor={(pick) => `${pick.kind}:${pick.id}`}
      renderItem={(pick) => <PickCard pick={pick} onFocus={onFocus && (() => onFocus(pick))} />}
    />
  )
}

