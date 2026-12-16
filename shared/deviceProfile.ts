import type { MediaSourceInfo } from './jellyfin'

/**
 * What the device can decode itself. The app probes this (see app/src/lib/deviceCaps.ts); shared code only reads it.
 * videoCodecs: Jellyfin codec names with a hardware decoder (ExoPlayer plays these).
 */
export type DeviceCaps = { isTV: boolean; videoCodecs: string[]; maxAudioChannels: number; sidecarSubtitles: boolean }

export const DEFAULT_CAPS: DeviceCaps = { isTV: false, videoCodecs: ['h264', 'hevc', 'vp9'], maxAudioChannels: 2, sidecarSubtitles: true }

/** The players in the app: ExoPlayer (Media3 with the FFmpeg audio decoders) and mpv. */
export type PlayerKind = 'exo' | 'mpv'

export type DeviceProfile = Record<string, unknown>

const TEXT_SUBTITLES = ['srt', 'subrip', 'vtt', 'ttml']
const OTHER_TEXT_SUBTITLES = ['ass', 'ssa', 'sub', 'smi']
const IMAGE_SUBTITLES = ['pgssub', 'dvdsub', 'dvbsub', 'vobsub']

/** Containers ExoPlayer reads and audio it decodes: on the device's decoders or, for DTS, TrueHD and the like, with FFmpeg. */
const EXO_CONTAINERS = ['mp4', 'm4v', 'mkv', 'webm', 'mov', 'ts']
export const EXO_AUDIO = ['aac', 'mp3', 'opus', 'vorbis', 'flac', 'alac', 'ac3', 'eac3', 'dts', 'truehd', 'mlp', 'pcm_s16le', 'pcm_s24le']

const list = (...codecs: (string | false)[]) => codecs.filter(Boolean).join(',')

/**
 * ExoPlayer plays a file when its container, video and audio are covered and the video is not 10 bit H.264 or pure
 * Dolby Vision. Everything else goes to mpv, which decodes in software where the device has no decoder.
 * Pure Dolby Vision (profile 5) stays with ExoPlayer: mpv would show it in wrong colors, so the server converts it.
 */
export function choosePlayer(source: MediaSourceInfo, caps: DeviceCaps, audioStreamIndex?: number): PlayerKind {
  const streams = source.MediaStreams ?? []
  const video = streams.find((m) => m.Type === 'Video')
  const audio = streams.find((m) => m.Index === audioStreamIndex) ?? streams.find((m) => m.Type === 'Audio')
  const codec = video?.Codec?.toLowerCase()
  if (video?.VideoRangeType === 'DOVI') return 'exo'
  const containerOk = (source.Container ?? '').split(',').some((c) => EXO_CONTAINERS.includes(c))
  const videoOk = !codec || (caps.videoCodecs.includes(codec) && !(codec === 'h264' && (video?.BitDepth ?? 8) > 8))
  const audioOk = !audio?.Codec || audio.IsExternal || EXO_AUDIO.includes(audio.Codec.toLowerCase())
  return containerOk && videoOk && audioOk ? 'exo' : 'mpv'
}

/**
 * Profile for a Chromecast with Google's Default Media Receiver: H.264 in MP4 and VP8/VP9 in WebM play directly,
 * everything else comes as HLS with H.264 and AAC.
 */
