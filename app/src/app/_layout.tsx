import '@/lib/platform'
// Reads its stored answer, so right after the storage is set up.
import { useScreenViews } from '@mxgi/app-kit/screens'
import { startAnalytics, track } from '@/lib/analytics'
import '../global.css'

import { useQuery } from '@tanstack/react-query'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { Stack, type ErrorBoundaryProps } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useCallback, useEffect, useState } from 'react'
import { View } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { Toaster } from 'sonner-native'
import { rememberBundledServer } from '@shared/draws'
import { AuthProvider, useAuth } from '@shared/hooks/useAuth'
import { AnalyticsConsentSheet } from '@/components/AnalyticsConsent'
import { BootSplash } from '@/components/BootSplash'
import { ChristmasSleigh } from '@/components/ChristmasSleigh'
import { CastMiniBar } from '@/components/player/CastMiniBar'
import { CastPlaybackProvider } from '@/lib/castPlayback'
import { colors } from '@shared/theme'
import { syncSettings } from '@shared/userSettings'
import { Button } from '@/components/ui/button'
import { Text } from '@/components/ui/text'
import { persistOptions, queryClient } from '@/lib/queryClient'
import { lockPortrait } from '@/lib/orientation'
import { isTV } from '@/lib/tv'
// Auslosung: defines the background task at module level, registers it and opens tapped notifications.
import { useDrawNotifications } from '@/lib/backgroundTask'
import { useUpdateCheck } from '@/lib/appUpdate'
import { useStoreUpdate } from '@/lib/storeUpdate'
import { t } from '@shared/i18n'

SplashScreen.preventAutoHideAsync()

// A link into the app (Apple TV Top Shelf, a notification) opens its screen with the tabs below it, so Back goes to
// Start instead of leaving the app (Expo Router anchor routes).
export const unstable_settings = { anchor: '(tabs)' }

// TVs fade: sliding two full screen layers costs more on weak TV GPUs and looks busy at 3 m.
const PUSH = isTV ? 'fade' : 'slide_from_right'
// Phones stay upright (the player switches to landscape itself); TVs are never locked.
if (!isTV) lockPortrait()

/** Errors while rendering a screen show a message with retry instead of closing the app. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    SplashScreen.hideAsync()
  }, [])
  return (
    <View className="flex-1 justify-center gap-4 bg-background px-6">
      <Text className="text-2xl font-bold">{t('Etwas ist schiefgelaufen')}</Text>
      <Text selectable className="text-sm text-muted-foreground">
        {error.message}
      </Text>
      <Button onPress={retry}>{t('Erneut versuchen')}</Button>
    </View>
  )
}

function RootNavigator({ onReady }: { onReady: () => void }) {
  const { session } = useAuth()
  // Radarr, Sonarr and server settings live in the Jellyfin profile; load them before any screen reads them.
  const settings = useQuery({
    queryKey: ['user-settings', session?.userId],
    queryFn: async () => {
      const result = await syncSettings(session!)
      rememberBundledServer()
      return result
    },
    enabled: !!session,
    staleTime: Infinity,
  })
  const ready = !session || !settings.isPending
  useDrawNotifications(ready && !!session && !isTV) // Auslosung notifications, not on TV
  useUpdateCheck(ready) // GitHub APKs
  useStoreUpdate(ready && !!session) // Google Play, TestFlight, App Store
  useScreenViews(track)
  useEffect(startAnalytics, [])

  useEffect(() => {
    if (ready) onReady()
  }, [ready, onReady])

  if (!ready) return null

  return (
    <CastPlaybackProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background }, animation: 'fade_from_bottom' }}>
        <Stack.Protected guard={!!session}>
          <Stack.Screen name="(tabs)" options={{ animation: 'none' }} />
          <Stack.Screen name="item/[id]" options={{ animation: PUSH }} />
          <Stack.Screen name="season/[id]" options={{ animation: PUSH }} />
          <Stack.Screen name="person/[id]" options={{ animation: PUSH }} />
          <Stack.Screen name="library/[type]" options={{ animation: PUSH }} />
          <Stack.Screen
            name="player/[id]"
            options={{ animation: 'fade', gestureEnabled: false, statusBarHidden: true, navigationBarHidden: true }}
          />
          <Stack.Screen name="external/[source]/[id]" options={{ animation: PUSH }} />
          <Stack.Screen name="discover/[kind]/[id]" options={{ animation: PUSH }} />
          <Stack.Screen name="swipe/index" options={{ animation: PUSH }} />
          <Stack.Screen name="swipe/taste" options={{ animation: PUSH }} />
          <Stack.Screen name="folders/[id]" options={{ animation: PUSH }} />
          <Stack.Screen name="settings" options={{ animation: PUSH }} />
          <Stack.Screen name="licenses" options={{ animation: PUSH }} />
          <Stack.Screen name="draws/new" />
          <Stack.Screen name="draws/[id]" options={{ animation: PUSH }} />
          <Stack.Screen name="draws/stats" options={{ animation: PUSH }} />
        </Stack.Protected>
        <Stack.Protected guard={!session}>
          <Stack.Screen name="login" options={{ animation: 'fade' }} />
        </Stack.Protected>
        <Stack.Screen name="support" options={{ animation: PUSH }} />
      </Stack>
      <CastMiniBar />
      <AnalyticsConsentSheet signedIn={!!session} />
    </CastPlaybackProvider>
  )
}

export default function RootLayout() {
  const [ready, setReady] = useState(false)
  const markReady = useCallback(() => setReady(true), [])
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.background }}>
      <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
        <AuthProvider>
          <RootNavigator onReady={markReady} />
          <Toaster
            theme="dark"
            position="top-center"
            toastOptions={{ style: { backgroundColor: colors.popover, borderColor: colors.border, borderWidth: 1 } }}
          />
        </AuthProvider>
      </PersistQueryClientProvider>
      <ChristmasSleigh />
      <BootSplash ready={ready} />
      <StatusBar style="light" />
    </GestureHandlerRootView>
  )
}
