import { useQuery } from '@tanstack/react-query'
import { Image } from 'expo-image'
import { Check, Search } from 'lucide-react-native'
import { useState } from 'react'
import { ScrollView, View } from 'react-native'
import { useSession } from '@shared/hooks/useAuth'
import { getUsers, userImageUrl } from '@shared/jellyfin'
import { Initials } from '@/components/draws/DrawParts'
import { Icon } from '@/components/ui/icon'
import { Input } from '@/components/ui/input'
import { Text } from '@/components/ui/text'
import { haptic } from '@/lib/haptics'
import { Focusable, tvScale } from '@/lib/tv'
import { cn } from '@/lib/utils'
import { t } from '@shared/i18n'

function Checkbox({ checked }: { checked: boolean }) {
  return (
    <View className={cn('size-6 items-center justify-center rounded-md border border-border', checked && 'border-primary bg-primary')}>
      {checked && <Icon as={Check} color="primaryForeground" size={16} />}
    </View>
  )
}

/** List of the other Jellyfin users with a check per person, for draws and shared folders. Search once it gets long. */
export function UserPicker({ selected, onToggle }: { selected: Record<string, string>; onToggle: (id: string, name: string) => void }) {
  const session = useSession()
  const [search, setSearch] = useState('')
  const users = useQuery({ queryKey: ['users'], queryFn: () => getUsers(session) })
  const all = users.data ?? []
  const visible = all.filter((u) => u.Name.toLowerCase().includes(search.trim().toLowerCase()))

  return (
    <View className="gap-2">
      {all.length > 6 && (
        <View>
          <View className="absolute top-0 bottom-0 left-3 z-10 justify-center" pointerEvents="none">
            <Icon as={Search} color="mutedForeground" size={16} />
          </View>
          <Input value={search} onChangeText={setSearch} placeholder={t('Jellyfin Benutzer suchen')} className="pl-9" autoCorrect={false} />
        </View>
      )}
      <ScrollView
        nestedScrollEnabled
        style={{ maxHeight: 288 }}
        className="rounded-xl border border-border"
        contentContainerClassName="gap-1 p-1"
      >
        {users.isLoading && <Text className="p-3 text-sm text-muted-foreground">{t('Lade Benutzer …')}</Text>}
        {users.isSuccess && visible.length === 0 && <Text className="p-3 text-sm text-muted-foreground">{t('Niemand gefunden.')}</Text>}
        {visible.map((user) => {
          const image = userImageUrl(session, user)
          return (
            <Focusable
              key={user.Id}
              focusStyle="none"
              focusedClassName="bg-accent"
              accessibilityLabel={user.Name}
              accessibilityState={{ checked: user.Id in selected }}
              onPress={() => {
                haptic.select()
                onToggle(user.Id, user.Name)
              }}
              className="flex-row items-center gap-3 rounded-lg px-2 py-2 active:bg-accent"
            >
              {image ? (
                <Image source={image} style={{ width: 32 * tvScale, height: 32 * tvScale, borderRadius: 16 * tvScale }} contentFit="cover" />
              ) : (
                <Initials name={user.Name} />
              )}
              <Text className="flex-1 font-medium">{user.Name}</Text>
              <Checkbox checked={user.Id in selected} />
            </Focusable>
          )
        })}
      </ScrollView>
    </View>
  )
}
