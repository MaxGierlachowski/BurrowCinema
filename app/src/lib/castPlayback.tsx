import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  MediaPlayerIdleReason,
  MediaPlayerState,
  MediaStreamType,
  useMediaStatus,
  useRemoteMediaClient,
  useStreamPosition,
  type MediaInfo,
  type RemoteMediaClient,
} from 'react-native-google-cast'
import { DEFAULT_CAPS } from '@shared/deviceProfile'
import { useAuth } from '@shared/hooks/useAuth'
import { seriesPosterUrl, type BaseItem, type MediaSourceInfo, type Session } from '@shared/jellyfin'
import {
  applyTrackChoice,
  getPlaybackSettings,
  recallTracks,
  rememberTracks,
  secondsToTicks,
  sourceToPlay,
  startPlayback,
  startTicksFor,
  ticksToSeconds,
  type ResolvedPlayback,
} from '@shared/playback'
import { setHandoff, takeHandoff, useCasting } from '@/lib/cast'
import { ignore } from '@/lib/player/time'
import { errorText, trackKey } from '@/lib/player/usePlaybackSession'
import { useProgressReporter } from '@/lib/player/useProgressReporter'
import type { PlayParams } from '@/lib/routes'
import { isTV } from '@/lib/tv'

/** What the Default Media Receiver gets: the Jellyfin stream URL (token in the query), metadata and WebVTT tracks. */
function castMedia(s: Session, item: BaseItem, playback: ResolvedPlayback): MediaInfo {
  const images = [seriesPosterUrl(s, item, 600)].filter((url) => url !== undefined).map((url) => ({ url }))
  const isHls = playback.playMethod === 'Transcode'
  return {
    contentId: playback.url,
    contentUrl: playback.url,
    contentType: isHls ? 'application/x-mpegURL' : playback.mediaSource.Container === 'webm' ? 'video/webm' : 'video/mp4',
    streamType: MediaStreamType.BUFFERED,
    streamDuration: ticksToSeconds(item.RunTimeTicks) || undefined,
    metadata:
      item.Type === 'Episode'
        ? { type: 'tvShow', seriesTitle: item.SeriesName, title: item.Name, seasonNumber: item.ParentIndexNumber, episodeNumber: item.IndexNumber, images }
        : { type: 'movie', title: item.Name, images },
    mediaTracks: castSubtitles(playback).map((t) => ({
      id: trackId(t.streamIndex),
      type: 'text',
      subtype: 'subtitles',
      contentId: t.uri,
      contentType: 'text/vtt',
      name: t.label,
      language: t.language,
    })),
  }
}

const castSubtitles = (p: ResolvedPlayback) => p.externalSubtitles.filter((t) => t.mimeType === 'text/vtt')
const trackId = (streamIndex: number) => streamIndex + 1

/** The receiver plays the container's default audio track, so another track needs the server (remux). */
function needsServerAudio(source: MediaSourceInfo | undefined, audioIndex: number | undefined) {
  const audio = source?.MediaStreams?.filter((m) => m.Type === 'Audio') ?? []
  const containerDefault = (audio.find((m) => m.IsDefault) ?? audio[0])?.Index
  return audioIndex !== undefined && containerDefault !== undefined && audioIndex !== containerDefault
}

type Current = { item: BaseItem; playback: ResolvedPlayback }

export type CastPlayback = {
  current?: Current
  error?: string
  /** The receiver plays our stream (not a previous one or still loading). */
  ours: boolean
  paused: boolean
  busy: boolean
  position: number
  duration: number
  /** Starts the title on the Chromecast, at the local player's position; does nothing when it already plays. */
  play: (item: BaseItem, params: PlayParams) => void
  togglePause: () => void
  seek: (seconds: number) => void
  /** -1 turns subtitles off. */
  setSubtitle: (streamIndex: number) => void
  setAudio: (streamIndex: number) => void
  stop: () => void
}

const CastContext = createContext<CastPlayback | undefined>(undefined)

