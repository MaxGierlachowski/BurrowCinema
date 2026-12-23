import { getLocales } from 'expo-localization'
import { useSegments } from 'expo-router'
import { useEffect, useSyncExternalStore } from 'react'
import { AppState, Platform } from 'react-native'
import { configureAnalytics, flushAnalytics, getConsent, onConsentChange, track } from '@shared/analytics'
import { load } from '@shared/storage'
import { currentRelease } from '@/lib/appUpdate'
import { isTV } from '@/lib/tv'

/**
 * Product analytics for the store builds (docs/analytics.md). Only builds with EXPO_PUBLIC_ANALYTICS_URL and
 * EXPO_PUBLIC_ANALYTICS_SECRET (ios.yml, play.yml, android.yml) send; development builds and web send nothing.
 */
const URL = process.env.EXPO_PUBLIC_ANALYTICS_URL
const SECRET = process.env.EXPO_PUBLIC_ANALYTICS_SECRET
/** The write client of the Burrow Cinema project in the shared OpenPanel: public, may only send events. */
const CLIENT_ID = 'b6b9ca2e-d035-4be8-8367-c5c293667119'
/** Coming back sooner than this (a glance at another app, the TV screensaver) is the same visit. */
const NEW_VISIT_MS = 5 * 60_000

const c = Platform.constants as { Brand?: string; Model?: string; interfaceIdiom?: string }
const osVersion = String(Platform.Version)
const apple = Platform.OS === 'ios'

if (URL && SECRET) {
  configureAnalytics({
    url: URL,
    clientId: CLIENT_ID,
    clientSecret: SECRET,
    device: {
      release: currentRelease ?? 'dev',
      country: getLocales()[0]?.regionCode ?? undefined,
      tv: isTV,
      __os: apple ? (isTV ? 'tvOS' : c.interfaceIdiom === 'pad' ? 'iPadOS' : 'iOS') : 'Android',
      __osVersion: osVersion,
      __brand: apple ? 'Apple' : c.Brand,
      // iOS tells apps the kind of device only, not the model.
      __model: apple ? (isTV ? 'Apple TV' : c.interfaceIdiom === 'pad' ? 'iPad' : 'iPhone') : c.Model,
      // OpenPanel would look up the city of the sender's address; the country setting above is enough.
      __ip: '127.0.0.1',
    },
    // OpenPanel takes senders without an operating system for servers.
    userAgent: apple
      ? `burrow-cinema (iPhone; CPU iPhone OS ${osVersion.replaceAll('.', '_')} like Mac OS X)`
      : `burrow-cinema (Linux; Android ${osVersion})`,
  })
}

/** Started once by the root layout: the first start, app opens, and a retry of unsent events on every return. */
export function startAnalytics(): () => void {
  // Undecided and never signed in on this device: a new install (after an update the last server is known).
  if (getConsent() === null && !load('bc.lastServer', '') && !load('bc.session', null)) track('app_installed')
  const opened = () => track('app_opened', { signed_in: !!load('bc.session', null) })
  opened()
  let leftAt = 0
  const sub = AppState.addEventListener('change', (state) => {
    if (state === 'background') leftAt = Date.now()
    if (state !== 'active' || !leftAt) return
    if (Date.now() - leftAt > NEW_VISIT_MS) opened()
    leftAt = 0
    void flushAnalytics()
  })
  return () => sub.remove()
}

/** Tracks every screen by its route pattern ("/item/[id]"), so no ids are sent. */
export function useScreenViews() {
  const path = `/${useSegments()
    .filter((s) => !s.startsWith('('))
    .join('/')}`
  useEffect(() => track('screen_view', { __path: path }), [path])
}

export const useConsent = () => useSyncExternalStore(onConsentChange, getConsent)
