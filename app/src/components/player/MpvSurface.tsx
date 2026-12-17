/**
 * mpv (app/modules/mpv-player) for files ExoPlayer cannot decode. Same interface as VideoSurface, without picture
 * in picture. The stream and subtitle URLs carry the token, so no headers are needed.
 */
import { requireNativeView } from 'expo'
import { useImperativeHandle, useRef, type ComponentType, type Ref } from 'react'
import { StyleSheet, type ViewProps } from 'react-native'
import type { PlaybackSettings } from '@shared/playback'
import { isTV } from '@/lib/tv'
import type { ResizeMode, VideoSurfaceHandle } from './VideoSurface'

type NativeEvent<T> = { nativeEvent: T }
type NativeProps = ViewProps & {
  uri: string
  startSeconds: number
  paused: boolean
  rate: number
  audioTrack: number
  subtitleTrack: number
  subtitleUrl?: string
  subtitleScale: number
  resizeMode: ResizeMode
  lowMemory: boolean
  onLoad: (e: NativeEvent<{ duration: number; currentTime: number }>) => void
  onProgress: (e: NativeEvent<{ currentTime: number }>) => void
  onBuffering: (e: NativeEvent<{ buffering: boolean }>) => void
  onPlayingChange: (e: NativeEvent<{ playing: boolean }>) => void
  onEnd: () => void
  onError: (e: NativeEvent<{ message: string }>) => void
}
type NativeHandle = { seek: (seconds: number) => Promise<void> }

const NativeMpv = requireNativeView('MpvPlayer') as ComponentType<NativeProps & { ref?: Ref<NativeHandle> }>

const SUBTITLE_SCALE: Record<PlaybackSettings['subtitleSize'], number> = { small: 0.8, medium: 1, large: 1.3, xlarge: 1.7 }

type Props = {
  uri: string
  startSeconds: number
  /** Position among the file's audio tracks, undefined = mpv's choice. */
  audioTrackPosition?: number
  /** Position among the file's own subtitle tracks, or an external subtitle file; neither = off. */
  embeddedSubtitlePosition?: number
  subtitleUrl?: string
  paused: boolean
  rate: number
  resizeMode: ResizeMode
  subtitleSize: PlaybackSettings['subtitleSize']
  onLoad: (e: { duration: number; currentTime: number }) => void
  onProgress: (seconds: number) => void
  onPlayingChange?: (playing: boolean) => void
  onBuffering: (buffering: boolean) => void
  onEnd: () => void
  onError: (message: string) => void
  ref?: Ref<VideoSurfaceHandle>
}

// mpv numbers tracks per type from 1.
const trackId = (position?: number) => (position !== undefined && position >= 0 ? position + 1 : undefined)

export function MpvSurface({ ref, ...props }: Props) {
  const mpv = useRef<NativeHandle>(null)

  useImperativeHandle(ref, () => ({
    seek: (seconds) => {
      if (Number.isFinite(seconds)) mpv.current?.seek(seconds).catch(() => undefined)
    },
    enterPip: () => undefined,
  }))

  return (
    <NativeMpv
      ref={mpv}
      style={StyleSheet.absoluteFill}
      focusable={isTV ? false : undefined}
      uri={props.uri}
      startSeconds={props.startSeconds}
      paused={props.paused}
      rate={props.rate}
      audioTrack={trackId(props.audioTrackPosition) ?? -1}
      subtitleTrack={trackId(props.embeddedSubtitlePosition) ?? 0}
      subtitleUrl={props.subtitleUrl}
      subtitleScale={SUBTITLE_SCALE[props.subtitleSize]}
      resizeMode={props.resizeMode}
      lowMemory={isTV}
      onLoad={(e) => props.onLoad(e.nativeEvent)}
      onProgress={(e) => props.onProgress(e.nativeEvent.currentTime)}
      onBuffering={(e) => props.onBuffering(e.nativeEvent.buffering)}
      onPlayingChange={(e) => props.onPlayingChange?.(e.nativeEvent.playing)}
      onEnd={props.onEnd}
      onError={(e) => props.onError(e.nativeEvent.message)}
    />
  )
}
