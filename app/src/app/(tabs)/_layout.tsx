import { NativeTabs } from 'expo-router/native-tabs'
import { useActiveDownloadCount } from '@shared/hooks/useDownloads'
import { useTopShelf } from '@/components/home/useTopShelf'
import { colors } from '@shared/theme'
import { AppleTvTabs } from '@/components/tv/AppleTvTabs'
import { TvTabs } from '@/components/tv/TvTabs'
import { features } from '@/lib/features'
import { isAppleTV, isTV } from '@/lib/tv'
import { t } from '@shared/i18n'

/**
 * System navigation: Material 3 tab bar on Android, native tab bar on iOS, the tvOS sidebar on Apple TV; an own
 * sidebar on Android TV. Android allows five tabs, so the settings open from the gear in the library; Apple TV has
 * Filme, Serien and Einstellungen as tabs, like the Apple TV app. The Downloads tab counts what Radarr and Sonarr load
 * right now (tvOS has no badges in the sidebar).
 */
export default function TabLayout() {
  useTopShelf()
  if (isAppleTV) return <AppleTvSidebar />
  if (isTV && features.tvShell) return <TvTabs />
  return <PhoneTabs />
}

function AppleTvSidebar() {
  return (
    <AppleTvTabs>
      <AppleTvTabs.Screen name="index" options={{ title: 'Start', systemImage: 'house' }} />
      <AppleTvTabs.Screen
        name="search"
        options={{ title: t('Suche'), systemImage: 'magnifyingglass', search: true, searchPrompt: t('Filme und Serien suchen') }}
      />
      <AppleTvTabs.Screen name="discover" options={{ title: t('Entdecken'), systemImage: 'safari' }} />
      <AppleTvTabs.Screen name="movies" options={{ title: t('Filme'), systemImage: 'film' }} />
      <AppleTvTabs.Screen name="series" options={{ title: t('Serien'), systemImage: 'tv' }} />
      <AppleTvTabs.Screen name="folders" options={{ title: t('Ordner'), systemImage: 'folder' }} />
      <AppleTvTabs.Screen name="downloads" options={{ title: 'Downloads', systemImage: 'arrow.down.circle' }} />
      <AppleTvTabs.Screen name="preferences" options={{ title: t('Einstellungen'), systemImage: 'gearshape' }} />
      <AppleTvTabs.Screen name="draws" options={{ hidden: true }} />
    </AppleTvTabs>
  )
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
        <NativeTabs.Trigger.Label>{t('Bibliothek')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'film', selected: 'film.fill' }} md="movie" />
      </NativeTabs.Trigger>
      {/* Phones: search and Entdecken share one tab, TVs have both in the sidebar. */}
      <NativeTabs.Trigger name="search">
        <NativeTabs.Trigger.Label>{isTV ? t('Suche') : t('Entdecken')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={isTV ? 'magnifyingglass' : 'safari'} md={isTV ? 'search' : 'explore'} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="discover" hidden={!isTV}>
        <NativeTabs.Trigger.Label>{t('Entdecken')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="safari" md="explore" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="draws" hidden={isTV}>
        <NativeTabs.Trigger.Label>{t('Auslosung')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'dice', selected: 'dice.fill' }} md="casino" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="folders">
        <NativeTabs.Trigger.Label>{t('Ordner')}</NativeTabs.Trigger.Label>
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
