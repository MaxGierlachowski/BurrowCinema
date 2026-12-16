import { createStandardRouterNavigator, TabRouter, type NavigatorContentProps } from 'expo-router'
import { createContext, useContext, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { SafeAreaInsetsContext, useSafeAreaInsets, type EdgeInsets } from 'react-native-safe-area-context'
import { SidebarTabsView } from '../../../modules/apple-tv-tabs'

type SidebarTabOptions = {
  title?: string
  /** SF Symbol name. */
  systemImage?: string
  /** The search tab: the system search field and keyboard, the screen shows the results (useSystemSearchText). */
  search?: boolean
  searchPrompt?: string
  /** A route of the folder that is not a tab on Apple TV. */
  hidden?: boolean
}

const SystemSearchText = createContext<string | undefined>(undefined)

/** Text of the tvOS search field on the search tab of the sidebar; undefined elsewhere (the screen draws its own). */
export function useSystemSearchText() {
  return useContext(SystemSearchText)
}

function SidebarTabsContent({ state, descriptors, actions }: NavigatorContentProps<SidebarTabOptions>) {
  const selected = state.routes[state.index]
  const routes = state.routes.filter((route) => !descriptors[route.key].options.hidden)
  // A tab's screen mounts on its first visit and then stays, as with the system tab bar. Names, not keys: the first
  // visit turns a tab's placeholder route into a real one with a new key, and the tab's native child must stay.
  const [visited, setVisited] = useState<ReadonlySet<string>>(() => new Set([selected.name]))
  if (!visited.has(selected.name)) setVisited(new Set(visited).add(selected.name))
  // SwiftUI knows the tabs' safe area (overscan and the sidebar), pages read it with useSafeAreaInsets.
  const windowInsets = useSafeAreaInsets()
  const [insets, setInsets] = useState<EdgeInsets>(windowInsets)
  const [searchText, setSearchText] = useState('')
  const tabs = routes.map((route) => {
    const { title = route.name, systemImage = 'circle', search } = descriptors[route.key].options
    return { key: route.name, title, systemImage, search }
  })
  const searchRoute = routes.find((route) => descriptors[route.key].options.search)
  return (
    <SidebarTabsView
      style={styles.fill}
      tabs={tabs}
      selectedKey={selected.name}
      onSelect={({ nativeEvent }) => actions.navigate(nativeEvent.key)}
      searchPrompt={searchRoute && descriptors[searchRoute.key].options.searchPrompt}
      onSearchText={({ nativeEvent }) => setSearchText(nativeEvent.text)}
      onSafeAreaInsets={({ nativeEvent }) => {
        const { top, left, bottom, right } = nativeEvent
        if (top !== insets.top || left !== insets.left || bottom !== insets.bottom || right !== insets.right) {
          setInsets({ top, left, bottom, right })
        }
      }}
    >
      {routes.map((route) => (
        <View key={route.name} collapsable={false} style={StyleSheet.absoluteFill}>
          <SafeAreaInsetsContext.Provider value={insets}>
            <SystemSearchText.Provider value={route === searchRoute ? searchText : undefined}>
              {visited.has(route.name) && descriptors[route.key].render()}
            </SystemSearchText.Provider>
          </SafeAreaInsetsContext.Provider>
        </View>
      ))}
    </SidebarTabsView>
  )
}

const styles = StyleSheet.create({ fill: { flex: 1 } })

/**
 * Apple TV navigation: the tvOS sidebar on the left (modules/apple-tv-tabs), as in the Apple TV app.
 * The router state holds only visited tabs, so the others get a placeholder route and descriptor keyed by their name,
 * as Expo Router's own tab navigators do; the sidebar lists every tab from the start.
 */
export const AppleTvTabs = createStandardRouterNavigator(SidebarTabsContent, TabRouter, {
  processDescriptors: (descriptors, state, describe) => {
    const missing = state.routeNames.filter((name) => !state.routes.some((route) => route.name === name))
    return { ...descriptors, ...Object.fromEntries(missing.map((name) => [name, describe({ key: undefined, name })])) }
  },
  processState: (state) => {
    const focusedKey = state.routes[state.index]?.key
    const routes = state.routeNames.map((name) => state.routes.find((route) => route.name === name) ?? { key: name, name })
    return {
      ...state,
      routes,
      index: Math.max(
        0,
        routes.findIndex((route) => route.key === focusedKey),
      ),
    }
  },
})
