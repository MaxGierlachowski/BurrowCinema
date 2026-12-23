import { useCallback, useEffect, useRef, useState } from 'react'
import { mediaType, track } from '@shared/analytics'
import { AVPLAYER_AUDIO, basePlayer, choosePlayer, EXO_AUDIO, type DeviceCaps, type PlayerKind } from '@shared/deviceProfile'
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
import { chooseApplePlayer, PLAYER_NAME, type ApplePlayerKind, type PlayerChoice, type SelectedTracks } from '@shared/playerChoice'
import { takeHandoff } from '@/lib/cast'
import { getDeviceCaps } from '@/lib/deviceCaps'
import type { PlayParams } from '@/lib/routes'
import { ignore } from './time'
import { t } from '@shared/i18n'

/** Remembered tracks are shared by all episodes of a series. */
export const trackKey = (item: BaseItem) => item.SeriesId ?? item.Id

export type TrackChange = { audioStreamIndex?: number; subtitleStreamIndex?: number }

// Our own errors are German; anything else (fetch's "Network request failed", broken JSON) is a connection problem.
export const errorText = (error: unknown) =>
  error instanceof PlaybackError || error instanceof JellyfinError ? error.message : t('Verbindung zu Jellyfin fehlgeschlagen')

/**
 * Jellyfin only checks the selected audio track for direct play. Switching inside ExoPlayer or AVPlayer to a track it
 * cannot decode (an external file, a rare codec) would play silently, so that switch goes to a new negotiation
 * instead. mpv and AetherEngine play every track of the file.
 */
function audioNeedsServer(current: ResolvedPlayback, streamIndex?: number) {
  if (current.playMethod === 'Transcode' || streamIndex === undefined || streamIndex === current.audioStreamIndex) return false
  const stream = current.audioStreams.find((m) => m.Index === streamIndex)
  const codec = stream?.Codec?.toLowerCase()
  if (!stream) return false
  if (stream.IsExternal) return true
  if (!codec) return false
  if (current.player === 'exo') return !EXO_AUDIO.includes(codec)
  if (current.player === 'avplayer') return !AVPLAYER_AUDIO.includes(codec)
  return false
}

const withoutUndefined = <T extends object>(value: T) =>
  Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as Partial<T>

/**
 * The player for a version: on Apple TV and iPhone Apple's player or AetherEngine (shared/playerChoice.ts), on Android
 * ExoPlayer or mpv (shared/deviceProfile.ts choosePlayer), or the one set in Wiedergabe.
 */
function pickPlayer(source: MediaSourceInfo | undefined, tracks: SelectedTracks, caps: DeviceCaps, setting: PlaybackSettings['player']): PlayerChoice {
  if (!source) return { player: basePlayer(caps), reason: '' }
  const chosen = { audioStreamIndex: source.DefaultAudioStreamIndex, subtitleStreamIndex: source.DefaultSubtitleStreamIndex, ...withoutUndefined(tracks) }
  if (caps.apple) return chooseApplePlayer(source, chosen, caps, setting)
  return { player: setting !== 'auto' ? setting : choosePlayer(source, caps, chosen.audioStreamIndex), reason: '' }
}

/**
 * AetherEngine plays only the file itself. When the server offers it only converted (too high a bitrate for the
 * quality setting, a remote file), Apple's player takes the server's stream as before.
 */
async function startOnPlayer(session: Session, request: PlaybackRequest, choice: PlayerChoice) {
  const resolved = await startPlayback(session, request)
  if (request.player !== 'aether' || resolved.playMethod === 'DirectPlay') return { request, resolved, choice }
  const apple: PlaybackRequest = { ...request, player: 'avplayer' }
  return { request: apple, resolved: await startPlayback(session, apple), choice: { player: 'avplayer', reason: t('Server spielt die Datei nicht direkt') } as const }
}

/**
 * Negotiates the stream (PlaybackInfo) for the player that suits the file and renegotiates at the current position
 * when a track or the quality needs it. A failing direct play goes from ExoPlayer to mpv, from AetherEngine to Apple's
 * player (with a notice), and only when that fails too to a server transcode, before the error is shown.
 */
