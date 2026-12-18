import { requireOptionalNativeModule } from 'expo'
import { useEffect, useState } from 'react'
import { Platform } from 'react-native'
import type { ScreenClass } from '@shared/playFlow'
import { isTV } from '@/lib/tv'
import { ApplePlayer } from '../../modules/apple-player'

let screenClass: Promise<ScreenClass> | undefined

/**
 * 4K or Full HD, for the quality profile a press on Abspielen picks. Measured once per app start: Apple TV reads the
 * TV's output mode, Android TV the highest mode the panel supports. Phones count as Full HD.
 */
export function getScreenClass(): Promise<ScreenClass> {
  screenClass ??= (async (): Promise<ScreenClass> => {
    if (!isTV) return 'hd'
    const height =
      Platform.OS === 'ios'
        ? await ApplePlayer?.screenPixelHeight()
        : requireOptionalNativeModule<{ maxDisplayHeight(): number }>('MpvPlayer')?.maxDisplayHeight()
    return (height ?? 0) >= 2160 ? 'uhd' : 'hd'
  })().catch(() => 'hd')
  return screenClass
}

/** The screen class for components; Full HD until it is measured. */
export function useScreenClass() {
  const [value, setValue] = useState<ScreenClass>('hd')
  useEffect(() => {
    void getScreenClass().then(setValue)
  }, [])
  return value
}
