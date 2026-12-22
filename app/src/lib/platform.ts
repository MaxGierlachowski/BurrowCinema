import { configurePlatform } from '@shared/platform'
import Storage from 'expo-sqlite/kv-store'
import { Platform, Settings } from 'react-native'
import { toast } from 'sonner-native'
import { isAppleTV, isTV } from '@/lib/tv'

/**
 * Apple TV keeps only NSUserDefaults (500 KB) across storage pressure; tvOS may purge everything else, and
 * expo-sqlite lives in Caches there (Apple TV programming guide). So the session and settings go to NSUserDefaults,
 * under a prefix in the app's standard defaults; the query cache (queryClient) stays purgeable.
 */
const DEFAULTS_PREFIX = 'burrowcinema.'
const appleTvStorage = {
  getItem: (key: string) => {
    const value = Settings.get(DEFAULTS_PREFIX + key)
    return typeof value === 'string' ? value : null
  },
  setItem: (key: string, value: string) => Settings.set({ [DEFAULTS_PREFIX + key]: value }),
  removeItem: (key: string) => Settings.set({ [DEFAULTS_PREFIX + key]: null }),
}

// Must run before anything reads storage, so it is imported first in the root layout.
configurePlatform({
  storage: isAppleTV
    ? appleTvStorage
    : {
        getItem: (key) => Storage.getItemSync(key),
        setItem: (key, value) => Storage.setItemSync(key, value),
        removeItem: (key) => void Storage.removeItemSync(key),
      },
  deviceName: `Burrow Cinema ${isTV ? (Platform.OS === 'ios' ? 'Apple TV' : 'Android TV') : Platform.OS === 'ios' ? 'iOS' : 'Android'}`,
  notify: { success: (m) => toast.success(m), error: (m) => toast.error(m), warning: (m) => toast.warning(m) },
  supportServer: process.env.EXPO_PUBLIC_SUPPORT_SERVER || undefined,
  // Native apps may talk to http servers in the home network.
  blocksInsecureRequests: false,
})
