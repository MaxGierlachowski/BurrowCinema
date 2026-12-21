import { AVPLAYER_AUDIO, type DeviceCaps, type PlayerKind } from './deviceProfile'
import type { MediaSourceInfo, MediaStream } from './jellyfin'
import { t } from './i18n'

/**
 * The two players of the Apple TV and iPhone app, both under Apple's player UI: Apple's own (AVPlayer) and AetherEngine, which
 * reads the file on the device and hands AVPlayer what it can play. AetherEngine plays files directly that Apple's
 * player only gets converted by the server: DTS and TrueHD sound, picture subtitles, subtitles over HDR.
 * (Android picks between ExoPlayer and mpv: shared/deviceProfile.ts choosePlayer.)
 */
export type ApplePlayerKind = Extract<PlayerKind, 'avplayer' | 'aether'>

/** Which player plays and why, in words for the info panel ("Technik") and the playback log. */
export type PlayerChoice = { player: PlayerKind; reason: string }

export const PLAYER_NAME: Record<ApplePlayerKind, string> = { avplayer: t('Apple-Player'), aether: 'AetherEngine' }


/** Picture subtitles; the server burns them into the picture for Apple's player. */
const PICTURE_SUBTITLES = new Set(['pgssub', 'pgs', 'hdmv_pgs_subtitle', 'dvdsub', 'dvd_subtitle', 'vobsub', 'dvbsub', 'dvb_subtitle'])

const codec = (stream?: MediaStream) => stream?.Codec?.toLowerCase() ?? ''

/**
 * AetherEngine hands H.264 and HEVC (AV1 where the device decodes it) to the hardware decoder. Anything else it
 * decodes in software into its own layer, which Apple's player UI cannot show, so that stays with the server's conversion.
 */
export function engineDecodesVideo(source: MediaSourceInfo, caps: DeviceCaps) {
  const video = codec(source.MediaStreams?.find((m) => m.Type === 'Video'))
  return video === 'h264' || video === 'hevc' || (video === 'av1' && caps.videoCodecs.includes('av1'))
}

/** PGS, DVD and DVB subtitles: pictures, drawn by the app over AetherEngine's video. */
export const isPictureSubtitle = (stream: MediaStream) =>
  PICTURE_SUBTITLES.has(codec(stream)) || (stream.IsTextSubtitleStream === false && !stream.IsExternal)

/** What Apple's player would need the server to convert, beyond repackaging; undefined when it plays as is. */
function serverConversion(source: MediaSourceInfo, tracks: SelectedTracks, caps: DeviceCaps) {
  const streams = source.MediaStreams ?? []
  const audio = streams.find((m) => m.Type === 'Audio' && m.Index === tracks.audioStreamIndex)
  const audioCodec = codec(audio)
  if (audio && !audio.IsExternal && audioCodec && !AVPLAYER_AUDIO.includes(audioCodec)) {
    return t`Ton ${audio.Codec?.toUpperCase()}`
  }
  const subtitle = streams.find((m) => m.Type === 'Subtitle' && m.Index === tracks.subtitleStreamIndex)
  if (subtitle && isPictureSubtitle(subtitle)) return t`Bilduntertitel ${subtitle.Codec?.toUpperCase()}`
  const range = streams.find((m) => m.Type === 'Video')?.VideoRangeType ?? 'SDR'
  if (subtitle && caps.hdr && range !== 'SDR' && range !== 'Unknown') return t('Untertitel bei HDR')
  return undefined
}

export type SelectedTracks = { audioStreamIndex?: number; subtitleStreamIndex?: number }

/**
 * Which player plays the version with these tracks. Automatisch takes AetherEngine when Apple's player would need
 * the server to convert more than the container, and the video goes to the hardware decoder; otherwise Apple's
 * player, as before AetherEngine. A title AetherEngine cannot decode in hardware always goes to Apple's player.
 */
export function chooseApplePlayer(source: MediaSourceInfo, tracks: SelectedTracks, caps: DeviceCaps, setting: 'auto' | PlayerKind): PlayerChoice {
  if (setting !== 'auto' && setting !== 'aether') return { player: 'avplayer', reason: t('Einstellung Immer Apple-Player') }
  if (!engineDecodesVideo(source, caps)) return { player: 'avplayer', reason: t('Video nur über den Server') }
  if (setting === 'aether') return { player: 'aether', reason: t('Einstellung Immer AetherEngine') }
  const conversion = serverConversion(source, tracks, caps)
  return conversion
    ? { player: 'aether', reason: t`Automatisch: ${conversion} bräuchte sonst den Server` }
    : { player: 'avplayer', reason: t('Automatisch: nichts für den Server umzuwandeln') }
}
