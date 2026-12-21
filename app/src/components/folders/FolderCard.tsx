import { router, type Href } from 'expo-router'
import { FolderHeart, Users } from 'lucide-react-native'
import { memo } from 'react'
import { View } from 'react-native'
import { sharingLabel, type Folder, type FolderItem } from '@shared/folders'
import { plural } from '@shared/format'
import { useSession } from '@shared/hooks/useAuth'
import { Poster } from '@/components/PosterCard'
import { Icon } from '@/components/ui/icon'
import { Text } from '@/components/ui/text'
import { haptic } from '@/lib/haptics'
import { Focusable, FocusFrame, isTV, TV, tvScale } from '@/lib/tv'
import { t } from '@shared/i18n'

function Cover({ item }: { item?: FolderItem }) {
  return <View className="flex-1 overflow-hidden">{item && <Poster src={item.poster} title={item.title} />}</View>
}

/** 2x2 collage of the four most recently added posters, like the web folder card. */
function Collage({ items }: { items: FolderItem[] }) {
  const covers = items.slice(-4).reverse()
  if (covers.length === 0) {
    return (
      <View className="flex-1 items-center justify-center">
        <Icon as={FolderHeart} color="mutedForeground" size={40} />
      </View>
    )
  }
  return (
    <View className="flex-1 gap-0.5">
      {[0, 2].map((row) => (
        <View key={row} className="flex-1 flex-row gap-0.5">
          <Cover item={covers[row]} />
          <Cover item={covers[row + 1]} />
        </View>
      ))}
    </View>
  )
}

export const FolderCard = memo(function FolderCard({ folder }: { folder: Folder }) {
  const session = useSession()
  const sharing = sharingLabel(folder, session.userId)
  return (
    <Focusable
      onPress={() => {
        haptic.tap()
        router.push(`/folders/${folder.id}` as Href)
      }}
      accessibilityLabel={folder.name}
      focusStyle="none"
    >
      {({ focused }) => (
        <>
          <FocusFrame focused={focused} radius={12} className="aspect-square border border-border">
            <Collage items={folder.items} />
          </FocusFrame>
          <Text className="font-medium" style={{ marginTop: isTV ? TV.focusRoom - 4 * tvScale : 8 }} numberOfLines={1}>
            {folder.name}
          </Text>
          <Text className="text-xs text-muted-foreground">{plural(folder.items.length, t('Titel'), t('Titel'))}</Text>
          {sharing && (
            <View className="mt-0.5 flex-row items-center gap-1">
              <Icon as={Users} color="primary" size={12} />
              <Text className="flex-1 text-xs text-primary" numberOfLines={1}>
                {sharing}
              </Text>
            </View>
          )}
        </>
      )}
    </Focusable>
  )
})
