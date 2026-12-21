import { FlashList } from '@shopify/flash-list'
import { FolderHeart, Plus } from 'lucide-react-native'
import { useState } from 'react'
import { FlatList, useWindowDimensions, View } from 'react-native'
import { useFolders } from '@shared/hooks/useFolders'
import { BurrowMark } from '@/components/BurrowMark'
import { EmptyState } from '@/components/EmptyState'
import { FolderCard } from '@/components/folders/FolderCard'
import { NameSheet } from '@/components/folders/NameSheet'
import { PageHeader, Screen } from '@/components/Screen'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { isTV, TV, tvPageScrollProps } from '@/lib/tv'
import { t } from '@shared/i18n'

function useFolderColumns() {
  const { width } = useWindowDimensions()
  return width < 600 ? 2 : 3
}

function FoldersSkeleton({ columns }: { columns: number }) {
  return (
    <View className="flex-row flex-wrap">
      {Array.from({ length: 4 }, (_, i) => (
        <View key={i} className="px-2 pb-4" style={{ width: `${100 / columns}%` }}>
          <Skeleton className="aspect-square rounded-xl" />
        </View>
      ))}
    </View>
  )
}

export default function Folders() {
  const { folders, isLoading, isError, error, refetch, create } = useFolders()
  const [creating, setCreating] = useState(false)
  const columns = useFolderColumns()

  const createButton = (
    <Button size="lg" icon={Plus} onPress={() => setCreating(true)}>
      {t('Neuer Ordner')}
    </Button>
  )

  const header = (
    <View className="px-2">
      <PageHeader title={t('Ordner')} subtitle={t('Eigene Sammlungen, auch mit Titeln, die noch fehlen')}>
        {folders.length > 0 && createButton}
      </PageHeader>
    </View>
  )
  const empty = isLoading ? (
    <FoldersSkeleton columns={columns} />
  ) : isError ? (
    <View className="px-2">
      <EmptyState icon={BurrowMark} title={t('Ordner konnten nicht geladen werden')} text={error?.message}>
        <Button variant="secondary" onPress={() => refetch()}>
          {t('Erneut versuchen')}
        </Button>
      </EmptyState>
    </View>
  ) : (
    <View className="px-2">
      <EmptyState
        icon={FolderHeart}
        title={t('Noch keine Ordner')}
        text={t('Leg einen Ordner an, zum Beispiel „Filmabend“ oder „Watchlist“, und füge Titel über ihre Detailseite hinzu.')}
      >
        {createButton}
      </EmptyState>
    </View>
  )

  return (
    <Screen>
      {isTV ? (
        // TV: FlatList without clipping, FlashList recycling loses the D pad focus (same as PosterGrid).
        <FlatList
          data={isLoading ? [] : folders}
          key={columns}
          numColumns={columns}
          keyExtractor={(folder) => folder.id}
          renderItem={({ item }) => (
            <View style={{ width: `${100 / columns}%`, paddingHorizontal: TV.gap / 2, paddingTop: TV.focusRoom, paddingBottom: 8 }}>
              <FolderCard folder={item} />
            </View>
          )}
          removeClippedSubviews={false}
          {...tvPageScrollProps}
          contentContainerStyle={{ paddingHorizontal: TV.safeX - TV.gap / 2, paddingBottom: 160 }}
          ListHeaderComponent={header}
          ListEmptyComponent={empty}
        />
      ) : (
        <FlashList
          data={isLoading ? [] : folders}
          key={columns}
          numColumns={columns}
          keyExtractor={(folder) => folder.id}
          renderItem={({ item }) => (
            <View className="px-2 pb-4">
              <FolderCard folder={item} />
            </View>
          )}
          contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: 24 }}
          ListHeaderComponent={header}
          ListEmptyComponent={empty}
        />
      )}
      <NameSheet title={t('Neuer Ordner')} confirmLabel={t('Anlegen')} open={creating} onOpenChange={setCreating} onSubmit={(name) => create(name)} />
    </Screen>
  )
}
