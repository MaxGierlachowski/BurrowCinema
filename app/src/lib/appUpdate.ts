import { DownloadTask, File, Paths } from 'expo-file-system'
import * as IntentLauncher from 'expo-intent-launcher'
import { useEffect } from 'react'
import { Alert, Platform } from 'react-native'
import { toast } from 'sonner-native'
import { load, save } from '@shared/storage'

/**
 * Updates come from the GitHub releases the Android workflow publishes: the app compares its own release
 * number with the newest one, downloads the APK and hands it to the Android installer.
 */
const LATEST = 'https://api.github.com/repos/MaxGierlachowski/BurrowCinema/releases/latest'
const SKIPPED_KEY = 'bc.update.skipped'
const GRANT_READ_URI_PERMISSION = 1

/** Release this APK was built as (set by the workflow), undefined for builds without a release. */
export const currentRelease = process.env.EXPO_PUBLIC_RELEASE || undefined

export type AppRelease = { tag: string; apkUrl: string; size: number }

/** The newest release, or null when it has no APK or this app is already on it. */
export async function findUpdate(): Promise<AppRelease | null> {
  const res = await fetch(LATEST, { headers: { Accept: 'application/vnd.github+json' } })
  if (!res.ok) throw new Error(`GitHub antwortet mit ${res.status}`)
  const release = (await res.json()) as { tag_name: string; assets: { name: string; browser_download_url: string; size: number }[] }
  const apk = release.assets.find((a) => a.name.endsWith('.apk'))
  if (!apk || Number(release.tag_name) <= Number(currentRelease ?? 0)) return null
  return { tag: release.tag_name, apkUrl: apk.browser_download_url, size: apk.size }
}

let installing = false

/** Downloads the APK with a progress toast and opens the Android installer. */
export async function installUpdate(release: AppRelease) {
  if (installing) return
  installing = true
  const toastId = toast.loading(`Update ${release.tag} wird geladen`)
  try {
    const file = new File(Paths.cache, 'BurrowCinema-update.apk')
    if (file.exists) file.delete()
    const task = new DownloadTask(release.apkUrl, file)
    let shown = 0
    task.addListener('progress', ({ bytesWritten }) => {
      const percent = Math.floor((bytesWritten / release.size) * 100)
      if (percent === shown) return
      shown = percent
      toast.loading(`Update ${release.tag} wird geladen ${percent} %`, { id: toastId })
    })
    const apk = await task.downloadAsync()
    if (!apk) throw new Error('Download abgebrochen')
    toast.dismiss(toastId)
    // Android asks once to allow installs from BurrowCinema, then shows its own update dialog.
    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
      data: apk.contentUri,
      type: 'application/vnd.android.package-archive',
      flags: GRANT_READ_URI_PERMISSION,
    })
  } catch (err) {
    toast.error(`Update fehlgeschlagen: ${(err as Error).message}`, { id: toastId })
  } finally {
    installing = false
  }
}

export function askToInstall(release: AppRelease, onLater?: () => void) {
  Alert.alert('Update verfügbar', `BurrowCinema ${release.tag} ist da. Jetzt installieren? Deine Anmeldung und Einstellungen bleiben erhalten.`, [
    { text: 'Später', style: 'cancel', onPress: onLater },
    { text: 'Installieren', onPress: () => installUpdate(release) },
  ])
}

let checked = false

/** Looks for an update once per start and asks, unless this release was skipped with "Später". */
export function useUpdateCheck(enabled: boolean) {
  useEffect(() => {
    if (!enabled || checked || Platform.OS !== 'android' || !currentRelease) return
    checked = true
    findUpdate()
      .then((release) => {
        if (release && load(SKIPPED_KEY, '') !== release.tag) askToInstall(release, () => save(SKIPPED_KEY, release.tag))
      })
      .catch(() => undefined) // offline or GitHub limit: the settings still have the manual check
  }, [enabled])
}
