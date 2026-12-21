import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'
import { useSession } from '@shared/hooks/useAuth'
import { backdropUrl, getPlaybackItem, thumbUrl, type BaseItem, type Session } from '@shared/jellyfin'
import {
  BITRATE_OPTIONS,
  getMediaSegments,
  getPlaybackSettings,
  PROGRESS_INTERVAL_MS,
  rememberTracks,
  secondsToTicks,
  streamLabel,
  ticksToSeconds,
  type MediaSegment,
  type PlaybackSettings,
  type ResolvedPlayback,
} from '@shared/playback'
import { engineDecodesVideo, isPictureSubtitle, PLAYER_NAME, type ApplePlayerKind, type PlayerChoice } from '@shared/playerChoice'
import type { DeviceCaps } from '@shared/deviceProfile'
import { ignore } from '@/lib/player/time'
import { trackKey, usePlaybackSession } from '@/lib/player/usePlaybackSession'
import { useProgressReporter } from '@/lib/player/useProgressReporter'
import { segmentAction, useSegments } from '@/lib/player/useSegments'
import { mayAutoPlay, noteAutoPlay, noteInteraction, useAdjacentEpisodes } from '@/lib/player/useUpNext'
import { warmUpHls } from '@/lib/player/warmUpHls'
import { qk } from '@/lib/queryKeys'
import { playHref, type PlayParams } from '@/lib/routes'
import { ApplePlayer, type PlayerItem, type PlayerMenu } from '../../../modules/apple-player'
import { Loading, PlayerMessage } from './PlayerScreen'
import { episodeCode } from './UpNextCard'
import { t } from '@shared/i18n'

const close = () => (router.canGoBack() ? router.back() : router.replace('/'))

const SKIP_TITLE: Record<string, string> = {
  Intro: t('Intro überspringen'),
  Recap: t('Rückblick überspringen'),
  Preview: t('Vorschau überspringen'),
  Commercial: t('Werbung überspringen'),
}

const episodeLine = (item: BaseItem) => [episodeCode(item), item.Name].filter(Boolean).join(' · ')

/** What the info panel shows, the chapters and the tracks to start with; for AetherEngine also how to fetch the file. */
function playerItem(
  session: Session,
  item: BaseItem,
  resolved: ResolvedPlayback,
  engine: { choice?: PlayerChoice; settings: PlaybackSettings; notice?: string },
): PlayerItem {
  const isEpisode = item.Type === 'Episode'
  const language = (index: number | undefined, streams: ResolvedPlayback['audioStreams']) =>
    streams.find((m) => m.Index === index)?.Language
  return {
    url: resolved.url,
    startSeconds: ticksToSeconds(resolved.startTicks),
    title: isEpisode ? (item.SeriesName ?? item.Name) : item.Name,
    subtitle: isEpisode ? episodeLine(item) : [item.ProductionYear, item.Genres?.slice(0, 2).join(', ')].filter(Boolean).join(' · '),
    overview: item.Overview,
    artworkUrl: thumbUrl(session, item, 800) ?? backdropUrl(session, item, 800),
    genre: item.Genres?.[0],
    contentRating: item.OfficialRating,
    chapters: (item.Chapters ?? []).map((c, i) => ({
      title: c.Name ?? t`Kapitel ${i + 1}`,
      startSeconds: ticksToSeconds(c.StartPositionTicks),
    })),
    subtitleLanguage: resolved.subtitleStreamIndex < 0 ? '' : language(resolved.subtitleStreamIndex, resolved.subtitleStreams),
    audioLanguage: language(resolved.audioStreamIndex, resolved.audioStreams),
    playMethod: resolved.playMethod,
    transcodeReasons: resolved.transcodeReasons,
    source: sourceSummary(resolved),
    player: resolved.player === 'aether' ? 'aether' : 'avplayer',
    playerReason: engine.choice?.reason,
    notice: engine.notice,
    ...(resolved.player === 'aether' && {
      headers: resolved.headers,
      audioStreamIndex: resolved.audioStreamIndex,
      subtitleStreamIndex: pictureSubtitle(resolved),
      subtitleFiles: resolved.externalSubtitles.map((track) => ({ url: track.uri, label: track.label, language: track.language })),
      losslessAudio: engine.settings.engineAudio === 'lossless',
    }),
  }
}

/** The selected subtitle when it is a picture (AetherEngine: the app draws it), else -1. */
function pictureSubtitle(resolved: ResolvedPlayback) {
  const stream = resolved.subtitleStreams.find((m) => m.Index === resolved.subtitleStreamIndex)
  return stream && isPictureSubtitle(stream) ? stream.Index : -1
}

