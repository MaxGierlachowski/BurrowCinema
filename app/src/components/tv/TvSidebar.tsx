import { LinearGradient } from 'expo-linear-gradient'
import type { LucideIcon } from 'lucide-react-native'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { findNodeHandle, StyleSheet, View } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated'
import { colors } from '@shared/theme'
import { BurrowMark } from '@/components/BurrowMark'
import { Icon } from '@/components/ui/icon'
import { Text } from '@/components/ui/text'
import { Focusable, TV, type ViewRef } from '@/lib/tv'
import { cn } from '@/lib/utils'

const EXPANDED = 248
const ITEM = EXPANDED - 24
const TIMING = { duration: 220 }

/** TabList is not styled by Uniwind (TabTriggers must be its direct children), so the rail style is plain. */
export const sidebarStyle = {
  width: TV.rail,
  flexDirection: 'column',
  justifyContent: 'flex-start',
  gap: 6,
  paddingTop: TV.safeY + 8,
  paddingLeft: 12,
  height: '100%',
  backgroundColor: colors.background,
  overflow: 'visible',
  zIndex: 10,
} as const

type Sidebar = {
  /** 0 collapsed (icon rail), 1 expanded (focus is in the sidebar). */
  progress: SharedValue<number>
  focusIn: () => void
  focusOut: () => void
  /** Native handles of the items, so up and down always go to the neighbour entry. */
  handles: Record<number, number | null>
  register: (index: number, handle: number | null) => void
}
const Expanded = createContext<Sidebar | null>(null)

/** Expands the sidebar while one of its items has the focus. Moving between items does not collapse it in between. */
export function SidebarProvider({ children }: { children: ReactNode }) {
  const progress = useSharedValue(0)
  const [handles, setHandles] = useState<Record<number, number | null>>({})
  const register = useCallback(
    (index: number, handle: number | null) => setHandles((all) => (all[index] === handle ? all : { ...all, [index]: handle })),
    [],
  )
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const focusIn = () => {
    clearTimeout(timer.current)
    progress.value = withTiming(1, TIMING)
  }
  const focusOut = () => {
    timer.current = setTimeout(() => {
      progress.value = withTiming(0, TIMING)
    }, 50)
  }
  return <Expanded.Provider value={{ progress, focusIn, focusOut, handles, register }}>{children}</Expanded.Provider>
}

function useExpanded() {
  const value = useContext(Expanded)
  if (!value) throw new Error('SidebarProvider fehlt')
  return value
}

/** Panel behind the items: the rail grows to the full width and a scrim darkens the page while expanded. */
export function SidebarPanel() {
  const { progress } = useExpanded()
  const panel = useAnimatedStyle(() => ({ width: TV.rail + (EXPANDED - TV.rail) * progress.value }))
  const scrim = useAnimatedStyle(() => ({ opacity: progress.value }))
  return (
    <>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.card }, panel]} />
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, bottom: 0, left: EXPANDED, width: 280 }, scrim]}>
        <LinearGradient
          colors={[`${colors.background}e6`, `${colors.background}00`]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </>
  )
}

/** Brand mark on the rail, the name fades in when the sidebar expands. */
export function SidebarLogo() {
  const { progress } = useExpanded()
  const label = useAnimatedStyle(() => ({ opacity: progress.value }))
  return (
    <View className="mb-6 h-12 flex-row items-center gap-4" style={{ width: ITEM, paddingLeft: 12 }}>
      <BurrowMark size={24} color={colors.primary} />
      <Animated.View style={label}>
        <Text className="text-lg font-bold tracking-tight">Burrow Cinema</Text>
      </Animated.View>
    </View>
  )
}

type Props = {
  icon: LucideIcon
  label: string
  /** Position in the sidebar, for the up and down chain. */
  index: number
  /** Set by TabTrigger (asChild) on the active tab. */
  isFocused?: boolean
  onPress?: () => void
}

/** Entry of the TV sidebar: icon on the rail, label when expanded, cream pill while focused, amber when active. */
export function SidebarItem({ icon, label, index, isFocused, onPress }: Props) {
  const { progress, focusIn, focusOut, handles, register } = useExpanded()
  const labelStyle = useAnimatedStyle(() => ({ opacity: progress.value }))
  const ref = useRef<ViewRef>(null)
  useEffect(() => {
    register(index, findNodeHandle(ref.current) ?? null)
  }, [index, register])
  const self = handles[index] ?? undefined
  return (
    <Focusable
      ref={ref}
      nextFocusUp={handles[index - 1] ?? self}
      nextFocusDown={handles[index + 1] ?? self}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!isFocused }}
      focusStyle="none"
      onFocus={focusIn}
      onBlur={focusOut}
      // Called without the press event: TabTrigger handles a missing event, and TV presses may carry a partial one.
      onPress={() => onPress?.()}
      // Only the icon is the focusable box: a full width item would reach under the page and steal Down/Up there.
      className="size-12 items-center justify-center"
    >
      {({ focused }) => {
        const color = focused ? 'background' : isFocused ? 'primary' : 'mutedForeground'
        return (
          <>
            {focused && <View className="absolute top-0 left-0 h-12 rounded-full bg-foreground" style={{ width: ITEM }} />}
            <Icon as={icon} color={color} size={24} />
            <Animated.View
              pointerEvents="none"
              className="absolute top-0 bottom-0 justify-center"
              style={[{ left: 52, width: ITEM - 64 }, labelStyle]}
            >
              <Text
                className={cn('text-base font-medium', focused ? 'text-background' : isFocused ? 'text-primary' : 'text-foreground')}
                numberOfLines={1}
              >
                {label}
              </Text>
            </Animated.View>
            {isFocused && !focused && <View className="absolute top-3 bottom-3 -left-3 w-1 rounded-full bg-primary" />}
          </>
        )
      }}
    </Focusable>
  )
}
