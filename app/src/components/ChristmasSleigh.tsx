import { useCallback, useEffect, useState } from 'react'
import { StyleSheet, useWindowDimensions, View } from 'react-native'
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated'
import { isChristmasSeason } from '@shared/season'
import { Text } from '@/components/ui/text'
import { t } from '@shared/i18n'

const FLIGHT_MS = 9000
const FLAKES = 18
const FLAKE_LIFE = 0.35 // share of the flight a snowflake stays visible
const FIRST_MS = Number(process.env.EXPO_PUBLIC_SLEIGH_DELAY ?? 90) * 1000
const nextGap = () => (10 + Math.random() * 5) * 60_000

/** Sleigh path: from the right edge to beyond the left one, high up, on a gentle wave. */
function sleighAt(t: number, width: number, height: number) {
  'worklet'
  return { x: width + 40 - t * (width + 360), y: height * 0.14 + Math.sin(t * Math.PI * 3) * 14 }
}

function Flake({ index, t, width, height }: { index: number; t: SharedValue<number>; width: number; height: number }) {
  const born = ((index + 0.5) / FLAKES) * 0.85
  const size = 10 + (index % 3) * 4
  const style = useAnimatedStyle(() => {
    const age = t.value - born
    if (age < 0) return { opacity: 0 }
    // Dropped behind the sled, then drifting down and fading.
    const start = sleighAt(born, width, height)
    return {
      opacity: Math.max(0, 1 - age / FLAKE_LIFE),
      transform: [
        { translateX: start.x + 150 + Math.sin(age * 20 + index) * 8 },
        { translateY: start.y + 30 + age * height * 0.5 },
        { rotate: `${age * 400}deg` },
      ],
    }
  })
  return (
    <Animated.View style={[styles.item, style]}>
      <Text style={{ fontSize: size, color: '#ffffff' }}>❄</Text>
    </Animated.View>
  )
}

const SLEIGH_LABEL = t('Weihnachtsschlitten')

/** One crossing: reindeer, sled and Santa fly right to left and leave snowflakes behind. */
function Flight({ onDone }: { onDone: () => void }) {
  const { width, height } = useWindowDimensions()
  const t = useSharedValue(0)
  useEffect(() => {
    console.log('Burrow Cinema: sleigh takes off') // the TV smoke test waits for this line to take a picture
    t.value = withTiming(1, { duration: FLIGHT_MS, easing: Easing.linear })
    const timer = setTimeout(onDone, FLIGHT_MS * 1.2)
    return () => clearTimeout(timer)
  }, [t, onDone])
  const sleigh = useAnimatedStyle(() => {
    const { x, y } = sleighAt(t.value, width, height)
    return { transform: [{ translateX: x }, { translateY: y }, { rotate: `${Math.cos(t.value * Math.PI * 3) * -4}deg` }] }
  })
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {Array.from({ length: FLAKES }, (_, i) => (
        <Flake key={i} index={i} t={t} width={width} height={height} />
      ))}
      <Animated.View accessibilityLabel={SLEIGH_LABEL} style={[styles.item, styles.sleigh, sleigh]}>
        <Text style={styles.emoji}>🦌🦌</Text>
        <View>
          <Text style={[styles.emoji, styles.santa]}>🎅</Text>
          <Text style={styles.emoji}>🛷</Text>
        </View>
      </Animated.View>
    </View>
  )
}

/**
 * Easter egg for December: every 10 to 15 minutes a sleigh crosses the screen, above everything, also during
 * playback. Transform and opacity only, mounted just for the nine seconds of a flight.
 */
export function ChristmasSleigh() {
  const [flying, setFlying] = useState(false)
  // With reduced motion the system skips animations, the sleigh would only leave frozen snowflakes.
  const reducedMotion = useReducedMotion()
  useEffect(() => {
    if (!isChristmasSeason() || reducedMotion) return
    let timer: ReturnType<typeof setTimeout>
    const schedule = (delay: number) => {
      timer = setTimeout(() => {
        setFlying(true)
        schedule(nextGap())
      }, delay)
    }
    schedule(FIRST_MS)
    return () => clearTimeout(timer)
  }, [reducedMotion])
  const landed = useCallback(() => setFlying(false), [])
  return flying ? <Flight onDone={landed} /> : null
}

const styles = StyleSheet.create({
  item: { position: 'absolute', left: 0, top: 0 },
  sleigh: { flexDirection: 'row', alignItems: 'flex-end' },
  emoji: { fontSize: 36, lineHeight: 44 },
  santa: { position: 'absolute', top: -22, left: 10, fontSize: 28 },
})
