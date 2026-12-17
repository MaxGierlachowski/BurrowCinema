import { useCallback, useEffect, useRef, useState } from 'react'
import type { DeviceCaps, Player } from '@shared/deviceProfile'
import { JellyfinError, type BaseItem, type MediaSourceInfo, type Session } from '@shared/jellyfin'
import {
  applyTrackChoice,
  needsRenegotiation,
  PlaybackError,
  recallTracks,
  startPlayback,
  startTicksFor,
  stopTranscode,
  type PlaybackRequest,
  type PlaybackSettings,
  secondsToTicks,
  sourceToPlay,
  type ResolvedPlayback,
} from '@shared/playback'
import { choosePlayer, PLAYER_NAME, type AppleTvPlayer, type PlayerChoice } from '@shared/playerChoice'
import { takeHandoff } from '@/lib/cast'
import { getDeviceCaps } from '@/lib/deviceCaps'
import type { PlayParams } from '@/lib/routes'
import { isAppleTV } from '@/lib/tv'
import { ignore } from './time'

/** Remembered tracks are shared by all episodes of a series. */
export const trackKey = (item: BaseItem) => item.SeriesId ?? item.Id

export type TrackChange = { audioStreamIndex?: number; subtitleStreamIndex?: number }

const withoutUndefined = <T extends object>(value: T) =>
  Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as Partial<T>

// Our own errors are German; anything else (fetch's "Network request failed", broken JSON) is a connection problem.
export const errorText = (error: unknown) =>
  error instanceof PlaybackError || error instanceof JellyfinError ? error.message : 'Verbindung zu Jellyfin fehlgeschlagen'

/** Audio codecs the device profile direct plays (shared/deviceProfile.ts), AC 3 and E AC 3 only with caps.ac3. */
/** What each player decodes itself besides Dolby, as in the direct play audio of its device profile. */
const DIRECT_AUDIO: Record<Player, Set<string>> = {
  media3: new Set(['aac', 'mp3', 'opus', 'vorbis', 'flac', 'pcm_s16le', 'pcm_s24le']),
  avplayer: new Set(['aac', 'mp3', 'alac', 'flac']),
}
const DOLBY_AUDIO = new Set(['ac3', 'eac3'])

/**
 * Jellyfin only checks the selected audio track for direct play. Switching inside the player to a track the device
 * cannot decode (DTS, TrueHD, an external file) would play silently, so that switch goes to the server instead.
 */
function audioNeedsServer(current: ResolvedPlayback, caps: DeviceCaps, streamIndex?: number) {
  if (current.playMethod === 'Transcode' || streamIndex === undefined || streamIndex === current.audioStreamIndex) return false
  const stream = current.audioStreams.find((m) => m.Index === streamIndex)
  const codec = stream?.Codec?.toLowerCase()
  if (!stream) return false
  if (stream.IsExternal) return true
  return !!codec && !DIRECT_AUDIO[caps.player].has(codec) && !(caps.ac3 && DOLBY_AUDIO.has(codec))
}

/**
 * AetherEngine plays only the file itself. When the server offers it only converted (too high a bitrate for the
 * quality setting, a remote file), Apple's player takes the server's stream as before.
 */
async function startOnPlayer(session: Session, request: PlaybackRequest, choice: PlayerChoice) {
  const resolved = await startPlayback(session, request)
  if (request.target !== 'aether' || resolved.playMethod === 'DirectPlay') return { request, resolved, choice }
  const apple = { ...request, target: undefined }
  return { request: apple, resolved: await startPlayback(session, apple), choice: { player: 'avplayer', reason: 'Server spielt die Datei nicht direkt' } as const }
}

const targetFor = (player: AppleTvPlayer) => (player === 'aether' ? 'aether' : undefined)

/** Default tracks of a version when nothing was picked or remembered. */
const defaultTracks = (source: MediaSourceInfo | undefined) => ({
  audioStreamIndex: source?.DefaultAudioStreamIndex,
  subtitleStreamIndex: source?.DefaultSubtitleStreamIndex,
})

/**
 * Negotiates the stream (PlaybackInfo) and renegotiates at the current position when a track or the quality
 * needs it. A failing direct play gets exactly one retry as transcode before the error is shown.
 * On Apple TV it first picks the player (shared/playerChoice.ts); a failing AetherEngine gets one retry in Apple's
 * player at the same position.
 */
