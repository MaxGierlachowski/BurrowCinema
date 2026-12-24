import { createAnalytics, describeDevice } from '@mxgi/app-kit/analytics'
import { useAnalyticsState, watchVisits } from '@mxgi/app-kit/native'
import { getLocales } from 'expo-localization'
import { Platform } from 'react-native'
import { getPlatform } from '@shared/platform'
import { load } from '@shared/storage'
import '@/lib/platform' // the storage has to be there before the saved answer is read
import { currentRelease } from '@/lib/appUpdate'
import { isTV } from '@/lib/tv'

/**
 * Product analytics through the shared OpenPanel (docs/analytics.md lists every event). Opt-in: nothing leaves the
 * device before the user agrees, and a no drops what was collected. Only builds with EXPO_PUBLIC_ANALYTICS_URL and
 * EXPO_PUBLIC_ANALYTICS_SECRET (ios.yml, play.yml, android.yml) send; development builds and web send nothing.
 * Never track titles, Jellyfin or TMDB ids, search terms, folder or draw names, server addresses, user names or any
 * other free text.
 */
const SECRET = process.env.EXPO_PUBLIC_ANALYTICS_SECRET

const c = Platform.constants as { Brand?: string; Model?: string; interfaceIdiom?: string }
const apple = Platform.OS === 'ios'
const pad = c.interfaceIdiom === 'pad'
const { device, userAgent } = describeDevice({
  app: 'burrow-cinema',
  release: currentRelease ?? 'dev',
  country: getLocales()[0]?.regionCode,
  os: apple ? 'ios' : 'android',
  osName: apple ? (isTV ? 'tvOS' : pad ? 'iPadOS' : 'iOS') : undefined,
  osVersion: String(Platform.Version),
  brand: apple ? 'Apple' : c.Brand,
  // iOS tells apps the kind of device only, not the model.
  model: apple ? (isTV ? 'Apple TV' : pad ? 'iPad' : 'iPhone') : c.Model,
})

export const analytics = createAnalytics({
  url: process.env.EXPO_PUBLIC_ANALYTICS_URL,
  /** The write client of the Burrow Cinema project in the shared OpenPanel: public, may only send events. */
  clientId: 'b6b9ca2e-d035-4be8-8367-c5c293667119',
  secret: SECRET,
  enabled: !!SECRET,
  storage: {
    getItem: (key) => getPlatform().storage.getItem(key),
    setItem: (key, value) => getPlatform().storage.setItem(key, value),
  },
  storageKey: 'bc.analytics',
  // Apple TV keeps settings in NSUserDefaults (500 KB for everything), so the queue stays small.
  maxQueue: 100,
  device: { ...device, tv: isTV },
  userAgent,
})

export const { available: analyticsAvailable, track } = analytics
export const setConsent = (consent: boolean) => void analytics.setConsent(consent)
/** null until the user decides. */
export const useConsent = () => useAnalyticsState(analytics).consent

const MEDIA_TYPES: Record<string, string> = { Movie: 'movie', Episode: 'episode', Series: 'series', 'Movie,Series': 'mixed' }
/** The kind of a Jellyfin item for events (movie, episode, series, mixed, other), never its title or id. */
export const mediaType = (type?: string) => MEDIA_TYPES[type ?? ''] ?? 'other'

/** Started once by the root layout: the first start, app opens, and a retry of unsent events on every return. */
export function startAnalytics(): () => void {
  // Undecided and never signed in on this device: a new install (after an update the last server is known).
  if (analytics.getState().consent === null && !load('bc.lastServer', '') && !load('bc.session', null)) track('app_installed')
  return watchVisits({
    opened: () => track('app_opened', { signed_in: !!load('bc.session', null) }),
    returned: () => void analytics.flush(),
  })
}
