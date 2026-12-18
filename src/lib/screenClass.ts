import type { ScreenClass } from '@shared/playFlow'

/** 4K or Full HD, for the quality profile a press on Abspielen picks: the monitor's pixels (CSS size × pixel ratio). */
export function screenClass(): ScreenClass {
  const ratio = window.devicePixelRatio || 1
  const long = Math.max(window.screen.width, window.screen.height) * ratio
  const short = Math.min(window.screen.width, window.screen.height) * ratio
  return long >= 3840 && short >= 2160 ? 'uhd' : 'hd'
}
