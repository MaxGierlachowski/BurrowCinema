import { NativeTabs } from 'expo-router/native-tabs'
import { useActiveDownloadCount } from '@shared/hooks/useDownloads'
import { colors } from '@shared/theme'
import { TvTabs } from '@/components/tv/TvTabs'
import { features } from '@/lib/features'
import { isAppleTV, isTV } from '@/lib/tv'

/**
 * System tab bar (Material 3 on Android, native on iOS, the tvOS tab bar on Apple TV); a sidebar on Android TV.
 * Android allows five tabs, so the settings open from the gear in the library; Apple TV has Filme, Serien and
 * Einstellungen as text-only tabs, like the Apple TV app. The Downloads tab counts what Radarr and Sonarr load right now.
 */
export default function TabLayout() {
  const active = useActiveDownloadCount()
  if (isTV && features.tvShell && !isAppleTV) return <TvTabs />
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
