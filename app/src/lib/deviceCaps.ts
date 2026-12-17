import { Platform } from 'react-native'
import { DEFAULT_CAPS, type DeviceCaps } from '@shared/deviceProfile'
import { probeDecoders } from '@/components/player/VideoSurface'
import { ApplePlayer } from '../../modules/apple-player'
import { isTV } from '@/lib/tv'

/**
 * AVPlayer. Sidecar subtitles are off because react-native-video 6.19 hangs on HLS with sidecar tracks; text
 * subtitles are burned in by the server instead.
 */
const APPLE = { apple: true, sidecarSubtitles: false } as const

let decoders: Promise<string[]> | undefined

/** Decoder support is probed once per app start. If the probe fails or hangs, the default list counts. */
export async function getDeviceCaps(): Promise<DeviceCaps> {
  decoders ??= Promise.race([
    probeDecoders(),
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Decoder probe timed out')), 2000)),
  ]).catch(() => DEFAULT_CAPS.videoCodecs)
  return {
    ...DEFAULT_CAPS,
    videoCodecs: await decoders,
    isTV,
    // Only matters for transcodes: TVs pass 5.1 to the receiver (Apple TV Dolby Digital Plus 7.1), phones get stereo.
    maxAudioChannels: isTV ? (Platform.OS === 'ios' ? 8 : 6) : 2,
    ...(Platform.OS === 'ios' && APPLE),
    // Apple's player knows whether the screen (the TV, the iPhone's display) shows HDR right now; on Android it stays unknown.
    hdr: ApplePlayer?.isHdrEligible(),
  }
}
