import { requireNativeView } from 'expo'
import type { ReactNode } from 'react'
import type { ViewProps } from 'react-native'

/** See ios/TvArtworkView.swift. */
export type TvArtworkProps = ViewProps & {
  source?: string
  cornerRadius?: number
  onError?: () => void
  /** Overlays (badges, progress) that float with the image. */
  children?: ReactNode
}

/** Card artwork with the tvOS focus effect; the module is linked on Apple TV only. */
export const TvArtworkView = requireNativeView<TvArtworkProps>('TvArtwork')
