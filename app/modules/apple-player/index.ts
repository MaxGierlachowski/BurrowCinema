import { NativeModule, requireOptionalNativeModule } from 'expo'

/** Times in seconds. See ios/Records.swift. */
export type PlayerItem = {
  url: string
  startSeconds: number
  title: string
  subtitle?: string
  overview?: string
  artworkUrl?: string
  genre?: string
  contentRating?: string
  chapters?: { title: string; startSeconds: number }[]
  /** ISO 639 code, '' for off, undefined for the system choice. */
  subtitleLanguage?: string
  audioLanguage?: string
  /** How Jellyfin delivers it and why it converts, for the playback log. */
  playMethod?: string
  transcodeReasons?: string[]
  /** The file on the server, e.g. "mkv hevc/hev1 3840x1604 HDR10 62 Mbit/s, truehd 7.1". */
  source?: string
  /** 'aether': AetherEngine reads the file and plays it under the same player UI (shared/playerChoice.ts). */
  player?: 'avplayer' | 'aether'
  /** Why this player, for the playback log and the info panel. */
  playerReason?: string
  /** AetherEngine: sent with every request to the server (Authorization; the URL carries no token). */
  headers?: Record<string, string>
  /** AetherEngine: Jellyfin stream indexes (the container's) to start with; a picture subtitle is drawn by the app. */
  audioStreamIndex?: number
  subtitleStreamIndex?: number
  /** AetherEngine: subtitle files next to the film on the server; they join the system's subtitle menu. */
  subtitleFiles?: { url: string; label: string; language?: string }[]
  /** AetherEngine: DTS and TrueHD as FLAC (true) or Dolby Digital Plus 5.1. */
  losslessAudio?: boolean
  /** Shown for a few seconds once it plays, e.g. after a fallback to Apple's player. */
  notice?: string
}
export type PlayerMenu = { id: string; title: string; symbol?: string; options: { id: string; title: string; selected: boolean }[] }
export type UpNext = { title: string; subtitle?: string; artworkUrl?: string; transitionSeconds?: number; autoPlaySeconds?: number }

type Events = {
  onProgress: (e: { position: number; duration?: number; paused: boolean; buffering: boolean }) => void
  onEnd: () => void
  onClose: (e: { position?: number }) => void
  onError: (e: { message: string }) => void
  onMenu: (e: { menu: string; option: string }) => void
  onSkip: (e: { id: string }) => void
  onNext: () => void
  onTracks: (e: { kind: 'audio' | 'subtitle'; language?: string; off: boolean }) => void
}

declare class ApplePlayerModule extends NativeModule<Events> {
  /** The User-Agent of the player's requests; a request sent ahead for the player uses it too (warmUpHls). */
  readonly userAgent: string
  isHdrEligible(): boolean
  /** Pixel height of the screen (Apple TV: the TV's output mode), 0 when unknown. */
  screenPixelHeight(): Promise<number>
  present(item: PlayerItem): Promise<void>
  load(item: PlayerItem): Promise<void>
  setMenus(menus: PlayerMenu[]): Promise<void>
  setSkip(skip: { id: string; title: string } | null): Promise<void>
  setUpNext(upNext: UpNext | null): Promise<void>
  /** AetherEngine: the picture subtitle with this Jellyfin stream index, -1 for none. */
  selectSubtitle(streamIndex: number): Promise<void>
  seek(seconds: number): Promise<void>
  dismiss(): Promise<void>
}

/** Apple's own player on Apple TV and iPhone (AVPlayerViewController); null on Android. */
export const ApplePlayer = requireOptionalNativeModule<ApplePlayerModule>('ApplePlayer')
