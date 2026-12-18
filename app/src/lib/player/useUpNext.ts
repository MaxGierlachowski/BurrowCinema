import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { getArrSettings } from '@shared/arr'
import { prepareNextEpisode } from '@shared/arrStatus'
import { getAdjacentEpisodes, getItem, getMe, type BaseItem, type Session } from '@shared/jellyfin'
import { resolvePlayDefaults } from '@shared/playFlow'
import { getSettings } from '@shared/userSettings'
import type { MediaSegment, PlaybackSettings } from '@shared/playback'
import { qk } from '@/lib/queryKeys'

/** The card appears this many seconds before the end (or when the credits start). */
const SHOW_BEFORE_END = 20
/** After this many episodes in a row without any input, ask "Schaust du noch?" instead of playing on. */
const STILL_WATCHING_AFTER = 3

let autoPlayedInRow = 0

/** Any input in the player shows someone is watching. */
export function noteInteraction() {
  autoPlayedInRow = 0
}

type Options = {
  position: number
  duration: number
  segment?: MediaSegment
  paused: boolean
  settings: PlaybackSettings
  onPlay: (episode: BaseItem) => void
}

/** Whether the next episode may start by itself: not after several in a row without input ("Schaust du noch?"). */
export const mayAutoPlay = () => autoPlayedInRow < STILL_WATCHING_AFTER

/** Counts an episode that started by itself. */
export function noteAutoPlay() {
  autoPlayedInRow++
}

/**
 * Previous and next episode, and whether auto play is on: needs both the Jellyfin user setting and the device setting.
 * A missing next episode is requested On Demand when this one starts ("Nächste Folge vorbereiten"); Jellyfin is then
 * asked again every 10 s until it has it, so Up Next can offer it.
 */
export function useAdjacentEpisodes(session: Session, item: BaseItem, settings: PlaybackSettings) {
  const isEpisode = item.Type === 'Episode' && !!item.SeriesId
  const play = resolvePlayDefaults(getSettings().playDefaults)
  const { data: prepared } = useQuery({
    queryKey: ['prepare-next', item.Id],
    queryFn: async () => {
      const tvdbId = (await getItem(session, item.SeriesId!)).ProviderIds?.Tvdb
      return tvdbId ? prepareNextEpisode(tvdbId, { season: item.ParentIndexNumber ?? 0, episode: item.IndexNumber ?? 0 }) : null
    },
    enabled: isEpisode && play.prepareNext && !play.download && !!getArrSettings().sonarr,
    staleTime: Infinity,
    retry: false,
  })
  const { data: adjacent } = useQuery({
    queryKey: ['adjacent-episodes', item.Id],
    queryFn: () => getAdjacentEpisodes(session, item.SeriesId!, item.Id),
    enabled: isEpisode,
    refetchInterval: (query) => (prepared && !query.state.data?.next ? 10_000 : false),
  })
  const { data: me } = useQuery({ queryKey: qk.me, queryFn: () => getMe(session), staleTime: 5 * 60_000, enabled: isEpisode })
  const autoPlay = settings.autoPlayNext && !!me?.Configuration?.EnableNextEpisodeAutoPlay
  return { next: adjacent?.next, previous: adjacent?.previous, autoPlay, preparingNext: !!prepared && !adjacent?.next }
}

/** Next episode with countdown. */
export function useUpNext(session: Session, item: BaseItem, { position, duration, segment, paused, settings, onPlay }: Options) {
  const adjacent = useAdjacentEpisodes(session, item, settings)
  const { next, autoPlay } = adjacent

  const [dismissed, setDismissed] = useState(false)
  const [opened, setOpened] = useState(false)
  const [stillWatching, setStillWatching] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState(settings.autoPlayNextSeconds)
  const nearEnd = duration > 0 && duration - position < SHOW_BEFORE_END
  const atEnd = opened || segment?.Type === 'Outro' || nearEnd
  const visible = !!next && !dismissed && !stillWatching && atEnd
  // The next episode was requested On Demand but Jellyfin does not have it yet: say so where Up Next would be.
  const preparing = adjacent.preparingNext && !dismissed && !stillWatching && atEnd

  const latest = useRef(onPlay)
  useEffect(() => {
    latest.current = onPlay
  })

  // Leaving the player any other way than by auto play (back, close, a chosen episode) starts the count again,
  // so the next session from the library does not ask "Schaust du noch?" right away.
  const autoPlayed = useRef(false)
  useEffect(
    () => () => {
      if (!autoPlayed.current) noteInteraction()
    },
    [],
  )

  useEffect(() => {
    if (!visible) setSecondsLeft(settings.autoPlayNextSeconds)
  }, [visible, settings.autoPlayNextSeconds])

  const counting = visible && autoPlay && !paused
  useEffect(() => {
    if (!counting) return
    const timer = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000)
    return () => clearInterval(timer)
  }, [counting])

  const due = counting && secondsLeft === 0
  useEffect(() => {
    if (!due || !next) return
    if (!mayAutoPlay()) return setStillWatching(true)
    noteAutoPlay()
    autoPlayed.current = true
    latest.current(next)
  }, [due, next])

  return {
    next,
    previous: adjacent.previous,
    visible,
    preparing,
    autoPlay,
    secondsLeft,
    stillWatching,
    /** "Abspann überspringen" opens the card. */
    open: () => {
      setDismissed(false)
      setOpened(true)
    },
    cancel: () => {
      setDismissed(true)
      setOpened(false)
    },
    playNow: () => {
      noteInteraction()
      if (next) latest.current(next)
    },
    /** End of the episode: play on right away when allowed, otherwise keep the card open. */
    ended: () => {
      setDismissed(false)
      setOpened(true)
      if (autoPlay) setSecondsLeft(0)
    },
    keepWatching: () => {
      noteInteraction()
      setStillWatching(false)
      if (next) latest.current(next)
    },
  }
}