/** Undefined on TV and when signed out. */
/** `fresh`: a newly started title, which gets the tracks remembered for its series unless they are passed. */
type LoadRequest = { start: number; source?: string; audio?: number; sub?: number; fresh?: boolean }

export const useCastPlayback = () => useContext(CastContext)

/** Keeps the cast playback alive across screens, so the cast screen can be minimized to the mini bar. */
export function CastPlaybackProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth()
  if (isTV || !session) return children
  return <ActiveCastProvider session={session}>{children}</ActiveCastProvider>
}

function ActiveCastProvider({ session, children }: { session: Session; children: ReactNode }) {
  const casting = useCasting()
  const client = useRemoteMediaClient()
  const status = useMediaStatus()
  const streamPosition = useStreamPosition(1)
  const [current, setCurrent] = useState<Current>()
  const [error, setError] = useState<string>()
  const reporter = useProgressReporter(session, current?.item, current?.playback)
  const run = useRef(0)
  // The title being started; the cast screen asks again on every render until it is current.
  const starting = useRef<string | undefined>(undefined)

  const media = status?.mediaInfo
  const ours = !!current && (media?.contentUrl ?? media?.contentId) === current.playback.url
  const state = status?.playerState
  const paused = state === MediaPlayerState.PAUSED
  const position = ours && streamPosition !== null ? streamPosition : ticksToSeconds(current?.playback.startTicks)
  const duration = ticksToSeconds(current?.item.RunTimeTicks)

  /** Negotiates with the Chromecast profile and hands the stream to the receiver. */
  const load = useCallback(
    async (remote: RemoteMediaClient, item: BaseItem, req: LoadRequest) => {
      const mine = ++run.current
      setError(undefined)
      const settings = getPlaybackSettings()
      const base = { startTicks: secondsToTicks(req.start), maxBitrate: settings.maxBitrate, caps: DEFAULT_CAPS, target: 'cast' } as const
      const source = await sourceToPlay(session, item, req.source, base)
      // A newly started title gets the tracks remembered for the series, unless the caller chose them.
      const remembered = source && req.fresh ? applyTrackChoice(source, recallTracks(trackKey(item))) : {}
      const audio = req.audio ?? remembered.audioStreamIndex
      const playback = await startPlayback(session, {
        ...base,
        itemId: item.Id,
        mediaSourceId: source?.Id,
        audioStreamIndex: audio,
        subtitleStreamIndex: req.sub ?? remembered.subtitleStreamIndex,
        enableDirectPlay: needsServerAudio(source, audio) ? false : undefined,
      })
      if (mine !== run.current) return
      setCurrent({ item, playback })
      await remote.loadMedia({ mediaInfo: castMedia(session, item, playback), startTime: req.start, autoplay: true })
      const subtitle = castSubtitles(playback).find((t) => t.streamIndex === playback.subtitleStreamIndex)
      if (subtitle) await remote.setActiveTrackIds([trackId(subtitle.streamIndex)])
    },
    [session],
  )

  const fail = useCallback((e: unknown) => setError(errorText(e)), [])

  const play = useCallback(
    (item: BaseItem, params: PlayParams) => {
      if (!client || current?.item.Id === item.Id || starting.current === item.Id) return
      starting.current = item.Id
      if (current) void reporter.stop()
      const settings = getPlaybackSettings()
      const handed = params.start === 'beginning' ? undefined : takeHandoff(item.Id)
      const start = handed ?? ticksToSeconds(startTicksFor(item, params.start ?? 'resume', settings.resumeRewindSeconds))
      load(client, item, { start, source: params.mediaSourceId, audio: params.audio, sub: params.sub, fresh: true })
        .catch(fail)
        .finally(() => {
          if (starting.current === item.Id) starting.current = undefined
        })
    },
    [client, current, reporter, load, fail],
  )

  /** A track the receiver cannot switch itself: a new stream at the current position, the old session ends. */
  const renegotiate = useCallback(
    (change: { audio?: number; sub?: number }) => {
      if (!client || !current) return
      const { item, playback } = current
      void reporter.stop()
      load(client, item, {
        start: position,
        source: playback.mediaSource.Id,
        audio: change.audio ?? playback.audioStreamIndex,
        sub: change.sub ?? playback.subtitleStreamIndex,
      }).catch(fail)
    },
    [client, current, reporter, position, load, fail],
  )

  const remember = (playback: ResolvedPlayback, item: BaseItem) => {
    const audio = playback.audioStreams.find((m) => m.Index === playback.audioStreamIndex)
    const subtitle = playback.subtitleStreams.find((m) => m.Index === playback.subtitleStreamIndex)
    rememberTracks(trackKey(item), {
      audioLanguage: audio?.Language,
      subtitleLanguage: playback.subtitleStreamIndex < 0 ? null : subtitle?.Language,
    })
  }

  const setSubtitle = useCallback(
    (streamIndex: number) => {
      if (!client || !current) return
      const { item, playback } = current
      const next = { ...playback, subtitleStreamIndex: streamIndex }
      remember(next, item)
      // Off and WebVTT files switch on the receiver; burned in subtitles need a new stream.
      const onReceiver = streamIndex < 0 || castSubtitles(playback).some((t) => t.streamIndex === streamIndex)
      const wasBurnedIn = playback.playMethod === 'Transcode' && playback.subtitleStreamIndex >= 0 && !castSubtitles(playback).some((t) => t.streamIndex === playback.subtitleStreamIndex)
      if (!onReceiver || wasBurnedIn) return renegotiate({ sub: streamIndex })
      setCurrent({ item, playback: next })
      client.setActiveTrackIds(streamIndex < 0 ? [] : [trackId(streamIndex)]).catch(ignore)
    },
    [client, current, renegotiate],
  )

  const setAudio = useCallback(
    (streamIndex: number) => {
      if (!current || streamIndex === current.playback.audioStreamIndex) return
      remember({ ...current.playback, audioStreamIndex: streamIndex }, current.item)
      renegotiate({ audio: streamIndex })
    },
    [current, renegotiate],
  )

  const stop = useCallback(() => {
    run.current++
    void reporter.stop()
    client?.stop().catch(ignore)
    setCurrent(undefined)
  }, [client, reporter])

  // Jellyfin hears about the cast playback from the phone, exactly like from the local player.
  useEffect(() => {
    if (!ours) return
    if (state === MediaPlayerState.PLAYING) reporter.loaded(position)
    reporter.setPaused(paused)
  }, [ours, state, paused, position, reporter])
  useEffect(() => {
    if (!ours || !current || streamPosition === null) return
    reporter.progress(streamPosition)
    setHandoff(current.item.Id, streamPosition)
  }, [ours, current, streamPosition, reporter])

  // Finished on the TV, or the Chromecast was disconnected (the local player then continues via the handoff).
  const finished = ours && state === MediaPlayerState.IDLE && status?.idleReason === MediaPlayerIdleReason.FINISHED
  useEffect(() => {
    if (!current || (casting && !finished)) return
    run.current++
    void reporter.stop()
    setCurrent(undefined)
  }, [casting, finished, current, reporter])

  const busy = !!current && !error && (!ours || state === MediaPlayerState.BUFFERING || state === MediaPlayerState.LOADING)
  const togglePause = useCallback(() => void (paused ? client?.play() : client?.pause())?.catch(ignore), [client, paused])
  const seek = useCallback((seconds: number) => void client?.seek({ position: Math.max(0, seconds) }).catch(ignore), [client])

  const value = useMemo<CastPlayback>(
    () => ({ current, error, ours, paused, busy, position, duration, play, togglePause, seek, setSubtitle, setAudio, stop }),
    [current, error, ours, paused, busy, position, duration, play, togglePause, seek, setSubtitle, setAudio, stop],
  )
  return <CastContext.Provider value={value}>{children}</CastContext.Provider>
}
