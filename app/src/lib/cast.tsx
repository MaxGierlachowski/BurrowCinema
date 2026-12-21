import { useSyncExternalStore } from 'react'
import { AppState } from 'react-native'
import { CastContext, CastButton as GoogleCastButton, CastState } from 'react-native-google-cast'
import { colors } from '@shared/theme'
import { ignore } from './player/time'
import { isTV } from './tv'
import { t } from '@shared/i18n'

/**
 * One cast state for the whole app. The library attaches its native state listener only on a lifecycle resume
 * and never retries when the Cast context was not ready then, so the first connection could go unnoticed until
 * a screen asked again. Besides the event, the real state is read every second while the app is in front.
 */
let castState: CastState | null = null
const listeners = new Set<() => void>()
let started = false

function update(next: CastState | null) {
  if (next === castState) return
  castState = next
  listeners.forEach((listener) => listener())
}

function start() {
  if (started) return
  started = true
  const read = () => {
    if (AppState.currentState === 'active') CastContext.getCastState().then(update).catch(ignore)
  }
  read()
  CastContext.onCastStateChanged(update)
  setInterval(read, 1000)
}

function subscribe(listener: () => void) {
  start()
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** Phones only: true while a Chromecast is connected. TVs never cast, so the native module is not touched there. */
export const useCasting: () => boolean = isTV
  ? () => false
  : () => useSyncExternalStore(subscribe, () => castState) === CastState.CONNECTED

/** The native Cast icon; it opens the device list and shows the connection state. Nothing on TV. */
export function CastButton() {
  if (isTV) return null
  // The native button centers its icon, so the full 44 dp are tappable.
  return <GoogleCastButton accessibilityLabel={t('Auf Chromecast abspielen')} style={{ width: 44, height: 44, tintColor: colors.foreground }} />
}

/**
 * Position handed between the local player and the cast screen of the same title, so switching continues where
 * the other one was. Both write it while playing; it only counts when fresh.
 */
let handoff: { itemId: string; seconds: number; at: number } | undefined

export function setHandoff(itemId: string, seconds: number) {
  handoff = { itemId, seconds, at: Date.now() }
}

export function takeHandoff(itemId: string) {
  const fresh = handoff && handoff.itemId === itemId && Date.now() - handoff.at < 15_000
  const seconds = fresh ? handoff?.seconds : undefined
  handoff = undefined
  return seconds
}
