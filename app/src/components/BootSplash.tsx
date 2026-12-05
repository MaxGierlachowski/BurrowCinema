import * as SplashScreen from 'expo-splash-screen'
import { useEffect, useState } from 'react'
import { Image, StyleSheet, View } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated'
import Svg, { Circle, G, Path, Rect } from 'react-native-svg'
import { isChristmasSeason, SANTA_HAT as HAT } from '@shared/season'
import { colors } from '@shared/theme'

const SIZE = 120 // imageWidth of the native splash in app.json
/** splash-icon.png is the 24 unit mark with 1.33 units of padding; the hat uses the same box to sit on its ears. */
const VIEW_BOX = '-1.3333 -1.3333 26.6667 26.6667'
const HAT_MS = 1100

/**
 * Takes over from the native splash with the same picture as soon as JavaScript runs, so the app can show things the
 * native one cannot: in December a Santa hat drops onto the rabbit. Fades out once the app is ready.
 */
export function BootSplash({ ready }: { ready: boolean }) {
  const christmas = isChristmasSeason()
  const [minimumShown, setMinimumShown] = useState(!christmas)
  const [gone, setGone] = useState(false)
  const opacity = useSharedValue(1)
  const hat = useSharedValue(0)

  useEffect(() => {
    void SplashScreen.hideAsync()
    if (!christmas) return
    hat.value = withDelay(150, withSpring(1, { damping: 9, stiffness: 140 }))
    const timer = setTimeout(() => setMinimumShown(true), HAT_MS)
    return () => clearTimeout(timer)
  }, [christmas, hat])

  useEffect(() => {
    if (!ready || !minimumShown) return
    opacity.value = withTiming(0, { duration: 300 })
    const timer = setTimeout(() => setGone(true), 320)
    return () => clearTimeout(timer)
  }, [ready, minimumShown, opacity])

  const fade = useAnimatedStyle(() => ({ opacity: opacity.value }))
  const drop = useAnimatedStyle(() => ({ opacity: Math.min(1, hat.value * 2), transform: [{ translateY: (1 - hat.value) * -70 }] }))
  if (gone) return null

  return (
    <Animated.View pointerEvents={ready ? 'none' : 'auto'} style={[StyleSheet.absoluteFill, styles.root, fade]}>
      <View style={styles.mark}>
        <Image source={require('../../assets/images/splash-icon.png')} style={styles.mark} />
        {christmas && (
          <Animated.View style={[StyleSheet.absoluteFill, drop]}>
            <Svg width={SIZE} height={SIZE} viewBox={VIEW_BOX}>
              <G>
                <Path fill={HAT.red} d={HAT.cap} />
                <Rect
                  fill={HAT.white}
                  x={HAT.band.x}
                  y={HAT.band.y}
                  width={HAT.band.width}
                  height={HAT.band.height}
                  rx={HAT.band.rx}
                  transform={HAT.band.rotate}
                />
                <Circle fill={HAT.white} {...HAT.pompom} />
              </G>
            </Svg>
          </Animated.View>
        )}
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  root: { backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  mark: { width: SIZE, height: SIZE },
})
