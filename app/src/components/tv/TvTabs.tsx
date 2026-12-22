import { router, useIsFocused, usePathname } from 'expo-router'
import { TabList, TabSlot, TabTrigger, Tabs } from 'expo-router/ui'
import { Compass, Download, Film, FolderHeart, House, Search, Settings, Tv } from 'lucide-react-native'
import { useRef } from 'react'
import { toast } from 'sonner-native'
import { libraryHref } from '@/lib/routes'
import { useBackHandler } from '@/lib/tv'
import { SidebarItem, SidebarLogo, SidebarPanel, SidebarProvider, sidebarStyle } from './TvSidebar'
import { t } from '@shared/i18n'

const EXIT_WINDOW_MS = 2000

/** Back on TV: from another tab to Start; on Start a second press within 2 s leaves the app. */
function useTvBack() {
  const pathname = usePathname()
  const screenFocused = useIsFocused()
  const lastPress = useRef(0)
  useBackHandler(() => {
    if (pathname !== '/') {
      router.navigate('/')
      return true
    }
    if (Date.now() - lastPress.current < EXIT_WINDOW_MS) return false // system default: leave the app
    lastPress.current = Date.now()
    toast(t('Zum Beenden erneut Zurück drücken'), { duration: EXIT_WINDOW_MS })
    return true
  }, screenFocused)
}

/**
 * TV navigation: headless tabs with a focusable sidebar on the left. Auslosung is not on TV,
 * Filme, Serien and Einstellungen open screens on the stack.
 */
export function TvTabs() {
  useTvBack()
  return (
    <SidebarProvider>
      <Tabs style={{ flex: 1, flexDirection: 'row' }}>
        <TabList style={sidebarStyle}>
          <SidebarPanel />
          <SidebarLogo />
          <TabTrigger name="index" href="/" asChild>
            <SidebarItem icon={House} label="Start" index={0} />
          </TabTrigger>
          <TabTrigger name="search" href="/search" asChild>
            <SidebarItem icon={Search} label={t('Suche')} index={1} />
          </TabTrigger>
          <TabTrigger name="discover" href="/discover" asChild>
            <SidebarItem icon={Compass} label={t('Entdecken')} index={2} />
          </TabTrigger>
          <SidebarItem icon={Film} label={t('Filme')} index={3} onPress={() => router.push(libraryHref('Movie'))} />
          <SidebarItem icon={Tv} label={t('Serien')} index={4} onPress={() => router.push(libraryHref('Series'))} />
          <TabTrigger name="folders" href="/folders" asChild>
            <SidebarItem icon={FolderHeart} label={t('Ordner')} index={5} />
          </TabTrigger>
          <TabTrigger name="downloads" href="/downloads" asChild>
            <SidebarItem icon={Download} label="Downloads" index={6} />
          </TabTrigger>
          <SidebarItem icon={Settings} label={t('Einstellungen')} index={7} onPress={() => router.push('/settings')} />
        </TabList>
        <TabSlot style={{ flex: 1 }} />
      </Tabs>
    </SidebarProvider>
  )
}
