import { NativeTabs } from 'expo-router/native-tabs'
import { useActiveDownloadCount } from '@shared/hooks/useDownloads'
import { colors } from '@shared/theme'
import { TvTabs } from '@/components/tv/TvTabs'
import { features } from '@/lib/features'
import { isTV } from '@/lib/tv'

/**
 * System tab bar (Material 3 on Android, native on iOS); a sidebar on TV. Android allows five tabs, so the
 * settings open from the gear in the library. The Downloads tab counts what Radarr and Sonarr load right now.
 */
export default function TabLayout() {
  if (isTV && features.tvShell) return <TvTabs />
  return <PhoneTabs />
}

/** The badge polls Radarr and Sonarr, so only the phone tabs, which show it, ask for it. */
function PhoneTabs() {
  const active = useActiveDownloadCount()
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
        <NativeTabs.Trigger.Label>Bibliothek</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'film', selected: 'film.fill' }} md="movie" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="search">
        <NativeTabs.Trigger.Label>Suche</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="magnifyingglass" md="search" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="draws" hidden={isTV}>
        <NativeTabs.Trigger.Label>Auslosung</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'dice', selected: 'dice.fill' }} md="casino" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="folders">
        <NativeTabs.Trigger.Label>Ordner</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'folder', selected: 'folder.fill' }} md="folder_special" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="downloads">
        <NativeTabs.Trigger.Label>Downloads</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'arrow.down.circle', selected: 'arrow.down.circle.fill' }} md="download" />
        <NativeTabs.Trigger.Badge hidden={!active}>{String(active)}</NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>
    </NativeTabs>
  )
}
