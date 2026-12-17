import type { DeviceCaps } from './deviceProfile'
import type { MediaSourceInfo, MediaStream } from './jellyfin'

/**
 * The two players of the Apple TV app, both under Apple's player UI: Apple's own (AVPlayer) and AetherEngine, which
 * reads the file on the device and hands AVPlayer what it can play. AetherEngine plays files directly that Apple's
 * player only gets converted by the server: DTS and TrueHD sound, picture subtitles, subtitles over HDR.
 */
export type AppleTvPlayer = 'avplayer' | 'aether'

/** The setting "Player": Automatisch, Immer Apple-Player, Immer AetherEngine. */
export type PlayerSetting = 'auto' | 'avplayer' | 'aether'

/** Which player plays and why, in words for the info panel ("Technik") and the playback log. */
export type PlayerChoice = { player: AppleTvPlayer; reason: string }

export const PLAYER_NAME: Record<AppleTvPlayer, string> = { avplayer: 'Apple-Player', aether: 'AetherEngine' }

/** Sound Apple's player plays without the server, as in its device profile (deviceProfile.ts). */
const APPLE_AUDIO = new Set(['aac', 'mp3', 'alac', 'flac'])
const DOLBY_AUDIO = new Set(['ac3', 'eac3'])

/** Picture subtitles; the server burns them into the picture for Apple's player. */
const PICTURE_SUBTITLES = new Set(['pgssub', 'pgs', 'hdmv_pgs_subtitle', 'dvdsub', 'dvd_subtitle', 'vobsub', 'dvbsub', 'dvb_subtitle'])

const codec = (stream?: MediaStream) => stream?.Codec?.toLowerCase() ?? ''

/**
 * AetherEngine hands H.264 and HEVC (AV1 where the Apple TV decodes it) to the hardware decoder. Anything else it
 * decodes in software, too slow on an Apple TV for films, so that stays with the server's conversion.
 */
export function engineDecodesVideo(source: MediaSourceInfo, caps: DeviceCaps) {
  const video = codec(source.MediaStreams?.find((m) => m.Type === 'Video'))
  return video === 'h264' || video === 'hevc' || (video === 'av1' && caps.av1)
}

/** PGS, DVD and DVB subtitles: pictures, drawn by the app over AetherEngine's video. */
export const isPictureSubtitle = (stream: MediaStream) =>
  PICTURE_SUBTITLES.has(codec(stream)) || (stream.IsTextSubtitleStream === false && !stream.IsExternal)

/** What Apple's player would need the server to convert, beyond repackaging; undefined when it plays as is. */
function serverConversion(source: MediaSourceInfo, tracks: SelectedTracks, caps: DeviceCaps) {
  const streams = source.MediaStreams ?? []
  const audio = streams.find((m) => m.Type === 'Audio' && m.Index === tracks.audioStreamIndex)
  const audioCodec = codec(audio)
  if (audio && !audio.IsExternal && audioCodec && !APPLE_AUDIO.has(audioCodec) && !(caps.ac3 && DOLBY_AUDIO.has(audioCodec))) {
    return `Ton ${audio.Codec?.toUpperCase()}`
  }
  const subtitle = streams.find((m) => m.Type === 'Subtitle' && m.Index === tracks.subtitleStreamIndex)
  if (subtitle && isPictureSubtitle(subtitle)) return `Bilduntertitel ${subtitle.Codec?.toUpperCase()}`
  const range = streams.find((m) => m.Type === 'Video')?.VideoRangeType ?? 'SDR'
  if (subtitle && caps.hdr && range !== 'SDR' && range !== 'Unknown') return 'Untertitel bei HDR'
  return undefined
}

export type SelectedTracks = { audioStreamIndex?: number; subtitleStreamIndex?: number }

/**
 * Which player plays the version with these tracks. Automatisch takes AetherEngine when Apple's player would need
 * the server to convert more than the container, and the video goes to the hardware decoder; otherwise Apple's
 * player, as before AetherEngine. A title AetherEngine cannot decode in hardware always goes to Apple's player.
 */
export function choosePlayer(source: MediaSourceInfo, tracks: SelectedTracks, caps: DeviceCaps, setting: PlayerSetting): PlayerChoice {
  if (setting === 'avplayer') return { player: 'avplayer', reason: 'Einstellung Immer Apple-Player' }
  if (!engineDecodesVideo(source, caps)) return { player: 'avplayer', reason: 'Video nur über den Server' }
  if (setting === 'aether') return { player: 'aether', reason: 'Einstellung Immer AetherEngine' }
  const conversion = serverConversion(source, tracks, caps)
  return conversion
    ? { player: 'aether', reason: `Automatisch: ${conversion} bräuchte sonst den Server` }
    : { player: 'avplayer', reason: 'Automatisch: nichts für den Server umzuwandeln' }
}
