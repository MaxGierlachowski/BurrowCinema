/**
 * ExoPlayer (react-native-video with the FFmpeg audio decoders). The only file that imports the video library;
 * MpvSurface offers the same interface for mpv.
 */
import { useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react'
import { Platform, StyleSheet } from 'react-native'
import Video, {
  SelectedTrackType,
  TextTrackType,
  VideoDecoderProperties,
  ViewType,
  type ISO639_1,
  type ReactVideoSource,
  type VideoRef,
} from 'react-native-video'
import type { PlaybackSettings, SubtitleTrack } from '@shared/playback'
import { isTV } from '@/lib/tv'
import { t } from '@shared/i18n'

export type ResizeMode = 'contain' | 'cover' | 'stretch'
export type VideoSurfaceHandle = { seek: (seconds: number) => void; enterPip: () => void }

type Props = {
  uri: string
  headers: Record<string, string>
  /** HLS transcode; the URL alone does not always tell the player. */
  isHls?: boolean
  startSeconds: number
  textTracks: SubtitleTrack[]
  /** 'jf-<Index>' of the sidecar subtitle to show, undefined = off. */
  selectedSubtitleTitle?: string
  /** Position among the file's own subtitle tracks (PGS and other image subtitles), used without a sidecar title. */
  embeddedSubtitlePosition?: number
  /** Position among the container's audio tracks (audioTrackPosition), undefined = player default. */
  audioTrackPosition?: number
  paused: boolean
  rate: number
  resizeMode: ResizeMode
  subtitleSize: PlaybackSettings['subtitleSize']
  /** Enter picture in picture when the app is left. */
  pip: boolean
  onLoad: (e: { duration: number; currentTime: number }) => void
  onProgress: (seconds: number) => void
  onPlayingChange?: (playing: boolean) => void
  onBuffering: (buffering: boolean) => void
  onEnd: () => void
  onError: (message: string) => void
  onPipChange?: (active: boolean) => void
  ref?: Ref<VideoSurfaceHandle>
}

const MIME_TYPES: Record<NonNullable<SubtitleTrack['mimeType']>, TextTrackType> = {
  'application/x-subrip': TextTrackType.SUBRIP,
  'text/vtt': TextTrackType.VTT,
  'application/ttml+xml': TextTrackType.TTML,
}

const FONT_SIZE: Record<PlaybackSettings['subtitleSize'], number> = { small: 16, medium: 20, large: 26, xlarge: 34 }

export function VideoSurface(props: Props) {
  const { uri, headers, isHls, startSeconds, textTracks, selectedSubtitleTitle, audioTrackPosition, subtitleSize, ref } = props
  const video = useRef<VideoRef>(null)
  // Android 12+ keeps "enter PiP on leave" per activity, and a released player (the previous episode) turns it off.
  // Applying it only after this player loaded switches it back on for this one.
  const [loaded, setLoaded] = useState(false)

  useImperativeHandle(ref, () => ({
    // The library's seek rejects (unhandled) for NaN.
    seek: (seconds) => {
      if (Number.isFinite(seconds)) video.current?.seek(seconds)
    },
    enterPip: () => video.current?.enterPictureInPicture(),
  }))

  // A new source object reloads the stream, so it only changes with the URL or the sidecar list.
  const source = useMemo<ReactVideoSource>(
    () => ({
      uri,
      headers,
      type: isHls ? 'm3u8' : undefined,
      startPosition: Math.round(startSeconds * 1000),
      textTracks: textTracks.flatMap((t) =>
        t.mimeType ? [{ title: t.title, language: (t.language ?? 'und') as ISO639_1, type: MIME_TYPES[t.mimeType], uri: t.uri }] : [],
      ),
      // TVs have little RAM: a shorter buffer than ExoPlayer's default (up to 50 s) keeps 4K remuxes from running out of memory.
      bufferConfig: isTV
        ? { minBufferMs: 15_000, maxBufferMs: 30_000, bufferForPlaybackMs: 2500, bufferForPlaybackAfterRebufferMs: 5000, cacheSizeMB: 0 }
        : undefined,
    }),
    [uri, headers, isHls, startSeconds, textTracks],
  )
  const { embeddedSubtitlePosition } = props
  const textTrack = useMemo(() => {
    if (selectedSubtitleTitle) return { type: SelectedTrackType.TITLE, value: selectedSubtitleTitle }
    if (embeddedSubtitlePosition !== undefined && embeddedSubtitlePosition >= 0) return { type: SelectedTrackType.INDEX, value: embeddedSubtitlePosition }
    return { type: SelectedTrackType.DISABLED }
  }, [selectedSubtitleTitle, embeddedSubtitlePosition])
  const audioTrack = useMemo(() => {
    if (audioTrackPosition === undefined || audioTrackPosition < 0) return undefined
    return { type: SelectedTrackType.INDEX, value: audioTrackPosition }
  }, [audioTrackPosition])
  const subtitleStyle = useMemo(() => ({ fontSize: FONT_SIZE[subtitleSize] }), [subtitleSize])

  return (
    <Video
      ref={video}
      source={source}
      style={StyleSheet.absoluteFill}
      controls={false}
      viewType={ViewType.SURFACE}
      focusable={isTV ? false : undefined}
      paused={props.paused}
      rate={props.rate}
      resizeMode={props.resizeMode}
      selectedTextTrack={textTrack}
      selectedAudioTrack={audioTrack}
      subtitleStyle={subtitleStyle}
      enterPictureInPictureOnLeave={props.pip && loaded}
      playInBackground={false}
      progressUpdateInterval={1000}
      shutterColor="black"
      onLoad={(e) => {
        setLoaded(true)
        props.onLoad({ duration: e.duration, currentTime: e.currentTime })
      }}
      onProgress={(e) => props.onProgress(e.currentTime)}
      onPlaybackStateChanged={(e) => props.onPlayingChange?.(e.isPlaying)}
      onBuffer={(e) => props.onBuffering(e.isBuffering)}
      onEnd={props.onEnd}
      onError={(e) => props.onError(e.error.errorString ?? e.error.localizedDescription ?? e.error.errorCode ?? t('Unbekannter Fehler'))}
      onPictureInPictureStatusChanged={(e) => props.onPipChange?.(e.isActive)}
    />
  )
}

const MIMES: Record<string, string> = {
  hevc: 'video/hevc',
  vp9: 'video/x-vnd.on2.vp9',
  vp8: 'video/x-vnd.on2.vp8',
  mpeg2video: 'video/mpeg2',
  mpeg4: 'video/mp4v-es',
  vc1: 'video/wvc1',
}

/** Jellyfin names of the video codecs this device decodes at 1080p (Android only). H.264 always works. */
export async function probeDecoders() {
  if (Platform.OS !== 'android') return ['h264', 'hevc']
  const found = await Promise.all(
    Object.entries(MIMES).map(async ([codec, mime]) =>
      (await VideoDecoderProperties.isCodecSupported(mime, 1920, 1080)) !== 'unsupported' ? codec : undefined,
    ),
  )
  // react-native-video 6.19.3 swaps the answers on Android 10+ (VideoDecoderInfoModule: hardware -> 'software' and
  // software -> 'hardware'); below Android 10 every decoder it finds is 'software'. So a hardware AV1 decoder reads
  // 'software' on Android 10+, and the software decoder every device ships must not count.
  const av1 = await VideoDecoderProperties.isCodecSupported('video/av01', 1920, 1080)
  const av1Hardware = typeof Platform.Version === 'number' && Platform.Version >= 29 && av1 === 'software'
  return ['h264', ...found.filter((c) => c !== undefined), ...(av1Hardware ? ['av1'] : [])]
}
