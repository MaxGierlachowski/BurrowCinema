import { requireNativeView } from 'expo'
import type { ReactNode } from 'react'
import type { ViewProps } from 'react-native'

/** See ios/SidebarTabsView.swift. */
export type SidebarTab = {
  key: string
  title: string
  /** SF Symbol name. */
  systemImage: string
}

export type SidebarTabsProps = ViewProps & {
  tabs: SidebarTab[]
  selectedKey: string
  onSelect: (event: { nativeEvent: { key: string } }) => void
  /** One child per tab, in the order of `tabs`. */
  children: ReactNode
}

/** The tvOS sidebar (tvOS 18 and later); the module is linked on Apple TV only. */
export const SidebarTabsView = requireNativeView<SidebarTabsProps>('AppleTvTabs')