const sourceVideo = (source: ResolvedPlayback['mediaSource']) => source.MediaStreams?.find((m) => m.Type === 'Video')

/**
 * Jellyfin streams an HDR film with its picture copied and adds a re-encoded SDR H.264 variant. Apple's player starts
 * on the SDR one and rejects the HDR one in the master playlist, and every switch makes the server stop one job for
 * the other. So on a TV that shows HDR the player gets the copied variant's own playlist. That playlist carries no
 * subtitles (they are listed in the master), so with subtitles on the server's whole stream plays as before.
 */
function playsHdrVariant(resolved: ResolvedPlayback) {
  const range = sourceVideo(resolved.mediaSource)?.VideoRangeType ?? 'SDR'
  return (
    resolved.playMethod === 'Transcode' &&
    resolved.subtitleStreamIndex < 0 &&
    range !== 'SDR' &&
    range !== 'Unknown' &&
    !!ApplePlayer?.isHdrEligible()
  )
}

/** The file on the server for the playback log and the info panel's Technik tab, without names or paths. */
function sourceSummary({ mediaSource }: ResolvedPlayback) {
  const streams = mediaSource.MediaStreams ?? []
  const video = sourceVideo(mediaSource)
  const audio = streams.find((m) => m.Type === 'Audio' && m.IsDefault) ?? streams.find((m) => m.Type === 'Audio')
  const codec = video && [video.Codec, video.CodecTag].filter(Boolean).join('/')
  const size = video?.Width && video.Height ? `${video.Width}x${video.Height}` : undefined
  const bitrate = video?.BitRate ?? mediaSource.Bitrate
  return [
    [mediaSource.Container, codec, size, video?.VideoRangeType, bitrate && `${Math.round(bitrate / 1_000_000)} Mbit/s`].filter(Boolean).join(' '),
    audio && [audio.Codec, audio.ChannelLayout ?? (audio.Channels && `${audio.Channels} ch`)].filter(Boolean).join(' '),
  ]
    .filter(Boolean)
    .join(', ')
}

/**
 * Menus in the transport bar for what the system's own panels cannot do: audio tracks of a server stream (HLS has
 * one audio track), subtitles of a direct played file or of the HDR variant alone (otherwise they come with the HLS
 * stream; with AetherEngine only the picture subtitles, its text subtitles are in the system's menu), the player
 * when AetherEngine can play the title, and the quality.
 */
function playerMenus(resolved: ResolvedPlayback, maxBitrate: number, hdrVariant: boolean, caps?: DeviceCaps): PlayerMenu[] {
  const menus: PlayerMenu[] = []
  if (resolved.playMethod !== 'DirectPlay' && resolved.audioStreams.length > 1) {
    menus.push({
      id: 'audio',
      title: 'Audio',
      symbol: 'speaker.wave.2',
      options: resolved.audioStreams.map((m) => ({
        id: String(m.Index),
        title: streamLabel(m),
        selected: m.Index === resolved.audioStreamIndex,
      })),
    })
  }
  const engine = resolved.player === 'aether'
  const subtitles = engine ? resolved.subtitleStreams.filter(isPictureSubtitle) : resolved.subtitleStreams
  if ((resolved.playMethod === 'DirectPlay' || hdrVariant) && subtitles.length) {
    menus.push({
      id: 'subtitles',
      title: engine ? t('Bilduntertitel') : t('Untertitel'),
      symbol: 'captions.bubble',
      options: [
        { id: '-1', title: t('Aus'), selected: engine ? pictureSubtitle(resolved) < 0 : resolved.subtitleStreamIndex < 0 },
        ...subtitles.map((m) => ({
          id: String(m.Index),
          title: streamLabel(m),
          selected: m.Index === resolved.subtitleStreamIndex,
        })),
      ],
    })
  }
  if (caps && engineDecodesVideo(resolved.mediaSource, caps)) {
    const players: ApplePlayerKind[] = ['avplayer', 'aether']
    menus.push({
      id: 'player',
      title: 'Player',
      symbol: 'play.rectangle.on.rectangle',
      options: players.map((player) => ({ id: player, title: PLAYER_NAME[player], selected: (resolved.player === 'aether') === (player === 'aether') })),
    })
  }
  menus.push({
    id: 'quality',
    title: t('Qualität'),
    symbol: 'dial.medium',
    options: BITRATE_OPTIONS.map((o) => ({ id: String(o.value), title: o.label, selected: o.value === maxBitrate })),
  })
  return menus
}

