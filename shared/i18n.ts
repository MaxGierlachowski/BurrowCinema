import { en } from './i18n.en.ts'

// German is the source language: every text in the code is German and doubles as the key into
// the English dictionary. The app switches to English on devices that are not set to German
// (app/src/lib/language.ts); web, server and tests stay German.
export type Language = 'de' | 'en'

let language: Language = 'de'

export const getLanguage = () => language
export const locale = () => (language === 'de' ? 'de-DE' : 'en-US')

export function setLanguage(code: string | null | undefined) {
  language = code?.toLowerCase().startsWith('de') ? 'de' : 'en'
}

/**
 * Translates a German text: t('Abspielen') or t`Staffel ${n}`. In a template the values
 * become {0}, {1}, … in the key, so the English text can reorder them.
 */
export function t(text: TemplateStringsArray | string, ...values: unknown[]): string {
  const key = typeof text === 'string' ? text : text.reduce((key, part, i) => `${key}{${i - 1}}${part}`)
  const translated = language === 'en' ? (en[key] ?? key) : key
  return translated.replace(/\{(\d+)\}/g, (_, i: string) => String(values[Number(i)]))
}
