/** Media3 (ExoPlayer) on Android, AVPlayer on Apple; they differ in containers, HLS segments and subtitles. */
export type Player = 'media3' | 'avplayer'

/** What the device can decode itself. The app probes this (see app/src/lib/deviceCaps.ts); shared code only reads it. */
export type DeviceCaps = {
  player: Player
  isTV: boolean
  hevc: boolean
  av1: boolean
  ac3: boolean
  maxAudioChannels: number
  sidecarSubtitles: boolean
  /** Whether the screen shows HDR; undefined when the app cannot tell. */
  hdr?: boolean
}

export const DEFAULT_CAPS: DeviceCaps = {
  player: 'media3',
  isTV: false,
  hevc: true,
  av1: false,
  ac3: false,
  maxAudioChannels: 2,
  sidecarSubtitles: true,
}

export type DeviceProfile = Record<string, unknown>

const TEXT_SUBTITLES = ['srt', 'subrip', 'vtt', 'ttml']
const OTHER_TEXT_SUBTITLES = ['ass', 'ssa', 'sub', 'smi']
const IMAGE_SUBTITLES = ['pgssub', 'dvdsub', 'dvbsub', 'vobsub']

const list = (...codecs: (string | false)[]) => codecs.filter(Boolean).join(',')

/**
 * Jellyfin device profile for Media3 without FFmpeg. DTS, TrueHD and ALAC are never direct played:
 * the server then copies the video and only converts the audio.
 * Text subtitles are only offered as sidecar files (never Embed), so the player never has to map container track indexes.
 */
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

const APPLE_RANGES = [
  'SDR',
  'HDR10',
  'HDR10Plus',
  'HLG',
  'DOVI',
  'DOVIWithSDR',
  'DOVIWithHDR10',
  'DOVIWithHDR10Plus',
  'DOVIWithHLG',
  'DOVIWithEL',
  'DOVIWithELHDR10Plus',
].join('|')

/**
 * Profile for AVPlayer (Apple TV), after Jellyfin's own Swiftfin client: only MP4 and MOV play directly, everything
 * else (MKV) is remuxed to HLS with fMP4 segments, which Apple requires for HEVC. HEVC needs the hvc1 or dvh1 tag;
 * the server re-tags it when it remuxes. Text subtitles come as WebVTT inside the HLS stream (the system's subtitle
 * menu, nothing burned in); MP4 text tracks play as they are. Only image subtitles are burned in.
 */
function buildAvPlayerProfile(caps: DeviceCaps, maxBitrate: number): DeviceProfile {
  const video = list(caps.av1 && 'av1', caps.hevc && 'hevc', 'h264')
  const dolby = caps.ac3 && 'ac3,eac3'
  return {
    Name: 'BurrowCinema AVPlayer',
    MaxStaticBitrate: maxBitrate,
    MaxStreamingBitrate: maxBitrate,
    DirectPlayProfiles: [
      { Type: 'Video', Container: 'mp4,m4v', VideoCodec: video, AudioCodec: list('aac', dolby, 'alac,flac,mp3') },
      {
        Type: 'Video',
        Container: 'mov',
        VideoCodec: list(caps.hevc && 'hevc', 'h264'),
        AudioCodec: list('aac', dolby, 'alac,mp3,pcm_s16le,pcm_s24le'),
      },
    ],
    TranscodingProfiles: [
      {
        Type: 'Video',
        Context: 'Streaming',
        Protocol: 'hls',
        Container: 'mp4',
        VideoCodec: video,
        AudioCodec: list('aac', dolby, 'alac,flac'),
        MaxAudioChannels: String(caps.maxAudioChannels),
        MinSegments: 2,
        BreakOnNonKeyFrames: true,
        EnableSubtitlesInManifest: true,
      },
    ],
    CodecProfiles: [
      {
        Type: 'Video',
        Codec: 'h264',
        Conditions: [
          { Condition: 'LessThanEqual', Property: 'VideoBitDepth', Value: '8', IsRequired: false },
          { Condition: 'NotEquals', Property: 'IsInterlaced', Value: 'true', IsRequired: false },
        ],
      },
      {
        Type: 'Video',
        Codec: 'hevc',
        Conditions: [
          { Condition: 'EqualsAny', Property: 'VideoProfile', Value: 'main|main 10', IsRequired: false },
          // Declared so the server keeps Dolby Vision and HDR (Swiftfin's list); tvOS tone maps itself on SDR TVs.
          { Condition: 'EqualsAny', Property: 'VideoRangeType', Value: APPLE_RANGES, IsRequired: false },
          { Condition: 'NotEquals', Property: 'IsInterlaced', Value: 'true', IsRequired: false },
          { Condition: 'EqualsAny', Property: 'VideoCodecTag', Value: 'hvc1|dvh1', IsRequired: true },
          { Condition: 'LessThanEqual', Property: 'VideoFramerate', Value: '60', IsRequired: true },
        ],
      },
    ],
    SubtitleProfiles: [
      { Format: 'mov_text', Method: 'Embed' },
      ...[...TEXT_SUBTITLES, ...OTHER_TEXT_SUBTITLES].map((Format) => ({ Format, Method: 'Hls' })),
      ...IMAGE_SUBTITLES.map((Format) => ({ Format, Method: 'Encode' })),
    ],
  }
}

