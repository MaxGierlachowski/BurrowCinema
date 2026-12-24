import { Bot, Pencil, Trash2 } from 'lucide-react-native'
import { useState, type ReactNode } from 'react'
import { FlatList, View } from 'react-native'
import { getDrawServer } from '@shared/draws'
import { discoverSettings } from '@shared/discover/source'
import { useGenres, useSwipeFilter } from '@shared/hooks/useSwipe'
import { useAnswers, useTaste } from '@shared/hooks/useTaste'
import { t } from '@shared/i18n'
import { genreShares, isLiked, NOTHING_LEARNED, ratedSwipes, swipeTitle, type Answer, type Swipe } from '@shared/swipe/learn'
import { KIND_FILTERS } from '@/components/discover/DiscoverFeed'
import { BackHeader, useScreenPadding } from '@/components/draws/DrawParts'
import { Segmented } from '@/components/media/Segmented'
import { Poster } from '@/components/PosterCard'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Icon } from '@/components/ui/icon'
import { Input } from '@/components/ui/input'
import { Sheet } from '@/components/ui/sheet'
import { Text } from '@/components/ui/text'
import { Focusable, isTV, TV, tvListProps, tvScrollProps } from '@/lib/tv'

const ANSWERS: { value: Answer; label: string }[] = [
  { value: 'like', label: t('Will ich') },
  { value: 'nope', label: t('Nö') },
  { value: 'good', label: t('Gesehen, gut') },
  { value: 'bad', label: t('Gesehen, nicht gut') },
  { value: 'seen', label: t('Gesehen') },
  { value: 'later', label: t('Weiß nicht') },
]

/** What the model has learned, in words; on the phone the user can correct it. */
function TasteText({ text, chips, onSave }: { text: string; chips: ReactNode; onSave: (text: string) => void }) {
  const [draft, setDraft] = useState<string>()
  if (draft !== undefined) {
    return (
      <View className="gap-3">
        <Input value={draft} onChangeText={setDraft} multiline textAlignVertical="top" className="h-40 py-3" />
        <View className="flex-row gap-2">
          <Button
            onPress={() => {
              onSave(draft.trim())
              setDraft(undefined)
            }}
          >
            {t('Speichern')}
          </Button>
          <Button variant="ghost" onPress={() => setDraft(undefined)}>
            {t('Abbrechen')}
          </Button>
        </View>
      </View>
    )
  }
  return (
    <Card className="gap-3 p-4">
      <View className="flex-row items-center gap-2">
        <Icon as={Bot} color="primary" />
        <Text className="font-semibold">{t('So sieht dich die KI')}</Text>
      </View>
      <Text className="leading-relaxed">{text || t('Nach zehn Antworten beschreibt die KI hier deinen Geschmack.')}</Text>
      {chips}
      {!isTV && (
        <Button variant="secondary" icon={Pencil} onPress={() => setDraft(text)}>
          {t('Stimmt nicht ganz? Bearbeiten')}
        </Button>
      )}
    </Card>
  )
}

function SwipeRow({ swipe, onPress }: { swipe: Swipe; onPress: () => void }) {
  return (
    <Focusable onPress={onPress} className="flex-row items-center gap-3 rounded-xl p-2" focusStyle="none" focusedClassName="bg-accent">
      <View className="aspect-[2/3] w-10 overflow-hidden rounded-md bg-muted">
        <Poster src={swipe.poster} title={swipe.title} />
      </View>
      <View className="flex-1">
        <Text className="font-medium" numberOfLines={1}>
          {swipe.title}
        </Text>
        <Text className="text-xs text-muted-foreground">{swipe.year}</Text>
      </View>
      <Badge variant={isLiked(swipe) ? 'default' : 'secondary'} className="self-center">{ANSWERS.find((a) => a.value === swipe.answer)?.label ?? ''}</Badge>
    </Focusable>
  )
}

/** Dein Geschmack: what Swipen shows, what it has learned and every answer, all of it changeable. */
export default function TasteScreen() {
  const padding = useScreenPadding()
  const { swipes, text } = useTaste().data ?? NOTHING_LEARNED
  const genres = useGenres().data?.all ?? []
  const { answer, remove, setText, clear } = useAnswers()
  const [filter, setFilter] = useSwipeFilter()
  const [editing, setEditing] = useState<Swipe>()
  const [clearing, setClearing] = useState(false)

  const shares = genreShares(swipes).flatMap(({ id, percent }) => {
    const name = genres.find((g) => g.id === id)?.name
    return name ? [{ id, label: `${name} ${percent} %` }] : []
  })
  const chips = shares.length > 0 && (
    <View className="flex-row flex-wrap gap-2">
      {shares.map(({ id, label }) => (
        <Badge key={id} variant="secondary">
          {label}
        </Badge>
      ))}
    </View>
  )
  const close = () => setEditing(undefined)

  const header = (
    <View className="gap-6 pb-3">
      <BackHeader title={t('Dein Geschmack')} subtitle={getDrawServer() ? t`Aus ${ratedSwipes(swipes).length} Bewertungen gelernt` : t('Nur auf diesem Gerät gespeichert')} />
      <Segmented value={filter} onChange={setFilter} options={KIND_FILTERS} />
      {discoverSettings().ai ? <TasteText text={text} chips={chips} onSave={setText} /> : chips}
      <Text className="text-lg font-semibold">{swipes.length ? t('Zuletzt bewertet') : t('Noch nichts bewertet')}</Text>
    </View>
  )

  return (
    <View className="flex-1 bg-background">
      <FlatList
        data={swipes}
        keyExtractor={(swipe) => swipe.key}
        ListHeaderComponent={header}
        renderItem={({ item }) => <SwipeRow swipe={item} onPress={() => setEditing(item)} />}
        ListFooterComponent={
          swipes.length || text ? (
            <Button variant="destructive" icon={Trash2} className="mt-6 self-start" onPress={() => setClearing(true)}>
              {t('Alles vergessen')}
            </Button>
          ) : undefined
        }
        {...tvScrollProps}
        {...tvListProps}
        contentContainerStyle={isTV ? { paddingHorizontal: TV.safeX * 2, paddingVertical: TV.safeY } : padding}
      />
      <Sheet open={!!editing} onOpenChange={close} title={editing?.title ?? ''} description={t('Antwort ändern')}>
        <View className="gap-2">
          {ANSWERS.map(({ value, label }) => (
            <Button
              key={value}
              variant={value === editing?.answer ? 'default' : 'secondary'}
              preferredFocus={value === editing?.answer}
              onPress={() => {
                answer(swipeTitle(editing!), value)
                close()
              }}
            >
              {label}
            </Button>
          ))}
          <Button
            variant="destructive"
            icon={Trash2}
            onPress={() => {
              remove(editing!)
              close()
            }}
          >
            {t('Antwort löschen')}
          </Button>
        </View>
      </Sheet>
      <Sheet open={clearing} onOpenChange={setClearing} title={t('Alles vergessen?')} description={t('Alle Antworten und dein Geschmackstext werden gelöscht. Der Ordner „Will ich sehen“ bleibt.')}>
        <View className="gap-2">
          <Button
            variant="destructive"
            icon={Trash2}
            onPress={() => {
              clear()
              setClearing(false)
            }}
          >
            {t('Alles vergessen')}
          </Button>
          <Button variant="secondary" preferredFocus onPress={() => setClearing(false)}>
            {t('Abbrechen')}
          </Button>
        </View>
      </Sheet>
    </View>
  )
}