export function usePlaybackSession(session: Session, item: BaseItem | undefined, params: PlayParams, settings: PlaybackSettings) {
  const [playback, setPlayback] = useState<ResolvedPlayback>()
  const [player, setPlayer] = useState<PlayerChoice>()
  const [caps, setCaps] = useState<DeviceCaps>()
  const currentPlayer = useRef<PlayerChoice>({ player: 'exo', reason: '' })
  const notice = useRef<string | undefined>(undefined)
  const [error, setError] = useState<string>()
  const current = useRef<ResolvedPlayback | undefined>(undefined)
  const lastRequest = useRef<PlaybackRequest | undefined>(undefined)
  const tried = useRef(new Set<string>())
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
      const caps = await getDeviceCaps()
      // Coming back from the Chromecast continues where it was.
      const handed = params.start === 'beginning' ? undefined : takeHandoff(item.Id)
      const resumeTicks = startTicksFor(item, params.start ?? 'resume', settings.resumeRewindSeconds)
      const startTicks = handed !== undefined ? secondsToTicks(handed) : resumeTicks
      const source = await sourceToPlay(session, item, params.mediaSourceId, { startTicks, maxBitrate: settings.maxBitrate, caps })
      const remembered = source ? applyTrackChoice(source, recallTracks(trackKey(item))) : {}
      const audioStreamIndex = params.audio ?? remembered.audioStreamIndex
      const subtitleStreamIndex = params.sub ?? remembered.subtitleStreamIndex
      const choice = pickPlayer(source, { audioStreamIndex, subtitleStreamIndex }, caps, settings.player)
      const request: PlaybackRequest = {
        itemId: item.Id,
        mediaSourceId: source?.Id,
        startTicks,
        audioStreamIndex,
        subtitleStreamIndex,
        maxBitrate: settings.maxBitrate,
        caps,
        player: choice.player,
      }
      const started = await startOnPlayer(session, request, choice)
      if (cancelled) return
      lastRequest.current = started.request
      currentPlayer.current = started.choice
      setCaps(caps)
      setPlayer(started.choice)
      setPlayback(started.resolved)
      // Only the kind of title and how it plays, never which one.
      if (!attempt)
        track('playback_started', { type: mediaType(item.Type), player: started.choice.player, method: started.resolved.playMethod })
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
        const started = await startOnPlayer(session, request, choice ?? { ...currentPlayer.current, player: request.player ?? currentPlayer.current.player })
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
      const server = needsRenegotiation(old, change) || audioNeedsServer(old, change.audioStreamIndex)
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
   * Called on a player error. Returns true when the next step was started: AetherEngine goes to Apple's player,
   * ExoPlayer to mpv, and Apple's player or mpv to a server transcode.
   */
  const fallback = useCallback(
    (positionTicks: number) => {
      const failed = current.current
      if (failed?.playMethod !== 'DirectPlay') return false
      tried.current.add(failed.player)
      if (failed.player === 'aether') {
        notice.current = t`${PLAYER_NAME.aether} konnte nicht abspielen, weiter mit dem ${PLAYER_NAME.avplayer}`
        void renegotiate({ player: 'avplayer' }, positionTicks, { player: 'avplayer', reason: t`Fehler in ${PLAYER_NAME.aether}` })
        return true
      }
      const next = failed.player === 'exo' && !tried.current.has('mpv') ? 'mpv' : 'transcode'
      if (tried.current.has(next)) return false
      tried.current.add(next)
      const base: PlayerKind = failed.player === 'avplayer' ? 'avplayer' : 'exo'
      void renegotiate(next === 'mpv' ? { player: 'mpv' } : { player: base, enableDirectPlay: false }, positionTicks)
      return true
    },
    [renegotiate],
  )

  /** "Player" in Apple's player (Apple TV, iPhone): plays on with the other player at the position, for this title only. */
  const switchPlayer = useCallback(
    (to: ApplePlayerKind, positionTicks: number) => {
      if (to === current.current?.player) return
      void renegotiate({ player: to }, positionTicks, { player: to, reason: t('Im Player gewählt') })
    },
    [renegotiate],
  )

  const maxBitrate = lastRequest.current?.maxBitrate ?? settings.maxBitrate
  const retry = useCallback(() => {
    setError(undefined)
    tried.current.clear()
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
