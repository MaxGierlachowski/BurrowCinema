import { Platform } from 'react-native'
import { DEFAULT_CAPS, type DeviceCaps } from '@shared/deviceProfile'
import { probeDecoders } from '@/components/player/VideoSurface'
import { TvPlayer } from '../../modules/tv-player'
import { isTV } from '@/lib/tv'

/**
 * AVPlayer. Sidecar subtitles are off because react-native-video 6.19 hangs on HLS with sidecar tracks; text
 * subtitles are burned in by the server instead.
 */
const APPLE = { player: 'avplayer', sidecarSubtitles: false } as const

const fallback = { hevc: DEFAULT_CAPS.hevc, av1: DEFAULT_CAPS.av1 }
let decoders: Promise<{ hevc: boolean; av1: boolean }> | undefined

/** Decoder support is probed once per app start. If the probe fails or hangs, HEVC counts as supported and AV1 not. */
export async function getDeviceCaps(allowAc3OnPhone: boolean): Promise<DeviceCaps> {
  decoders ??= Promise.race([
    probeDecoders(),
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Decoder probe timed out')), 2000)),
  ]).catch(() => fallback)
  return {
    ...DEFAULT_CAPS,
    ...(await decoders),
    isTV,
    // TVs pass Dolby Digital to the receiver; phones often play it silently, so it is opt in there.
    ac3: isTV || allowAc3OnPhone,
    // Apple TV passes Dolby Digital Plus 7.1.
    maxAudioChannels: isTV ? (Platform.OS === 'ios' ? 8 : 6) : 2,
    ...(Platform.OS === 'ios' && APPLE),
    // Apple TV knows whether the TV shows HDR right now; elsewhere it stays unknown.
    hdr: TvPlayer?.isHdrEligible(),
  }
}
