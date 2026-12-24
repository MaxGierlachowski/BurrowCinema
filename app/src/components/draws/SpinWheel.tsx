import { router, type Href } from 'expo-router'
import { Dices, Info, RotateCw, X } from 'lucide-react-native'
import { useEffect, useRef, useState } from 'react'
import { Modal, useWindowDimensions, View } from 'react-native'
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withTiming, ZoomIn } from 'react-native-reanimated'
import Svg, { G, Path, Text as SvgText } from 'react-native-svg'
import type { DrawItem } from '@shared/draws'
import { itemLink } from '@shared/folders'
import { colors } from '@shared/theme'
import { labelRotation, pickIndex, segmentPath, spinRotation, WHEEL_SPIN_MS, wheelColor, wheelLabel } from '@shared/wheel'
import { BurrowMark } from '@/components/BurrowMark'
import { Poster } from '@/components/PosterCard'
import { Button } from '@/components/ui/button'
import { Text } from '@/components/ui/text'
import { haptic } from '@/lib/haptics'
import { useEntering } from '@/lib/useEntering'
import { t } from '@shared/i18n'

const R = 100

/** Full screen wheel with the selected titles: spins a few turns, eases out and shows the title it landed on. */
export function SpinWheel({ items, onClose }: { items: DrawItem[]; onClose: () => void }) {
  const { width } = useWindowDimensions()
  const size = Math.min(width - 48, 420)
  const rotation = useSharedValue(0)
  const [winner, setWinner] = useState<DrawItem>()
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const spin = () => {
    const index = pickIndex(items.length)
    setWinner(undefined)
    haptic.tap()
    rotation.value = withTiming(spinRotation(index, items.length, rotation.value), {
      duration: WHEEL_SPIN_MS,
      easing: Easing.bezier(0.12, 0.8, 0.1, 1),
    })
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      haptic.success()
      setWinner(items[index])
    }, WHEEL_SPIN_MS)
  }
  const spinRef = useRef(spin)
  useEffect(() => {
    spinRef.current()
    return () => clearTimeout(timer.current)
  }, [])

  const wheelStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation.value}deg` }] }))

  const winnerEntering = useEntering(ZoomIn.duration(400))
  const hintEntering = useEntering(FadeIn)

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View className="flex-1 items-center justify-center gap-8 bg-black/90 px-6">
        <Button variant="ghost" size="icon" icon={X} accessibilityLabel={t('Schließen')} onPress={onClose} className="absolute top-12 right-3" />
        <View style={{ width: size, height: size }}>
          <Animated.View style={[{ width: size, height: size }, wheelStyle]}>
            <Svg width={size} height={size} viewBox={`0 0 ${2 * R} ${2 * R}`}>
              {items.map((item, i) => {
                const color = wheelColor(i, items.length)
                return (
                  <G key={item.key}>
                    <Path d={segmentPath(i, items.length, R)} fill={color.fill} stroke={colors.background} strokeWidth={1} />
                    <SvgText
                      x={R * 1.58}
                      y={R + 3}
                      fill={color.text}
                      fontSize={items.length > 8 ? 7 : 9}
                      fontWeight="600"
                      textAnchor="middle"
                      transform={`rotate(${labelRotation(i, items.length)} ${R} ${R})`}
                    >
                      {wheelLabel(item.title)}
                    </SvgText>
                  </G>
                )
              })}
            </Svg>
          </Animated.View>
          {/* Hub and pointer stay still while the wheel turns. */}
          <View className="absolute inset-0 items-center justify-center" pointerEvents="none">
            <View className="size-14 items-center justify-center rounded-full border-4 border-primary bg-background">
              <BurrowMark size={26} color={colors.primary} />
            </View>
          </View>
          <View pointerEvents="none" className="absolute -top-3 w-full items-center">
            <Svg width={28} height={26} viewBox="0 0 28 26">
              <Path d="M0 0 H28 L14 26 Z" fill={colors.foreground} />
            </Svg>
          </View>
        </View>

        <View className="min-h-40 items-center">
          {winner ? (
            <Animated.View entering={winnerEntering} className="items-center gap-4">
              <View className="flex-row items-center gap-4">
                <View className="aspect-[2/3] w-20 overflow-hidden rounded-lg border-2 border-primary bg-muted">
                  <Poster src={winner.poster} title={winner.title} />
                </View>
                <View className="max-w-56">
                  <Text className="text-sm text-primary">{t('Heute schaut ihr')}</Text>
                  <Text className="text-2xl font-bold tracking-tight" numberOfLines={2}>
                    {winner.title}
                  </Text>
                  {winner.year && <Text className="text-sm text-muted-foreground">{winner.year}</Text>}
                </View>
              </View>
              <View className="flex-row gap-2">
                <Button
                  icon={Info}
                  onPress={() => {
                    onClose()
                    router.push(itemLink(winner) as Href)
                  }}
                >
                  Details
                </Button>
                <Button variant="secondary" icon={RotateCw} onPress={spin}>
                  {t('Nochmal drehen')}
                </Button>
              </View>
            </Animated.View>
          ) : (
            <Animated.View entering={hintEntering} className="flex-row items-center gap-2">
              <Dices size={18} color={colors.mutedForeground} />
              <Text className="text-muted-foreground">{t('Das Rad dreht sich …')}</Text>
            </Animated.View>
          )}
        </View>
      </View>
    </Modal>
  )
}
