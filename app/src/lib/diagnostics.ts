import { File, Paths } from 'expo-file-system'
import { Platform } from 'react-native'
import { api } from '@shared/draws'
import type { Session } from '@shared/jellyfin'
import { currentRelease } from '@/lib/appUpdate'
import { t } from '@shared/i18n'

/** The log file only exists on Android (plugins/withCrashLog.js), so the card is hidden elsewhere. */
export const diagnosticsAvailable = Platform.OS === 'android'

/** Written natively at every start (plugins/withCrashLog.js): the Android log up to and including the last run. */
const logFile = () => new File(Paths.document, 'previous-log.txt')

/** Sends the Android log of the last run to the Burrow Cinema server, where it ends up in the server log. */
export async function sendDiagnostics(session: Session) {
  const file = logFile()
  if (!file.exists) throw new Error(t('Kein Protokoll vorhanden'))
  const c = Platform.constants as { Manufacturer?: string; Model?: string; Release?: string }
  const device = `${c.Manufacturer} ${c.Model}, Android ${c.Release}, Burrow Cinema ${currentRelease ?? 'dev'}`
  await api(session, '/diagnostics', { method: 'POST', body: JSON.stringify({ device, log: file.textSync() }) })
}
