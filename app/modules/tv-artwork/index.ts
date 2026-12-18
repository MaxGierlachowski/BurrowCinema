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

/** See ios/TvMarqueeLabelView.swift. One line, medium weight; give it the height of a line. */
export type TvMarqueeLabelProps = ViewProps & {
  text: string
  color: string
  fontFamily: string
  fontSize: number
}

/** A card's title that scrolls while the card has the focus and the title does not fit; Apple TV only. */
export const TvMarqueeLabelView = requireNativeView<TvMarqueeLabelProps>('TvArtwork', 'TvMarqueeLabelView')
