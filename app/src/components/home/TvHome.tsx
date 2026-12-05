import { useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { Clapperboard, Tv } from 'lucide-react-native'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ScrollView, useWindowDimensions, View } from 'react-native'
import { useSession } from '@shared/hooks/useAuth'
import { getItem, type BaseItem } from '@shared/jellyfin'
import { HomeRows } from '@/components/home/HomeRows'
import { FeaturedBackdrop, FeaturedInfo, useHeroItem } from '@/components/home/TvHero'
import { Icon } from '@/components/ui/icon'
import { Text } from '@/components/ui/text'
import { feature, useFeatured } from '@/lib/featured'
import { qk } from '@/lib/queryKeys'
import { libraryHref } from '@/lib/routes'
import { Focusable, TV, tvScrollProps, useFocusMemory } from '@/lib/tv'

const LIBRARIES = [
  { type: 'Movie', label: 'Alle Filme', icon: Clapperboard },
  { type: 'Series', label: 'Alle Serien', icon: Tv },
] as const

// The hero takes the focus once per app start; afterwards the remembered card wins.
let heroFocused = false

/**
 * TV start screen as an immersive list: the top shows the featured title big over its backdrop, the rows slide up
 * underneath with the focused row right below it. Details of a card that keeps the focus are loaded ahead.
 */
export function TvHome() {
  const session = useSession()
  const queryClient = useQueryClient()
  const { height } = useWindowDimensions()
  const hero = useHeroItem()
  const featured = useFeatured() ?? hero
  const memory = useFocusMemory('home')
  // Once per app start Play takes the focus. Requested a moment after the hero shows: on a cold start Android may
  // already have put the default focus on the first sidebar entry.
  const [heroFocus, setHeroFocus] = useState(false)
  const hasHero = !!hero
  useEffect(() => {
    if (!hasHero || heroFocused) return
    heroFocused = true
    const timer = setTimeout(() => setHeroFocus(true), 400)
    return () => clearTimeout(timer)
  }, [hasHero])
  const focus = {
    preferred: memory.preferred,
    remember: (key: string) => {
      setHeroFocus(false)
      memory.remember(key)
    },
  }

  const prefetch = useRef<ReturnType<typeof setTimeout>>(undefined)
  const onFocusItem = useCallback(
    (item: BaseItem) => {
      feature(item)
      clearTimeout(prefetch.current)
      prefetch.current = setTimeout(() => {
        void queryClient.prefetchQuery({ queryKey: qk.item(item.Id), queryFn: () => getItem(session, item.Id), staleTime: 60_000 })
      }, 400)
    },
    [queryClient, session],
  )

  const heroHeight = Math.round(height * 0.42)
  return (
    <View className="flex-1 bg-background">
      <FeaturedBackdrop item={featured} height={Math.round(height * 0.72)} />
      <FeaturedInfo item={featured} hero={hero} height={heroHeight} preferredFocus={heroFocus} focus={focus} />
      <ScrollView {...tvScrollProps} className="flex-1" contentContainerStyle={{ paddingTop: 4, paddingBottom: height * 0.6 }}>
        <View style={{ paddingHorizontal: TV.safeX }}>
          <HomeRows focus={focus} onFocusItem={onFocusItem} snapOffset={0} />
        </View>
        <View scrollSnapOffset={0} collapsable={false} style={{ paddingHorizontal: TV.safeX }}>
          <Text className="text-xl font-semibold">Bibliotheken</Text>
          <View className="flex-row" style={{ gap: TV.gap, paddingVertical: TV.focusRoom }}>
            {LIBRARIES.map(({ type, label, icon }) => (
              <Focusable
                key={type}
                accessibilityLabel={label}
                preferredFocus={focus.preferred(type)}
                ringRadius={16}
                onPress={() => {
                  focus.remember(type)
                  router.push(libraryHref(type))
                }}
                className="h-24 w-64 flex-row items-center gap-4 rounded-2xl bg-card/90 px-6"
              >
                <Icon as={icon} size={28} color="primary" />
                <Text className="text-lg font-semibold">{label}</Text>
              </Focusable>
            ))}
          </View>
        </View>
      </ScrollView>
    </View>
  )
}
