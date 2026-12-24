import { createAppUpdater, useUpdatePrompt } from '@mxgi/app-kit/native'
import type { UpdateOffer } from '@mxgi/app-kit/updates'
import { usePathname } from 'expo-router'
import { useEffect } from 'react'
import { Alert } from 'react-native'
import { t } from '@shared/i18n'
import { getPlatform } from '@shared/platform'
import { analyticsAvailable, useConsent } from '@/lib/analytics'

/**
 * Update prompts of the store versions (docs/in-app-updates.md): Google Play, TestFlight and App Store. The app only
 * opens the store or Play's own update; GitHub APKs update themselves (appUpdate.ts) and never get here.
 */
const updater = createAppUpdater({
  feedUrl: 'https://maxgierlachowski.github.io/burrow-cinema/updates.json',
  storage: {
    getItem: (key) => getPlatform().storage.getItem(key),
    setItem: (key, value) => getPlatform().storage.setItem(key, value),
  },
  storageKey: 'bc.update.asked',
})

const STORES: Record<UpdateOffer['source'], string> = { play: 'Google Play', testflight: 'TestFlight', appstore: 'App Store', other: '' }

async function accept(offer: UpdateOffer) {
  if (await updater.accept(offer)) return
  // TestFlight on Apple TV opens no links, so the text says where to update.
  Alert.alert(t('Update verfügbar'), t`Öffne ${STORES[offer.source]} auf diesem Gerät und lade das Update dort.`)
}

function ask(offer: UpdateOffer) {
  const later = { text: t('Später'), style: 'cancel' as const }
  if (offer.kind === 'restart') {
    Alert.alert(t('Update geladen'), t('Burrow Cinema startet kurz neu und ist dann aktuell.'), [
      later,
      { text: t('Neu starten'), onPress: () => void accept(offer) },
    ])
    return
  }
  const label = offer.source === 'testflight' ? `Build ${offer.build}` : offer.version || offer.build
  Alert.alert(t('Update verfügbar'), t`Burrow Cinema ${label} ist da. Deine Anmeldung und Einstellungen bleiben erhalten.`, [
    later,
    { text: t('Aktualisieren'), onPress: () => void accept(offer) },
  ])
}

/**
 * Looks for an update at the start and whenever the app comes back. It asks on the start screen only, so never over
 * the player, a form or the sign in, and after the question about usage data.
 */
export function useStoreUpdate(signedIn: boolean) {
  const consent = useConsent()
  const calm = usePathname() === '/' && (consent !== null || !analyticsAvailable)
  const { asking } = useUpdatePrompt(updater, { enabled: signedIn, calm })

  useEffect(() => {
    if (!asking) return
    ask(asking)
    // From here on it is the dialog's.
    updater.dismiss()
  }, [asking])
}
