import { LinearGradient } from 'expo-linear-gradient'
import { router } from 'expo-router'
import { SlidersHorizontal } from 'lucide-react-native'
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { titleKey, type Pick } from '@shared/discover/types'
import { plural } from '@shared/format'
import { useSwipeDeck } from '@shared/hooks/useSwipe'
import { t } from '@shared/i18n'
import { FactChips, ReasonTag } from '@/components/discover/parts'
import { BackHeader, useScreenPadding } from '@/components/draws/DrawParts'
import { SwipeDeck } from '@/components/draws/SwipeDeck'
import { Poster } from '@/components/PosterCard'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/ui/sheet'
import { Text } from '@/components/ui/text'
import { discoverHref } from '@/lib/routes'
import { CardScores, NoCards, SEEN_ANSWERS, TASTE_HREF, useCardFacts } from './parts'

function CardFace({ pick }: { pick: Pick }) {
  const { facts } = useCardFacts(pick)
  return (
    <Pressable onPress={() => router.push(discoverHref(pick))} className="size-full overflow-hidden rounded-2xl border border-white/10 bg-muted">
      <Poster src={pick.poster} title={pick.title} />
      <LinearGradient
        colors={['transparent', 'rgba(0,0,0,0.75)', 'rgba(0,0,0,0.95)']}
        locations={[0, 0.35, 1]}
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 16, paddingBottom: 16, paddingTop: 72, gap: 8 }}
      >
        {pick.reason && <ReasonTag reason={pick.reason} />}
        <Text className="text-2xl leading-tight font-bold text-white" numberOfLines={2}>
          {pick.title}
        </Text>
        <FactChips facts={facts} />
        <CardScores pick={pick} />
        {!!pick.overview && (
          <Text className="text-sm text-white/80" numberOfLines={3}>
            {pick.overview}
          </Text>
        )}
      </LinearGradient>
    </Pressable>
  )
}

export function PhoneSwipe() {
  const padding = useScreenPadding()
  const deck = useSwipeDeck()
  const [asking, setAsking] = useState(false)
  const [top] = deck.cards

  return (
    <View className="flex-1 bg-background" style={padding}>
      <BackHeader title={t('Swipen')} subtitle={plural(deck.count, t('Titel bewertet'), t('Titel bewertet'))}>
        <Button variant="ghost" size="icon" icon={SlidersHorizontal} accessibilityLabel={t('Dein Geschmack')} onPress={() => router.push(TASTE_HREF)} />
      </BackHeader>
      {top ? (
        <SwipeDeck
          items={deck.cards.slice(0, 2).map((pick) => ({ key: titleKey(pick), pick }))}
          renderFace={({ pick }) => <CardFace pick={pick} />}
          onSwipe={({ pick }, like) => deck.answer(pick, like ? 'like' : 'nope')}
          onUndo={deck.undo}
          canUndo={deck.canUndo}
          onSeen={() => setAsking(true)}
          onLater={({ pick }) => deck.answer(pick, 'later')}
        />
      ) : (
        <View className="flex-1 justify-center">
          <NoCards deck={deck} />
        </View>
      )}
      {deck.modelError && (
        <Text className="mt-3 text-center text-xs text-muted-foreground" numberOfLines={1}>
          {deck.modelError.message}
        </Text>
      )}
      <Sheet open={asking && !!top} onOpenChange={setAsking} title={t`Wie fandest du „${top?.title ?? ''}“?`}>
        <View className="gap-2">
          {SEEN_ANSWERS.map(({ answer, label, icon }) => (
            <Button
              key={answer}
              size="lg"
              variant="secondary"
              icon={icon}
              onPress={() => {
                setAsking(false)
                deck.answer(top, answer)
              }}
            >
              {label}
            </Button>
          ))}
        </View>
      </Sheet>
    </View>
  )
}