/** Apple TV and iPhone: the player route opens Apple's own player (modules/apple-player) and keeps Jellyfin informed. */
export function ApplePlayerScreen({ id, params }: { id: string; params: PlayParams }) {
  const session = useSession()
  const item = useQuery({ queryKey: qk.playbackItem(id), queryFn: () => getPlaybackItem(session, id), staleTime: 0 })
  // The resume position must be fresh, so a cached item from before is not used to start.
  const fresh = item.isFetchedAfterMount ? item.data : undefined
  const [settings] = useState(getPlaybackSettings)
  const playback = usePlaybackSession(session, fresh, params, settings)

  const error = playback.error ?? (item.error ? item.error.message : undefined)
  const retry = () => (item.error ? item.refetch() : playback.retry())
  if (error) return <PlayerMessage title={t('Wiedergabe fehlgeschlagen')} detail={error} onRetry={retry} />
  if (!fresh || !playback.playback) return <Loading />
  return <NativePlayer item={fresh} settings={settings} negotiation={playback} resolved={playback.playback} />
}

type Props = {
  item: BaseItem
  settings: PlaybackSettings
  negotiation: ReturnType<typeof usePlaybackSession>
  resolved: ResolvedPlayback
}

function NativePlayer({ item, settings, negotiation, resolved }: Props) {
  const session = useSession()
  const reporter = useProgressReporter(session, item, resolved)
  const [position, setPosition] = useState(() => ticksToSeconds(resolved.startTicks))
  const [paused, setPaused] = useState(false)
  const { next, autoPlay } = useAdjacentEpisodes(session, item, settings)
  const { data: segments = [] } = useQuery({
    queryKey: ['media-segments', item.Id],
    queryFn: () => getMediaSegments(session, item.Id),
    staleTime: Infinity,
  })

  const skipSegment = (segment: MediaSegment) => {
    noteInteraction()
    const end = ticksToSeconds(segment.EndTicks)
    ApplePlayer?.seek(end).catch(ignore)
    reporter.seeked(end)
  }
  const segment = useSegments(session, item.Id, secondsToTicks(position), settings.segmentActions, skipSegment)

  // Handlers read the current values from here, so the native events are subscribed once.
  const latest = useRef({ item, resolved, position, next, segment, negotiation, skipSegment })
  useEffect(() => {
    latest.current = { item, resolved, position, next, segment, negotiation, skipSegment }
  })

  // The first stream opens the player, a renegotiated one (audio, subtitles, quality, fallback) replaces it in place.
  // A server stream is started first, so the player gets the variant the server prefers (warmUpHls).
  const presented = useRef(false)
  const [opening, setOpening] = useState(true)
  const playSessionId = resolved.playSessionId
  useEffect(() => {
    const player = ApplePlayer
    if (!player) return
    const { item, resolved, negotiation } = latest.current
    const cancel = new AbortController()
    const open = async () => {
      const hdrVariant = playsHdrVariant(resolved)
      let url = resolved.url
      if (resolved.playMethod === 'Transcode') {
        const headers = { ...resolved.headers, 'User-Agent': player.userAgent }
        const preferred = await warmUpHls(resolved.url, headers, cancel.signal)
        if (hdrVariant && preferred) url = preferred
      }
      if (cancel.signal.aborted) return
      const engine = { choice: negotiation.player, settings, notice: negotiation.takeNotice() }
      const content = { ...playerItem(session, item, resolved, engine), url }
      if (presented.current) player.load(content).catch(ignore)
      else player.present(content).catch((e: Error) => negotiation.setError(e.message))
      presented.current = true
      setOpening(false)
      player.setMenus(playerMenus(resolved, negotiation.maxBitrate, hdrVariant && url !== resolved.url, negotiation.caps)).catch(ignore)
    }
    void open()
    return () => cancel.abort()
  }, [session, playSessionId, settings])

  // AetherEngine plays the whole file, so a picture subtitle picked in the menu changes inside the player.
  const engineSubtitle = resolved.player === 'aether' ? pictureSubtitle(resolved) : undefined
  useEffect(() => {
    if (engineSubtitle === undefined || !ApplePlayer) return
    ApplePlayer.selectSubtitle(engineSubtitle).catch(ignore)
    const { resolved, negotiation } = latest.current
    ApplePlayer.setMenus(playerMenus(resolved, negotiation.maxBitrate, false, negotiation.caps)).catch(ignore)
  }, [engineSubtitle])

  // Credits are left to the next episode proposal; the other segments get a skip button.
  const skippable =
    segment && segment.Type !== 'Outro' && segmentAction(segment, settings.segmentActions) === 'button' ? segment : undefined
  const skipId = skippable?.Id
  const skipTitle = skippable ? (SKIP_TITLE[skippable.Type] ?? t('Überspringen')) : undefined
  // Sent once the player is open: before that there is no player to take it (a server stream opens after warmUpHls),
  // and a new title in the open player starts without the previous one's.
  useEffect(() => {
    if (opening) return
    ApplePlayer?.setSkip(skipId && skipTitle ? { id: skipId, title: skipTitle } : null).catch(ignore)
  }, [opening, skipId, skipTitle])

  // The next episode: the system offers it at the start of the credits (or at the end) and may start it itself.
  const outro = segments.find((s) => s.Type === 'Outro')
  const nextTitle = next ? (next.SeriesName ?? next.Name) : undefined
  const nextLine = next ? episodeLine(next) : undefined
  const nextArtwork = next ? thumbUrl(session, next, 800) : undefined
  const transitionSeconds = outro ? ticksToSeconds(outro.StartTicks) : undefined
  const autoPlaySeconds = autoPlay && mayAutoPlay() ? settings.autoPlayNextSeconds : undefined
  useEffect(() => {
    if (!ApplePlayer || opening) return
    const upNext = nextTitle ? { title: nextTitle, subtitle: nextLine, artworkUrl: nextArtwork, transitionSeconds, autoPlaySeconds } : null
    ApplePlayer.setUpNext(upNext).catch(ignore)
  }, [opening, nextTitle, nextLine, nextArtwork, transitionSeconds, autoPlaySeconds])

  useEffect(() => {
    if (!ApplePlayer) return
    const loaded = { session: '' }
    const subscriptions = [
      ApplePlayer.addListener('onProgress', (e) => {
        const { resolved } = latest.current
        if (loaded.session !== resolved.playSessionId) {
          loaded.session = resolved.playSessionId
          reporter.loaded(e.position)
        } else reporter.progress(e.position)
        setPosition(e.position)
        setPaused(e.paused)
      }),
      ApplePlayer.addListener('onClose', (e) => {
        if (e.position !== undefined) reporter.progress(e.position)
        close()
      }),
      ApplePlayer.addListener('onEnd', () => {
        if (!latest.current.next) ApplePlayer?.dismiss().catch(ignore)
      }),
      ApplePlayer.addListener('onError', (e) => {
        const { position, negotiation } = latest.current
        if (negotiation.fallback(secondsToTicks(position))) return
        void reporter.stop(true)
        negotiation.setError(e.message)
        ApplePlayer?.dismiss().catch(ignore)
      }),
      ApplePlayer.addListener('onSkip', () => {
        const { segment, skipSegment } = latest.current
        if (segment) skipSegment(segment)
      }),
      ApplePlayer.addListener('onMenu', ({ menu, option }) => {
        noteInteraction()
        const { item, resolved, position, negotiation } = latest.current
        const ticks = secondsToTicks(position)
        if (menu === 'quality') return negotiation.changeQuality(Number(option), ticks)
        if (menu === 'player') return negotiation.switchPlayer(option as ApplePlayerKind, ticks)
        const change = menu === 'audio' ? { audioStreamIndex: Number(option) } : { subtitleStreamIndex: Number(option) }
        negotiation.changeTracks(change, ticks)
        rememberTracks(trackKey(item), currentChoice({ ...resolved, ...change }))
      }),
      // A track picked in the system's own panel is remembered for the series, like in the other players.
      ApplePlayer.addListener('onTracks', ({ kind, language, off }) => {
        noteInteraction()
        const { item, resolved } = latest.current
        const choice = kind === 'audio' ? { audioLanguage: language } : { subtitleLanguage: off ? null : language }
        rememberTracks(trackKey(item), { ...currentChoice(resolved), ...choice })
      }),
      ApplePlayer.addListener('onNext', () => {
        const { next } = latest.current
        if (!next) return
        noteAutoPlay()
        void reporter.stop()
        router.replace(playHref(next.Id))
      }),
    ]
    return () => subscriptions.forEach((s) => s.remove())
  }, [reporter])

  useEffect(() => reporter.setPaused(paused), [reporter, paused])

  // No progress events come while paused; keep the session (and a server stream) alive.
  useEffect(() => {
    if (!paused) return
    const timer = setInterval(() => reporter.now(), PROGRESS_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [reporter, paused])

  // Under Apple's player; only seen for a moment while it opens or closes.
  return opening ? <Loading /> : <View className="flex-1 bg-black" />
}

function currentChoice(playback: ResolvedPlayback) {
  const audio = playback.audioStreams.find((m) => m.Index === playback.audioStreamIndex)
  const subtitle = playback.subtitleStreams.find((m) => m.Index === playback.subtitleStreamIndex)
  return { audioLanguage: audio?.Language, subtitleLanguage: playback.subtitleStreamIndex < 0 ? null : subtitle?.Language }
}
