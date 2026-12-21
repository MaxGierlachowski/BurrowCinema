import { LinearGradient } from 'expo-linear-gradient'
import { Pause, PictureInPicture2, Play, RotateCcw, RotateCw, SkipBack, SkipForward, X } from 'lucide-react-native'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { colors } from '@shared/theme'
import { Button } from '@/components/ui/button'
import { CastButton } from '@/lib/cast'
import { Clock, PanelButtons, skipTarget, Title } from './ControlsParts'
import { SeekBar } from './SeekBar'
import type { ControlsProps } from './types'
import { t } from '@shared/i18n'

/** Touch controls. Empty areas let taps through to the layer below, which hides the controls. */
export function PhoneControls(props: ControlsProps) {
  const { paused, position, duration, skipSeconds, onTogglePlay, onSeek } = props
  const insets = useSafeAreaInsets()
  const padding = { paddingLeft: insets.left + 16, paddingRight: insets.right + 16 }

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <LinearGradient
        pointerEvents="none"
        colors={['#000000b3', '#00000000', '#00000000', '#000000cc']}
        locations={[0, 0.3, 0.6, 1]}
        style={StyleSheet.absoluteFill}
      />

      <View pointerEvents="box-none" className="flex-row items-center gap-3" style={[padding, { paddingTop: insets.top + 8 }]}>
        <Button variant="ghost" size="icon" icon={X} accessibilityLabel={t('Player schließen')} onPress={props.onClose} />
        <Title title={props.title} subtitle={props.subtitle} />
        <Clock position={position} duration={duration} rate={props.rate} />
        <CastButton />
        {props.onPip && (
          <Button variant="ghost" size="icon" icon={PictureInPicture2} accessibilityLabel={t('Bild in Bild')} onPress={props.onPip} />
        )}
      </View>

      <View pointerEvents="box-none" className="absolute inset-0 flex-row items-center justify-center gap-8">
        {props.onPrevious && (
          <Button variant="ghost" size="icon-lg" icon={SkipBack} accessibilityLabel={t('Vorherige Folge')} onPress={props.onPrevious} />
        )}
        <Button
          variant="ghost"
          size="icon-lg"
          icon={RotateCcw}
          accessibilityLabel={t`${skipSeconds} Sekunden zurück`}
          onPress={() => onSeek(Math.max(0, position - skipSeconds))}
        />
        <Button
          size="icon-lg"
          icon={props.buffering ? undefined : paused ? Play : Pause}
          accessibilityLabel={paused ? t('Wiedergabe fortsetzen') : t('Wiedergabe pausieren')}
          onPress={onTogglePlay}
          className="size-16"
        >
          {props.buffering && <ActivityIndicator color={colors.primaryForeground} />}
        </Button>
        <Button
          variant="ghost"
          size="icon-lg"
          icon={RotateCw}
          accessibilityLabel={t`${skipSeconds} Sekunden vor`}
          onPress={() => onSeek(skipTarget(position, skipSeconds, duration))}
        />
        {props.onNext && (
          <Button variant="ghost" size="icon-lg" icon={SkipForward} accessibilityLabel={t('Nächste Folge')} onPress={props.onNext} />
        )}
      </View>

      <View pointerEvents="box-none" className="mt-auto gap-1" style={[padding, { paddingBottom: insets.bottom + 8 }]}>
        <SeekBar
          position={position}
          duration={duration}
          chapters={props.chapters}
          trickplay={props.trickplay}
          step={skipSeconds}
          onSeek={onSeek}
          onScrub={props.onScrub}
        />
        <PanelButtons panels={props.panels} onPanel={props.onPanel} />
      </View>
    </View>
  )
}
