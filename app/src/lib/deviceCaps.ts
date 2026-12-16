import { DEFAULT_CAPS, type DeviceCaps } from '@shared/deviceProfile'
import { probeDecoders } from '@/components/player/VideoSurface'
import { isTV } from '@/lib/tv'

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
    // Only matters for transcodes: TVs pass 5.1 to the receiver, phones get stereo.
    maxAudioChannels: isTV ? 6 : 2,
  }
}
