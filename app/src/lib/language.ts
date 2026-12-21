import { getLocales } from 'expo-localization'
import { setLanguage } from '@shared/i18n'

// Imported first by index.ts, so texts built at module load are already in the right language.
setLanguage(getLocales()[0]?.languageCode)
