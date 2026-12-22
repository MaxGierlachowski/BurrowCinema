import { useMemo } from 'react'
import { View } from 'react-native'
import Svg, { Path, Rect } from 'react-native-svg'
// The core encoder only, pure JavaScript; the package entry pulls in renderers for Node and the browser.
import { create } from 'qrcode/lib/core/qrcode'
import { t } from '@shared/i18n'

const QUIET = 2 // light border in modules, scanners need it

/** Black on white QR code, drawn with one SVG path. */
export function QrCode({ value, size, label = t('QR Code für Quick Connect') }: { value: string; size: number; label?: string }) {
  const { count, path } = useMemo(() => {
    const { modules } = create(value, { errorCorrectionLevel: 'M' })
    let d = ''
    for (let y = 0; y < modules.size; y++) {
      for (let x = 0; x < modules.size; x++) {
        if (modules.get(y, x)) d += `M${x + QUIET} ${y + QUIET}h1v1h-1z`
      }
    }
    return { count: modules.size + QUIET * 2, path: d }
  }, [value])

  return (
    <View accessibilityLabel={label} style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox={`0 0 ${count} ${count}`}>
        <Rect width={count} height={count} fill="#ffffff" />
        <Path d={path} fill="#000000" />
      </Svg>
    </View>
  )
}
