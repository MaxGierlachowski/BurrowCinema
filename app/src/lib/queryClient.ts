import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister'
import { focusManager, QueryClient } from '@tanstack/react-query'
import { AppState } from 'react-native'
import Storage from 'expo-sqlite/kv-store'

/** What the start screen needs at once: kept on the device and in memory for days. */
const KEPT = new Set(['home', 'me', 'folders'])
const DAY = 24 * 60 * 60_000

export const queryClient = new QueryClient({
  defaultOptions: {
    // Everything else leaves memory a few minutes after its screen closed; low end TVs have little RAM to spare.
    queries: { staleTime: 5 * 60_000, gcTime: 5 * 60_000, retry: 1 },
  },
})
for (const key of KEPT) queryClient.setQueryDefaults([key], { gcTime: 7 * DAY })

// Coming back to the app counts as focus, like a browser tab: what is on screen and outdated loads again.
focusManager.setEventListener((setFocused) => {
  const subscription = AppState.addEventListener('change', (state) => setFocused(state === 'active'))
  return () => subscription.remove()
})

/**
 * The start screen data is kept on the device, so it shows instantly on the next start and refreshes in the
 * background. Only that: writing the whole cache (library pages, details) as JSON blocked slow TVs for seconds.
 */
export const persister = createAsyncStoragePersister({ storage: Storage, key: 'bc.queryCache', throttleTime: 5000 })

export const persistOptions = {
  persister,
  maxAge: 7 * DAY,
  // Raise when cached data changes shape, so older caches are dropped instead of read.
  buster: '0.0.4',
  dehydrateOptions: {
    shouldDehydrateQuery: (q: { queryKey: readonly unknown[]; state: { status: string } }) =>
      q.state.status === 'success' && KEPT.has(String(q.queryKey[0])),
  },
}
