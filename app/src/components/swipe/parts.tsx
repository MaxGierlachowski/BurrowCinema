import { router, type Href } from 'expo-router'
import { CloudOff, Eye, PartyPopper, SlidersHorizontal, Star, ThumbsDown, ThumbsUp, Undo2 } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { ActivityIndicator, View } from 'react-native'
import Svg, { Ellipse, Path } from 'react-native-svg'
import type { Pick } from '@shared/discover/types'
import { useGenres, useScores, type useSwipeDeck } from '@shared/hooks/useSwipe'
import { t } from '@shared/i18n'
import type { Answer } from '@shared/swipe/learn'
import { colors } from '@shared/theme'
import { NoSource } from '@/components/discover/DiscoverFeed'
import { pickFacts, usePickDetails } from '@/components/discover/parts'
import { EmptyState } from '@/components/EmptyState'
import { Button } from '@/components/ui/button'
import { Text } from '@/components/ui/text'
import { tvScale } from '@/lib/tv'

export const TASTE_HREF = '/swipe/taste' as Href

/** The answers to "Wie fandest du …?" for a title the user has seen. */
export const SEEN_ANSWERS: { answer: Answer; label: string; icon: typeof Eye }[] = [
  { answer: 'good', label: t('Gut'), icon: ThumbsUp },
  { answer: 'bad', label: t('Nicht gut'), icon: ThumbsDown },
  { answer: 'seen', label: t('Weiß nicht mehr'), icon: Eye },
]

/** Facts of a card without the TMDB rating, which stands with the other scores. */
export function useCardFacts(pick: Pick) {
  const details = usePickDetails(pick).data
  const genre = useGenres().data?.all.find((g) => g.id === pick.genres[0])?.name
  return { details, facts: pickFacts({ ...pick, rating: undefined }, genre, details) }
}

function Tomato() {
  return (
    <Svg width={20 * tvScale} height={20 * tvScale} viewBox="0 0 24 24">
      <Ellipse cx={12} cy={14} rx={9.5} ry={8.5} fill={colors.destructive} />
      <Path d="M12 7 7 4.5 10.5 4 12 1.5 13.5 4 17 4.5Z" fill={colors.like} />
    </Svg>
  )
}

function ImdbMark() {
  return (
    <View className="rounded bg-primary px-1 py-0.5">
      <Text className="text-xs leading-tight font-black text-primary-foreground">IMDb</Text>
    </View>
  )
}

function ScoreBadge({ mark, value, label }: { mark: ReactNode; value: string; label?: string }) {
  return (
    <View className="flex-row items-center gap-1.5">
      {mark}
      <Text className="text-lg font-bold">{value}</Text>
      {label && <Text className="text-xs text-foreground/65">{label}</Text>}
    </View>
  )
}

export function Scores({ pick }: { pick: Pick }) {
  const { imdb, tomatoes, tmdb } = useScores(pick)
  return (
    <View className="flex-row flex-wrap items-center gap-x-5">
      {!!imdb && <ScoreBadge mark={<ImdbMark />} value={imdb.toFixed(1)} />}
      {!!tomatoes && <ScoreBadge mark={<Tomato />} value={`${Math.round(tomatoes)} %`} label="Rotten Tomatoes" />}
      {!!tmdb && <ScoreBadge mark={<Star size={18 * tvScale} color={colors.primary} fill={colors.primary} />} value={tmdb.toFixed(1)} label="TMDB" />}
    </View>
  )
}

/** Instead of the cards: no source, still searching, an error, or nothing left. */
export function NoCards({ deck }: { deck: ReturnType<typeof useSwipeDeck> }) {
  if (!deck.source) return <NoSource />
  if (deck.searching) {
    return (
      <View className="items-center gap-3 py-12">
        <ActivityIndicator size="large" color={colors.primary} />
        <Text className="font-medium">{t('Suche passende Titel für dich')}</Text>
        {deck.step && <Text className="text-sm text-muted-foreground">{deck.step}</Text>}
      </View>
    )
  }
  return (
    <EmptyState
      icon={deck.error ? CloudOff : PartyPopper}
      title={deck.error ? t('Keine Vorschläge geladen') : t('Gerade nichts Neues')}
      text={deck.error?.message ?? t('Zu deiner Auswahl gibt es keine weiteren Titel.')}
    >
      <Button preferredFocus onPress={deck.retry}>
        {t('Erneut suchen')}
      </Button>
      <Button variant="secondary" icon={SlidersHorizontal} onPress={() => router.push(TASTE_HREF)}>
        {t('Dein Geschmack')}
      </Button>
      {deck.canUndo && (
        <Button variant="ghost" icon={Undo2} onPress={deck.undo}>
          {t('Letzten Swipe zurücknehmen')}
        </Button>
      )}
    </EmptyState>
  )
}
