import { requireOptionalNativeModule } from 'expo'
import { DownloadTask, File, Paths } from 'expo-file-system'
import * as IntentLauncher from 'expo-intent-launcher'
import { useEffect } from 'react'
import { Alert, Platform } from 'react-native'
import { toast } from 'sonner-native'
import { load, save } from '@shared/storage'
import { t } from '@shared/i18n'

/**
 * Updates come from the GitHub releases the Android workflow publishes: the app compares its own release
 * number with the newest one, downloads the APK and hands it to the Android installer.
 */
// The release page instead of the GitHub API: no rate limit, it redirects to /releases/tag/<newest>.
const RELEASES = 'https://github.com/MaxGierlachowski/burrow-cinema/releases'
const SKIPPED_KEY = 'bc.update.skipped'
const GRANT_READ_URI_PERMISSION = 1

/** Release this APK was built as (set by the workflow), undefined for builds without a release. */
export const currentRelease = process.env.EXPO_PUBLIC_RELEASE || undefined

/** GitHub APKs update themselves; the Google Play version is updated by Play. */
export const selfUpdates = Platform.OS === 'android' && process.env.EXPO_PUBLIC_STORE !== 'play'

const SPLIT_ABIS = ['arm64-v8a', 'armeabi-v7a']
const abi: string = requireOptionalNativeModule<{ abi: string }>('MpvPlayer')?.abi ?? ''

export type AppRelease = { tag: string; apkUrl: string }

/** The newest release, or null when this app is already on it. */
export async function findUpdate(): Promise<AppRelease | null> {
  const res = await fetch(`${RELEASES}/latest`, { method: 'HEAD' })
  if (!res.ok) throw new Error(t`GitHub antwortet mit ${res.status}`)
  const tag = res.url.split('/tag/')[1]
  if (!tag) throw new Error(t('Kein Release gefunden'))
  if (Number(tag) <= Number(currentRelease ?? 0)) return null
  // Releases carry an APK per ABI (only its own native libraries, much smaller) next to the universal one.
  const suffix = SPLIT_ABIS.includes(abi) ? `-${abi}` : ''
  return { tag, apkUrl: `${RELEASES}/download/${tag}/burrow-cinema-${tag}${suffix}.apk` }
}

let installing = false
const MB = 1024 * 1024
/** The APK itself plus room for Android to unpack it while installing. */
const NEEDED_SPACE = 200 * MB
const apkFile = () => new File(Paths.cache, 'burrow-cinema-update.apk')

/** Downloads the APK with a progress toast and opens the Android installer. */
export async function installUpdate(release: AppRelease) {
  if (installing) return
  installing = true
  const toastId = toast.loading(t`Update ${release.tag} wird geladen`)
  try {
    const file = apkFile()
    if (file.exists) file.delete()
    // A download cut short by a full disk ends in Android's unhelpful "parse error", so say it first.
    const free = Paths.availableDiskSpace
    if (free < NEEDED_SPACE) throw new Error(t`Nur ${Math.round(free / MB)} MB frei, das Update braucht etwa ${NEEDED_SPACE / MB} MB`)
    let expected = 0
    const task = new DownloadTask(release.apkUrl, file)
    let shown = 0
    task.addListener('progress', ({ bytesWritten, totalBytes }) => {
      if (totalBytes <= 0) return
      expected = totalBytes
      const percent = Math.floor((bytesWritten / totalBytes) * 100)
      if (percent === shown) return
      shown = percent
      toast.loading(t`Update ${release.tag} wird geladen ${percent} %`, { id: toastId })
    })
    const apk = await task.downloadAsync()
    if (!apk) throw new Error(t('Download abgebrochen'))
    if (expected && apk.size !== expected) throw new Error(t('Download unvollständig. Ist genug Speicher frei?'))
    toast.dismiss(toastId)
    // Android asks once to allow installs from Burrow Cinema, then shows its own update dialog.
    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
      data: apk.contentUri,
      type: 'application/vnd.android.package-archive',
      flags: GRANT_READ_URI_PERMISSION,
    })
  } catch (err) {
    toast.error(t`Update fehlgeschlagen: ${(err as Error).message}`, { id: toastId })
  } finally {
    installing = false
  }
}

export function askToInstall(release: AppRelease, onLater?: () => void) {
  Alert.alert(t('Update verfügbar'), t`Burrow Cinema ${release.tag} ist da. Jetzt installieren? Deine Anmeldung und Einstellungen bleiben erhalten.`, [
    { text: t('Später'), style: 'cancel', onPress: onLater },
    { text: t('Installieren'), onPress: () => installUpdate(release) },
  ])
}

let checked = false

/** Looks for an update once per start and asks, unless this release was skipped with "Später". */
export function useUpdateCheck(enabled: boolean) {
  useEffect(() => {
    if (!enabled || checked || !selfUpdates || !currentRelease) return
    checked = true
    // The APK of the last update is installed by now; on TVs with little storage its 60 MB matter.
    try {
      if (apkFile().exists) apkFile().delete()
    } catch {
      // Not worth more than a try.
    }
    findUpdate()
      .then((release) => {
        if (release && load(SKIPPED_KEY, '') !== release.tag) askToInstall(release, () => save(SKIPPED_KEY, release.tag))
      })
      .catch(() => undefined) // offline or GitHub limit: the settings still have the manual check
  }, [enabled])
}
