import { ignore } from './player/time'

/**
 * Loaded on first use: Apple TV has no expo-screen-orientation native module and the import would throw there.
 * Callers only lock on phones.
 */
const orientation = () => import('expo-screen-orientation')

/** Phones stay upright outside the player and play in landscape. Failures are ignored. */
export const lockPortrait = () =>
  orientation()
    .then(({ lockAsync, OrientationLock }) => lockAsync(OrientationLock.PORTRAIT_UP))
    .catch(ignore)
export const lockLandscape = () =>
  orientation()
    .then(({ lockAsync, OrientationLock }) => lockAsync(OrientationLock.LANDSCAPE))
    .catch(ignore)