export function buildCastProfile(maxBitrate: number): DeviceProfile {
  return {
    Name: 'BurrowCinema Chromecast',
    MaxStaticBitrate: maxBitrate,
    MaxStreamingBitrate: maxBitrate,
    DirectPlayProfiles: [
      { Type: 'Video', Container: 'mp4,m4v,mov', VideoCodec: 'h264', AudioCodec: 'aac,mp3,flac,opus' },
      { Type: 'Video', Container: 'webm', VideoCodec: 'vp8,vp9', AudioCodec: 'opus,vorbis' },
    ],
    TranscodingProfiles: [
      {
        Type: 'Video',
        Context: 'Streaming',
        Protocol: 'hls',
        Container: 'ts',
        VideoCodec: 'h264',
        AudioCodec: 'aac,mp3',
        MaxAudioChannels: '2',
        BreakOnNonKeyFrames: true,
      },
    ],
    CodecProfiles: [
      {
        Type: 'Video',
        Codec: 'h264',
        Conditions: [
          { Condition: 'LessThanEqual', Property: 'VideoBitDepth', Value: '8', IsRequired: false },
          { Condition: 'LessThanEqual', Property: 'VideoLevel', Value: '42', IsRequired: false },
        ],
      },
    ],
    // Jellyfin converts other text subtitles to WebVTT; image subtitles need the transcode.
    SubtitleProfiles: [{ Format: 'vtt', Method: 'External' }, ...IMAGE_SUBTITLES.map((Format) => ({ Format, Method: 'Encode' }))],
  }
}

/** mpv plays every container and codec and draws every subtitle format itself. */
function buildMpvDirectPlay() {
  const formats = [...TEXT_SUBTITLES, ...OTHER_TEXT_SUBTITLES, ...IMAGE_SUBTITLES, 'webvtt']
  return {
    DirectPlayProfiles: [{ Type: 'Video' }],
    SubtitleProfiles: formats.flatMap((Format) => [
      { Format, Method: 'Embed' },
      { Format, Method: 'External' },
    ]),
  }
}

/**
 * Jellyfin device profile for the chosen player. ExoPlayer: text subtitles come as sidecar files, image subtitles
 * (PGS, DVD, DVB) stay in the file and are drawn by the player instead of being burned in on the server.
 * If neither works, the server transcodes to HLS with H.264 (or HEVC) for ExoPlayer.
 */
export function buildDeviceProfile(caps: DeviceCaps, maxBitrate: number, player: PlayerKind = 'exo'): DeviceProfile {
  const subtitles = caps.sidecarSubtitles
    ? TEXT_SUBTITLES.map((Format) => ({ Format, Method: 'External' }))
    : [...TEXT_SUBTITLES, ...OTHER_TEXT_SUBTITLES].map((Format) => ({ Format, Method: 'Encode' }))
  const hevc = caps.videoCodecs.includes('hevc')
  const exo = {
    DirectPlayProfiles: [
      {
        Type: 'Video',
        Container: EXO_CONTAINERS.join(','),
        VideoCodec: caps.videoCodecs.join(','),
        AudioCodec: EXO_AUDIO.join(','),
      },
    ],
    SubtitleProfiles: [
      ...subtitles,
      ...IMAGE_SUBTITLES.map((Format) => ({ Format, Method: 'Embed' })),
      ...IMAGE_SUBTITLES.map((Format) => ({ Format, Method: 'Encode' })),
    ],
  }

  return {
    Name: player === 'mpv' ? 'BurrowCinema mpv' : 'BurrowCinema Media3',
    MaxStaticBitrate: maxBitrate,
    MaxStreamingBitrate: maxBitrate,
    ...(player === 'mpv' ? buildMpvDirectPlay() : exo),
    TranscodingProfiles: [
      {
        Type: 'Video',
        Context: 'Streaming',
        Protocol: 'hls',
        Container: 'ts',
        VideoCodec: list('h264', hevc && 'hevc'),
        AudioCodec: 'aac,mp3,ac3,eac3',
        MaxAudioChannels: String(caps.maxAudioChannels),
        BreakOnNonKeyFrames: true,
      },
    ],
    CodecProfiles:
      player === 'mpv'
        ? []
        : [
            {
              Type: 'Video',
              Codec: 'h264',
              Conditions: [{ Condition: 'LessThanEqual', Property: 'VideoBitDepth', Value: '8', IsRequired: false }],
            },
            {
              // Only blocks pure Dolby Vision (profile 5); DV with an HDR10 or SDR base layer still plays.
              Type: 'Video',
              Codec: 'hevc',
              Conditions: [{ Condition: 'NotEquals', Property: 'VideoRangeType', Value: 'DOVI', IsRequired: true }],
            },
          ],
  }
}
