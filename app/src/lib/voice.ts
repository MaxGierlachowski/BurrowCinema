import * as IntentLauncher from 'expo-intent-launcher'
import { Platform } from 'react-native'
import { locale, t } from '@shared/i18n'

/** Voice input through the system recognizer (Google on Android TV): no microphone permission or extra module. */
export const voiceAvailable = Platform.OS === 'android'

/** Opens the system's voice input and returns what was said, or null when cancelled or not available. */
export async function listen(prompt = t('Was möchtest du sehen?')): Promise<string | null> {
  const result = await IntentLauncher.startActivityAsync('android.speech.action.RECOGNIZE_SPEECH', {
    extra: {
      'android.speech.extra.LANGUAGE_MODEL': 'web_search',
      'android.speech.extra.LANGUAGE': locale(),
      'android.speech.extra.PROMPT': prompt,
      'android.speech.extra.MAX_RESULTS': 1,
    },
  })
  if (result.resultCode !== IntentLauncher.ResultCode.Success) return null
  const extra = result.extra as Record<string, unknown> | undefined
  const results = extra?.['android.speech.extra.RESULTS'] as string[] | undefined
  return results?.[0] ?? null
}
