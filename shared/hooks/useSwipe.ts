import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { movieScores, getArrSettings } from '../arr'
import { describeTaste, writeTaste } from '../discover/agent'
import { loadGenres } from '../discover/feed'
import { discoverSettings, discoverSource } from '../discover/source'
import { titleKey, type Kind, type Pick, type Title } from '../discover/types'
import { getLanguage } from '../i18n'
import { load, save } from '../storage'
import { aiCards, ruleCards } from '../swipe/cards'
import { describeSwipes, needsCards, NOTHING_LEARNED, textIsDue, type Answer } from '../swipe/learn'
import { useSession } from './useAuth'
import { useHidden, useLibrary } from './useDiscover'
import { useAnswers, useTaste } from './useTaste'

export type SwipeFilter = 'all' | Kind
const FILTER_KEY = 'bc.swipe.filter'
const DAY = 24 * 3_600_000

/** Films, series or both; shared by the cards and "Dein Geschmack". */
export function useSwipeFilter() {
  const client = useQueryClient()
  const { data = 'all' } = useQuery({ queryKey: ['swipe-filter'], queryFn: () => load<SwipeFilter>(FILTER_KEY, 'all'), staleTime: Infinity })
  const setFilter = (filter: SwipeFilter) => {
    save(FILTER_KEY, filter)
    client.setQueryData(['swipe-filter'], filter)
  }
  return [data, setFilter] as const
}

export function useGenres() {
  const session = useSession()
  const source = discoverSource(session)
  return useQuery({ queryKey: ['discover-genres', source?.label], queryFn: () => loadGenres(source!), enabled: !!source, staleTime: DAY })
}

/** IMDb and Rotten Tomatoes of a film from Radarr, else the TMDB rating every title has. */
export function useScores(pick: Pick) {
  const enabled = pick.kind === 'movie' && !!getArrSettings().radarr
  const { data } = useQuery({ queryKey: ['scores', pick.id], queryFn: () => movieScores(pick.id), enabled, staleTime: DAY })
  const known = !!data?.imdb || !!data?.tomatoes
  return { imdb: data?.imdb, tomatoes: data?.tomatoes, tmdb: known ? undefined : pick.rating || undefined }
}

/**
 * The endless stack of cards. A stock on the device makes the page open at once; when it runs low, more cards are
 * fetched in the background: from the model when one is set up, else from the taste profile.
 */
export function useSwipeDeck() {
  const session = useSession()
  const settings = discoverSettings()
  const source = useMemo(() => discoverSource(session), [session, settings.tmdb, settings.seerr])
  const library = useLibrary()
  const genres = useGenres()
  const taste = useTaste()
  const { hidden } = useHidden()
  const { answer: saveAnswer, remove, setText } = useAnswers()
  const [filter] = useSwipeFilter()
  const kind = filter === 'all' ? undefined : filter

  const stockKey = `bc.swipe.stock.${session.userId}`
  const [stock, setStock] = useState(() => load<Pick[]>(stockKey, []))
  const [history, setHistory] = useState<string[]>([])
  const [steps, setSteps] = useState<string[]>([])
  const [modelError, setModelError] = useState<Error>()
  const [afterSearch, setAfterSearch] = useState(Infinity)

  const learned = taste.data ?? NOTHING_LEARNED
  const answered = useMemo(() => new Set(learned.swipes.map((s) => s.key)), [learned])
  const ready = !!source && !!library.data && !!genres.data && !!taste.data
  const unknown = (title: Title) => !library.data?.has(title) && !hidden.includes(titleKey(title)) && !answered.has(titleKey(title))
  const cards = ready ? stock.filter((pick) => unknown(pick) && (!kind || pick.kind === kind)) : []

  // The search runs while the user goes on swiping, so it reads what is current when it is done.
  const latest = useRef({ stock, cards, unknown, learned })
  useEffect(() => {
    latest.current = { stock, cards, unknown, learned }
  })

  const search = useMutation({
    mutationFn: async () => {
      setSteps([])
      /** The model's cards replace the ones from the profile, except the two on screen. */
      const waiting = (fromModel: boolean) => {
        const { stock, cards, unknown } = latest.current
        return stock.filter((pick) => unknown(pick) && (!fromModel || cards.slice(0, 2).includes(pick) || pick.reason?.tone === 'ai'))
      }
      const deps = (fromModel: boolean) => ({
        source: source!,
        library: library.data!,
        genres: genres.data!,
        learned: latest.current.learned,
        kind,
        isNew: (title: Title) => latest.current.unknown(title) && !waiting(fromModel).some((pick) => titleKey(pick) === titleKey(title)),
      })
      let left = latest.current.cards.length
      const add = (picks: Pick[], fromModel: boolean) => {
        const { stock, unknown } = latest.current
        const kept = waiting(fromModel)
        // Cards answered a moment ago stay, so taking an answer back shows them again.
        const recent = stock.filter((pick) => !unknown(pick)).slice(-10)
        const taken = new Set([...recent, ...kept].map(titleKey))
        const added = picks.filter((pick) => !taken.has(titleKey(pick)) && unknown(pick))
        const next = [...recent, ...kept, ...added]
        latest.current = { ...latest.current, stock: next, cards: [...kept, ...added].filter((pick) => !kind || pick.kind === kind) }
        left = latest.current.cards.length
        save(stockKey, next)
        setStock(next)
      }

      if (left < 3) add(await ruleCards(deps(false)), false)
      const { ai } = settings
      if (ai) {
        if (textIsDue(learned)) {
          const profile = `${describeTaste(library.data!.entries, [])}\n${describeSwipes(learned)}`
          writeTaste(ai, profile, getLanguage()).then((text) => text && setText(text)).catch(() => undefined)
        }
        // Without the model the cards from the profile go on; the next search asks it again.
        try {
          add(await aiCards(deps(true), ai, getLanguage(), (step) => setSteps((s) => [...s, step])), true)
          setModelError(undefined)
        } catch (error) {
          setModelError(error as Error)
        }
      }
      if (needsCards(left, Infinity)) add(await ruleCards(deps(false)), false)
      return left
    },
    onSuccess: setAfterSearch,
  })

  // Another filter is another search.
  const [searchedFilter, setSearchedFilter] = useState(filter)
  if (searchedFilter !== filter) {
    setSearchedFilter(filter)
    setAfterSearch(Infinity)
  }
  const due = ready && needsCards(cards.length, afterSearch)
  const { mutate, isPending, isError } = search
  useEffect(() => {
    if (due && !isPending && !isError) mutate()
  }, [due, isPending, isError, mutate])

  return {
    source,
    cards,
    count: learned.swipes.length,
    searching: !ready || isPending || (due && !isError),
    step: steps.at(-1),
    modelError,
    error: library.error ?? genres.error ?? taste.error ?? search.error,
    retry: () => {
      for (const query of [library, genres, taste]) if (query.error) void query.refetch()
      if (ready) mutate()
    },
    answer: (pick: Pick, answer: Answer) => {
      setHistory((h) => [...h, titleKey(pick)])
      saveAnswer(pick, answer)
    },
    canUndo: history.length > 0,
    undo: () => {
      const key = history.at(-1)
      if (!key) return
      setHistory((h) => h.slice(0, -1))
      remove({ key })
    },
  }
}
