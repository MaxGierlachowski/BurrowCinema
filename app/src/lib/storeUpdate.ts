import { getLocales } from 'expo-localization'
import { usePathname } from 'expo-router'
import { useEffect, useState } from 'react'
import { Alert, AppState, Linking, Platform } from 'react-native'
import { analyticsAvailable } from '@shared/analytics'
import { t } from '@shared/i18n'
import { load, save } from '@shared/storage'
import { appStoreUpdate, installSource, isNewer, mayAsk, testFlightUpdate, type Asked, type PublishedBuilds, type StoreLookup } from '@shared/storeUpdate'
import { useConsent } from '@/lib/analytics'
import { isAppleTV, isTV } from '@/lib/tv'
import { StoreUpdate } from '../../modules/store-update'

/**
 * Update prompts of the store versions (docs/in-app-updates.md): Google Play, TestFlight and App Store. The app only
 * opens the store or Play's own update; GitHub APKs update themselves (appUpdate.ts) and never get here.
 */
const APP_ID = 'io.mxgi.burrowcinema'
const PUBLISHED = 'https://maxgierlachowski.github.io/burrow-cinema/updates.json'
const ASKED_KEY = 'bc.update.asked'
/** Lets a closing sheet or the player get out of the way: iOS drops an alert shown over a closing screen. */
const SETTLE_MS = 1000

type Prompt = { version: string; show: () => void }

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-store' })
  if (!res.ok) throw new Error(`${res.status}`)
  return res.json() as Promise<T>
}

/** Opens the first address the device can handle; without one (TestFlight on Apple TV) it says where to update. */
async function openStore(store: string, urls: string[]) {
  for (const url of urls) {
    try {
      await Linking.openURL(url)
      return
    } catch {
      // Next address.
    }
  }
  Alert.alert(t('Update verfügbar'), t`Öffne ${store} auf diesem Gerät und lade das Update dort.`)
}

const storePrompt = (version: string, label: string, store: string, urls: string[]): Prompt => ({
  version,
  show: () =>
    Alert.alert(t('Update verfügbar'), t`Burrow Cinema ${label} ist da. Deine Anmeldung und Einstellungen bleiben erhalten.`, [
      { text: t('Später'), style: 'cancel' },
      { text: t('Aktualisieren'), onPress: () => void openStore(store, urls) },
    ]),
})

const playStorePrompt = (version: string) =>
  storePrompt(version, version, 'Google Play', [`market://details?id=${APP_ID}`, `https://play.google.com/store/apps/details?id=${APP_ID}`])

async function playPrompt(): Promise<Prompt | null> {
  // Play's in-app updates exist on phones, tablets and ChromeOS only, so TVs compare with the published version.
  if (isTV) {
    const { play } = await getJson<PublishedBuilds>(PUBLISHED)
    return play && isNewer(play, StoreUpdate!.build) ? playStorePrompt(play) : null
  }
  const update = await StoreUpdate!.check()
  if (!update) return null
  if (update.downloaded) {
    return {
      version: `${update.version} geladen`,
      show: () =>
        Alert.alert(t('Update geladen'), t('Burrow Cinema startet kurz neu und ist dann aktuell.'), [
          { text: t('Später'), style: 'cancel' },
          { text: t('Neu starten'), onPress: () => void StoreUpdate!.complete().catch(() => undefined) },
        ]),
    }
  }
  const fallback = playStorePrompt(update.version)
  if (!update.flexible) return fallback
  return {
    version: update.version,
    show: () =>
      void StoreUpdate!
        .start()
        .then((started) => started || fallback.show())
        .catch(fallback.show),
  }
}

async function testFlightPrompt(): Promise<Prompt | null> {
  const update = testFlightUpdate(await getJson<PublishedBuilds>(PUBLISHED), StoreUpdate!.build, isAppleTV)
  return update && storePrompt(update.build, `Build ${update.build}`, 'TestFlight', [`itms-beta://beta.itunes.apple.com/v1/app/${update.appId}`])
}

async function appStorePrompt(): Promise<Prompt | null> {
  // Apple answers per country and with the iPhone version unless asked for Apple TV.
  const url = `https://itunes.apple.com/lookup?bundleId=${APP_ID}${isAppleTV ? '&entity=tvSoftware' : ''}`
  const country = getLocales()[0]?.regionCode
  const local = country ? await getJson<StoreLookup>(`${url}&country=${country}`).catch(() => null) : null
  const lookup = local?.results?.length ? local : await getJson<StoreLookup>(url)
  const update = appStoreUpdate(lookup, StoreUpdate!.version, String(Platform.Version))
  return update && storePrompt(update.version, update.version, 'App Store', [`itms-apps://apps.apple.com/app/id${update.appId}`, `https://apps.apple.com/app/id${update.appId}`])
}

async function findPrompt(): Promise<Prompt | null> {
  if (!StoreUpdate) return null
  const source = installSource(Platform.OS, await StoreUpdate.installFacts(), process.env.EXPO_PUBLIC_STORE === 'play')
  if (source === 'play') return playPrompt()
  if (source === 'testflight') return testFlightPrompt()
  return source === 'appstore' ? appStorePrompt() : null
}

/**
 * Looks for an update at the start and whenever the app comes back. It asks on the start screen only, so never over
 * the player, a form or the sign in, and after the question about usage data.
 */
export function useStoreUpdate(signedIn: boolean) {
  const [prompt, setPrompt] = useState<Prompt | null>(null)
  const consent = useConsent()
  const calm = usePathname() === '/' && signedIn && (consent !== null || !analyticsAvailable())

  useEffect(() => {
    if (!StoreUpdate) return
    // Offline, no Play Store, no file: the next start looks again.
    const check = () => void findPrompt().then(setPrompt, () => undefined)
    check()
    const state = AppState.addEventListener('change', (next) => next === 'active' && check())
    const downloaded = StoreUpdate.addListener('onDownloaded', check)
    return () => {
      state.remove()
      downloaded.remove()
    }
  }, [])

  useEffect(() => {
    if (!prompt || !calm) return
    const timer = setTimeout(() => {
      if (AppState.currentState !== 'active' || !mayAsk(load<Asked>(ASKED_KEY, null), prompt.version, Date.now())) return
      save(ASKED_KEY, { version: prompt.version, at: Date.now() })
      prompt.show()
    }, SETTLE_MS)
    return () => clearTimeout(timer)
  }, [prompt, calm])
}
