import { LinearGradient } from 'expo-linear-gradient'
import type { LucideIcon } from 'lucide-react-native'
import { createContext, useContext, useRef, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated'
import { colors } from '@shared/theme'
import { BurrowMark } from '@/components/BurrowMark'
import { Icon } from '@/components/ui/icon'
import { Text } from '@/components/ui/text'
import { Focusable, TV } from '@/lib/tv'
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
  backgroundColor: colors.background,
  overflow: 'visible',
  zIndex: 10,
} as const

/** 0 collapsed (icon rail), 1 expanded (focus is in the sidebar). */
const Expanded = createContext<{ progress: SharedValue<number>; focusIn: () => void; focusOut: () => void } | null>(null)

/** Expands the sidebar while one of its items has the focus. Moving between items does not collapse it in between. */
export function SidebarProvider({ children }: { children: ReactNode }) {
  const progress = useSharedValue(0)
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
  return <Expanded.Provider value={{ progress, focusIn, focusOut }}>{children}</Expanded.Provider>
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
        <Text className="text-lg font-bold tracking-tight">BurrowCinema</Text>
      </Animated.View>
    </View>
  )
}

type Props = {
  icon: LucideIcon
  label: string
  /** Set by TabTrigger (asChild) on the active tab. */
  isFocused?: boolean
  onPress?: () => void
}

/** Entry of the TV sidebar: icon on the rail, label when expanded, cream pill while focused, amber when active. */
export function SidebarItem({ icon, label, isFocused, onPress }: Props) {
  const { progress, focusIn, focusOut } = useExpanded()
  const labelStyle = useAnimatedStyle(() => ({ opacity: progress.value }))
  return (
    <Focusable
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!isFocused }}
      focusStyle="none"
      onFocus={focusIn}
      onBlur={focusOut}
      // Called without the press event: TabTrigger handles a missing event, and TV presses may carry a partial one.
      onPress={() => onPress?.()}
      className="h-12 flex-row items-center gap-4 rounded-full"
      focusedClassName="bg-foreground"
      style={{ width: ITEM, paddingLeft: 12 }}
    >
      {({ focused }) => {
        const color = focused ? 'background' : isFocused ? 'primary' : 'mutedForeground'
        return (
          <>
            <Icon as={icon} color={color} size={24} />
            <Animated.View style={labelStyle}>
              <Text className={cn('text-base font-medium', focused ? 'text-background' : isFocused ? 'text-primary' : 'text-foreground')}>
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
