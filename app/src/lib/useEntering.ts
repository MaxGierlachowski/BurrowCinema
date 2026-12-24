import { useReducedMotion, type EntryOrExitLayoutType } from 'react-native-reanimated'

/**
 * Entering animation of a view, none while animations are turned off on the device: Reanimated before 4.8 then
 * sometimes left the view invisible on Android (software-mansion/react-native-reanimated#10811).
 */
export function useEntering(animation: EntryOrExitLayoutType) {
  return useReducedMotion() ? undefined : animation
}
