import { NativeTabs } from 'expo-router/native-tabs'
import { useActiveDownloadCount } from '@shared/hooks/useDownloads'
import { useTopShelf } from '@/components/home/useTopShelf'
import { colors } from '@shared/theme'
import { AppleTvTabs } from '@/components/tv/AppleTvTabs'
import { TvTabs } from '@/components/tv/TvTabs'
import { features } from '@/lib/features'
import { hasAppleTvSidebar, isAppleTV, isTV } from '@/lib/tv'

/**
 * System navigation: Material 3 tab bar on Android, native tab bar on iOS, the tvOS sidebar on Apple TV (tab bar at
 * the top before tvOS 18); an own sidebar on Android TV. Android allows five tabs, so the settings open from the gear
 * in the library; Apple TV has Filme, Serien and Einstellungen as tabs, like the Apple TV app. The Downloads tab
 * counts what Radarr and Sonarr load right now (tvOS has no badges in the sidebar).
 */
export default function TabLayout() {
  const active = useActiveDownloadCount()
  useTopShelf()
  if (isTV && features.tvShell && !isAppleTV) return <TvTabs />
  if (hasAppleTvSidebar) {
    return (
      <AppleTvTabs>
        <AppleTvTabs.Screen name="index" options={{ title: 'Start', systemImage: 'house' }} />
        <AppleTvTabs.Screen
          name="search"
          options={{ title: 'Suche', systemImage: 'magnifyingglass', search: true, searchPrompt: 'Filme und Serien suchen' }}
        />
        <AppleTvTabs.Screen name="movies" options={{ title: 'Filme', systemImage: 'film' }} />
        <AppleTvTabs.Screen name="series" options={{ title: 'Serien', systemImage: 'tv' }} />
        <AppleTvTabs.Screen name="folders" options={{ title: 'Ordner', systemImage: 'folder' }} />
        <AppleTvTabs.Screen name="downloads" options={{ title: 'Downloads', systemImage: 'arrow.down.circle' }} />
        <AppleTvTabs.Screen name="preferences" options={{ title: 'Einstellungen', systemImage: 'gearshape' }} />
        <AppleTvTabs.Screen name="draws" options={{ hidden: true }} />
      </AppleTvTabs>
    )
  }
  return (
    <NativeTabs
      backgroundColor={colors.card}
      indicatorColor={colors.accent}
      labelVisibilityMode="labeled"
      tintColor={colors.primary}
      // Without explicit icon colors Android falls back to the Material 3 purple.
      iconColor={{ default: colors.mutedForeground, selected: colors.primary }}
      rippleColor={colors.accent}
      badgeBackgroundColor={colors.primary}
      labelStyle={{ default: { color: colors.mutedForeground }, selected: { color: colors.primary } }}
    >
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>{isAppleTV ? 'Start' : 'Bibliothek'}</NativeTabs.Trigger.Label>
        {!isAppleTV && <NativeTabs.Trigger.Icon sf={{ default: 'film', selected: 'film.fill' }} md="movie" />}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="movies" hidden={!isAppleTV}>
        <NativeTabs.Trigger.Label>Filme</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="series" hidden={!isAppleTV}>
        <NativeTabs.Trigger.Label>Serien</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="search">
        <NativeTabs.Trigger.Label>Suche</NativeTabs.Trigger.Label>
        {!isAppleTV && <NativeTabs.Trigger.Icon sf="magnifyingglass" md="search" />}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="draws" hidden={isTV}>
        <NativeTabs.Trigger.Label>Auslosung</NativeTabs.Trigger.Label>
        {!isAppleTV && <NativeTabs.Trigger.Icon sf={{ default: 'dice', selected: 'dice.fill' }} md="casino" />}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="folders">
        <NativeTabs.Trigger.Label>Ordner</NativeTabs.Trigger.Label>
        {!isAppleTV && <NativeTabs.Trigger.Icon sf={{ default: 'folder', selected: 'folder.fill' }} md="folder_special" />}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="downloads">
        <NativeTabs.Trigger.Label>Downloads</NativeTabs.Trigger.Label>
        {!isAppleTV && <NativeTabs.Trigger.Icon sf={{ default: 'arrow.down.circle', selected: 'arrow.down.circle.fill' }} md="download" />}
        {active > 0 && <NativeTabs.Trigger.Badge>{String(active)}</NativeTabs.Trigger.Badge>}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="preferences" hidden={!isAppleTV}>
        <NativeTabs.Trigger.Label>Einstellungen</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  )
}
