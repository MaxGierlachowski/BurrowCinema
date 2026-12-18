import { NativeModule, requireOptionalNativeModule } from 'expo'

/** See ios/TopShelfModule.swift and targets/top-shelf. */
export type TopShelfItem = {
  id: string
  title: string
  imageUrl?: string
  /** Watched share, 0 to 1. */
  progress?: number
  /** Deep link that opens the title. */
  displayUrl: string
  /** Deep link that plays it. */
  playUrl: string
}
export type TopShelfSection = { title: string; items: TopShelfItem[] }

declare class TopShelfModule extends NativeModule {
  setSections(sections: TopShelfSection[]): void
}

/** The Apple TV home screen row of the app; null everywhere else. */
export const TopShelf = requireOptionalNativeModule<TopShelfModule>('TopShelf')
