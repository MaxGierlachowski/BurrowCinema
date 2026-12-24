import { router, type Href } from 'expo-router'
import { CloudOff, Eye, PartyPopper, SlidersHorizontal, ThumbsDown, ThumbsUp, Undo2 } from 'lucide-react-native'
import { ActivityIndicator, View } from 'react-native'
import type { Pick } from '@shared/discover/types'
import { useScores } from '@shared/hooks/useScores'
import { useGenres, type useSwipeDeck } from '@shared/hooks/useSwipe'
import { t } from '@shared/i18n'
import type { Answer } from '@shared/swipe/learn'
import { colors } from '@shared/theme'
import { NoSource } from '@/components/discover/DiscoverFeed'
import { pickFacts, usePickDetails } from '@/components/discover/parts'
import { EmptyState } from '@/components/EmptyState'
import { Scores } from '@/components/Scores'
import { Button } from '@/components/ui/button'
import { Text } from '@/components/ui/text'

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

/** Scores of a card; without IMDb and Rotten Tomatoes the TMDB rating every title has. */
export function CardScores({ pick }: { pick: Pick }) {
  const { imdb, tomatoes } = useScores(pick.kind === 'movie' ? pick.id : undefined)
  return <Scores imdb={imdb} tomatoes={tomatoes} tmdb={imdb || tomatoes ? undefined : pick.rating} />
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
