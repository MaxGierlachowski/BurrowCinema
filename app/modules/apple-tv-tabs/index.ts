import { requireNativeView } from 'expo'
import type { ReactNode } from 'react'
import type { ViewProps } from 'react-native'

/** See ios/SidebarTabsView.swift. */
export type SidebarTab = {
  key: string
  title: string
  /** SF Symbol name. */
  systemImage: string
  /** The search tab: tvOS shows its search field and keyboard above the tab's content. */
  search?: boolean
}

export type SidebarTabsProps = ViewProps & {
  tabs: SidebarTab[]
  selectedKey: string
  searchPrompt?: string
  onSearchText: (event: { nativeEvent: { text: string } }) => void
  onSelect: (event: { nativeEvent: { key: string } }) => void
  /** TV overscan plus the room of the sidebar. */
  onSafeAreaInsets: (event: { nativeEvent: { top: number; left: number; bottom: number; right: number } }) => void
  /** One child per tab, in the order of `tabs`. */
  children: ReactNode
}

/** The tvOS sidebar (tvOS 18 and later); the module is linked on Apple TV only. */
export const SidebarTabsView = requireNativeView<SidebarTabsProps>('AppleTvTabs')
