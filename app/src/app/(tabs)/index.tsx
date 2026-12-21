import { router } from 'expo-router'
import { Settings } from 'lucide-react-native'
import { useState } from 'react'
import type { ItemType } from '@shared/jellyfin'
import { HomeRows } from '@/components/home/HomeRows'
import { TvHome } from '@/components/home/TvHome'
import { LibraryGrid } from '@/components/media/LibraryGrid'
import { Screen } from '@/components/Screen'
import { Button } from '@/components/ui/button'
import { isTV, useFocusMemory } from '@/lib/tv'
import { t } from '@shared/i18n'

/** Phone: home rows above the full library grid. */
function PhoneHome() {
  const [type, setType] = useState<ItemType>('Movie')
  const focus = useFocusMemory('home')
  return (
    <Screen>
      <LibraryGrid
        title={t('Bibliothek')}
        type={type}
        onTypeChange={setType}
        rows={<HomeRows focus={focus} />}
        headerAction={
          <Button variant="ghost" size="icon" icon={Settings} accessibilityLabel={t('Einstellungen')} onPress={() => router.push('/settings')} />
        }
      />
    </Screen>
  )
}

export default function Home() {
  return isTV ? <TvHome /> : <PhoneHome />
}