/**
 * Profile for AetherEngine, the Apple TV app's second player (shared/playerChoice.ts): it reads the file itself, so
 * every common container, sound and subtitle plays directly; the video must go to the hardware decoder. Subtitle
 * files next to the film stay files (the engine loads them), everything else comes inside the film.
 */
export function buildAetherProfile(caps: DeviceCaps, maxBitrate: number): DeviceProfile {
  return {
    Name: 'BurrowCinema AetherEngine',
    MaxStaticBitrate: maxBitrate,
    MaxStreamingBitrate: maxBitrate,
    DirectPlayProfiles: [{ Type: 'Video', Container: 'mkv,mp4,m4v,mov,ts,webm', VideoCodec: list('h264', 'hevc', caps.av1 && 'av1') }],
    TranscodingProfiles: [],
    SubtitleProfiles: [
      ...TEXT_SUBTITLES.map((Format) => ({ Format, Method: 'External' })),
      ...[...TEXT_SUBTITLES, ...OTHER_TEXT_SUBTITLES, ...IMAGE_SUBTITLES].map((Format) => ({ Format, Method: 'Embed' })),
    ],
  }
}

export function buildDeviceProfile(caps: DeviceCaps, maxBitrate: number): DeviceProfile {
  const dolby = caps.ac3 && 'ac3,eac3'
  const subtitles = caps.sidecarSubtitles
    ? TEXT_SUBTITLES.map((Format) => ({ Format, Method: 'External' }))
    : [...TEXT_SUBTITLES, ...OTHER_TEXT_SUBTITLES].map((Format) => ({ Format, Method: 'Encode' }))
  if (caps.player === 'avplayer') return buildAvPlayerProfile(caps, maxBitrate)

  return {
    Name: 'BurrowCinema Media3',
    MaxStaticBitrate: maxBitrate,
    MaxStreamingBitrate: maxBitrate,
    DirectPlayProfiles: [
      {
        Type: 'Video',
        Container: 'mp4,m4v,mkv,webm,mov,ts',
        VideoCodec: list('h264', 'vp9', caps.hevc && 'hevc', caps.av1 && 'av1'),
        AudioCodec: list('aac,mp3,opus,vorbis,flac,pcm_s16le,pcm_s24le', dolby),
      },
    ],
    TranscodingProfiles: [
      {
        Type: 'Video',
        Context: 'Streaming',
        Protocol: 'hls',
        Container: 'ts',
        VideoCodec: list('h264', caps.hevc && 'hevc'),
        AudioCodec: list('aac,mp3', dolby),
        MaxAudioChannels: String(caps.maxAudioChannels),
        BreakOnNonKeyFrames: true,
      },
    ],
    CodecProfiles: [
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
    SubtitleProfiles: [...subtitles, ...IMAGE_SUBTITLES.map((Format) => ({ Format, Method: 'Encode' }))],
  }
}