export function usePlaybackSession(session: Session, item: BaseItem | undefined, params: PlayParams, settings: PlaybackSettings) {
  const [playback, setPlayback] = useState<ResolvedPlayback>()
  const [player, setPlayer] = useState<PlayerChoice>()
  const [caps, setCaps] = useState<DeviceCaps>()
  const currentPlayer = useRef<PlayerChoice>({ player: 'avplayer', reason: '' })
  const notice = useRef<string | undefined>(undefined)
  const [error, setError] = useState<string>()
  const current = useRef<ResolvedPlayback | undefined>(undefined)
  const lastRequest = useRef<PlaybackRequest | undefined>(undefined)
  const fellBack = useRef(false)
  // Only the latest renegotiation may replace the stream (two quick changes, or leaving the player meanwhile).
  const generation = useRef(0)
  const latest = useRef({ item, params, settings })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    latest.current = { item, params, settings }
    current.current = playback
  })

  const itemId = item?.Id
  useEffect(() => {
    const { item, params, settings } = latest.current
    if (!item) return
    let cancelled = false
    ;(async () => {
      const caps = await getDeviceCaps(settings.allowAc3OnPhone)
      // Coming back from the Chromecast continues where it was.
      const handed = params.start === 'beginning' ? undefined : takeHandoff(item.Id)
      const resumeTicks = startTicksFor(item, params.start ?? 'resume', settings.resumeRewindSeconds)
      const startTicks = handed !== undefined ? secondsToTicks(handed) : resumeTicks
      const source = await sourceToPlay(session, item, params.mediaSourceId, { startTicks, maxBitrate: settings.maxBitrate, caps })
      const remembered = source ? applyTrackChoice(source, recallTracks(trackKey(item))) : {}
      const audioStreamIndex = params.audio ?? remembered.audioStreamIndex
      const subtitleStreamIndex = params.sub ?? remembered.subtitleStreamIndex
      const choice: PlayerChoice =
        isAppleTV && source
          ? choosePlayer(source, { ...defaultTracks(source), ...withoutUndefined({ audioStreamIndex, subtitleStreamIndex }) }, caps, settings.player)
          : { player: 'avplayer', reason: '' }
      const request: PlaybackRequest = {
        itemId: item.Id,
        mediaSourceId: source?.Id,
        startTicks,
        audioStreamIndex,
        subtitleStreamIndex,
        maxBitrate: settings.maxBitrate,
        caps,
        target: targetFor(choice.player),
      }
      const started = await startOnPlayer(session, request, choice)
      if (cancelled) return
      lastRequest.current = started.request
      currentPlayer.current = started.choice
      setCaps(caps)
      setPlayer(started.choice)
      setPlayback(started.resolved)
    })().catch((e) => !cancelled && setError(errorText(e)))
    return () => {
      cancelled = true
    }
  }, [session, itemId, attempt])

  useEffect(
    () => () => {
      generation.current++
    },
    [],
  )

  const renegotiate = useCallback(
    async (change: Partial<PlaybackRequest>, positionTicks: number, choice?: PlayerChoice) => {
      const old = current.current
      const base = lastRequest.current
      if (!old || !base) return
      const run = ++generation.current
      const request: PlaybackRequest = {
        ...base,
        mediaSourceId: old.mediaSource.Id,
        audioStreamIndex: old.audioStreamIndex,
        subtitleStreamIndex: old.subtitleStreamIndex,
        ...change,
        startTicks: positionTicks,
      }
      try {
        const started = await startOnPlayer(session, request, choice ?? currentPlayer.current)
        if (run !== generation.current) return
        if (old.playMethod === 'Transcode') stopTranscode(session, old.playSessionId).catch(ignore)
        lastRequest.current = started.request
        current.current = started.resolved
        currentPlayer.current = started.choice
        setPlayer(started.choice)
        setPlayback(started.resolved)
      } catch (e) {
        if (run === generation.current) setError(errorText(e))
      }
    },
    [session],
  )

  /** Audio or subtitle change: inside the player when possible, otherwise a new negotiation. */
  const changeTracks = useCallback(
    (change: TrackChange, positionTicks: number) => {
      const old = current.current
      if (!old) return
      const caps = lastRequest.current?.caps
      const server = needsRenegotiation(old, change) || (!!caps && audioNeedsServer(old, caps, change.audioStreamIndex))
      if (server) return void renegotiate(change, positionTicks)
      const next = { ...old, ...change }
      current.current = next
      setPlayback(next)
    },
    [renegotiate],
  )

  const changeQuality = useCallback(
    (maxBitrate: number, positionTicks: number) => {
      if (maxBitrate !== lastRequest.current?.maxBitrate) void renegotiate({ maxBitrate }, positionTicks)
    },
    [renegotiate],
  )

  /**
   * Called on a player error. Returns true when a retry was started: AetherEngine's stream goes to Apple's player,
   * a direct play to the server's conversion.
   */
  const fallback = useCallback(
    (positionTicks: number) => {
      if (fellBack.current || current.current?.playMethod !== 'DirectPlay') return false
      fellBack.current = true
      if (current.current.target === 'aether') {
        notice.current = `${PLAYER_NAME.aether} konnte nicht abspielen, weiter mit dem ${PLAYER_NAME.avplayer}`
        void renegotiate({ target: undefined }, positionTicks, { player: 'avplayer', reason: `Fehler in ${PLAYER_NAME.aether}` })
      } else void renegotiate({ enableDirectPlay: false }, positionTicks)
      return true
    },
    [renegotiate],
  )

  /** "Player" in the player: plays on with the other player at the position, for this title only. */
  const switchPlayer = useCallback(
    (to: AppleTvPlayer, positionTicks: number) => {
      if (to === (current.current?.target === 'aether' ? 'aether' : 'avplayer')) return
      void renegotiate({ target: targetFor(to) }, positionTicks, { player: to, reason: 'Im Player gewählt' })
    },
    [renegotiate],
  )

  const maxBitrate = lastRequest.current?.maxBitrate ?? settings.maxBitrate
  const retry = useCallback(() => {
    setError(undefined)
    fellBack.current = false
    setAttempt((n) => n + 1)
  }, [])

  /** A message for the viewer about the last change (the fallback), handed out once. */
  const takeNotice = useCallback(() => {
    const text = notice.current
    notice.current = undefined
    return text
  }, [])

  return { playback, player, caps, takeNotice, error, setError, changeTracks, changeQuality, fallback, switchPlayer, retry, maxBitrate }
}
