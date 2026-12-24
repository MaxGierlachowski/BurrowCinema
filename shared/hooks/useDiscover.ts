import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { describeTaste, runAgent } from '../discover/agent'
import { loadFeed } from '../discover/feed'
import { loadLibrary } from '../discover/library'
import { discoverSettings, discoverSource, setDiscover } from '../discover/source'
import { topGenres } from '../discover/taste'
import { titleKey, type Pick, type Title } from '../discover/types'
import { getLanguage } from '../i18n'
import { load, save } from '../storage'
import { describeSwipes, type LearnedTaste } from '../swipe/learn'
import { useSession } from './useAuth'
import { useTaste } from './useTaste'

const HOUR = 3_600_000
const AI_FRESH = 12 * HOUR
type AiCache = { at: number; wish?: string; picks: Pick[] }
// Users whose picks were already asked for on their own since the app started.
const autoAsked = new Set<string>()

/** Titles the user hid; shared by Entdecken and the title page, saved in the Jellyfin profile. */
export function useHidden() {
  const client = useQueryClient()
  const { data = [] } = useQuery({ queryKey: ['discover-hidden'], queryFn: () => discoverSettings().hidden ?? [], staleTime: Infinity })
  const hide = (title: Pick | Title) => {
    const next = [titleKey(title), ...data.filter((key) => key !== titleKey(title))].slice(0, 500)
    client.setQueryData(['discover-hidden'], next)
    return setDiscover({ hidden: next })
  }
  return { hidden: data, hide }
}

/** Every film and series of the user with TMDB ids and own data, shared by Entdecken and its title pages. */
export function useLibrary() {
  const session = useSession()
  return useQuery({ queryKey: ['discover-library', session.userId], queryFn: () => loadLibrary(session), staleTime: 10 * 60_000 })
}

/** Entdecken: the rows (stage 1 and 2) and, when a model is set up, its picks (stage 3). */
export function useDiscover() {
  const session = useSession()
  const settings = discoverSettings()
  const source = useMemo(() => discoverSource(session), [session, settings.tmdb, settings.seerr])
  const personal = settings.personal !== false
  const { hidden, hide } = useHidden()

  const library = useLibrary()
  const feed = useQuery({
    queryKey: ['discover-feed', source?.label, personal, settings.tmdb?.apiKey, settings.seerr?.url],
    queryFn: () => loadFeed(source!, library.data!, { personal, hidden }),
    enabled: !!source && !!library.data,
    staleTime: 6 * HOUR,
  })

  // What the user turned down or has seen while swiping is no suggestion here either.
  const learned = useTaste().data
  const answered = useMemo(() => new Set(learned?.swipes.filter((s) => !['like', 'later'].includes(s.answer)).map((s) => s.key)), [learned])
  const visible = (title: Title) => !hidden.includes(titleKey(title)) && !answered.has(titleKey(title))
  const rows = useMemo(
    () => (feed.data?.rows ?? []).map((row) => ({ ...row, items: row.items.filter(visible) })).filter((row) => row.items.length),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [feed.data, hidden, answered],
  )

  const ai = useAi(source && feed.data ? { source, library: library.data!, feed: feed.data, learned } : undefined)
  const aiPicks = ai.picks.filter(visible)
  const hero = aiPicks[0] ?? rows[0]?.items[0]
  const genreName = (id?: number) => feed.data?.genres.find((g) => g.id === id)?.name
  return { source, library, feed, rows, hero, ai: { ...ai, picks: aiPicks }, hide, genreName, personal: !!feed.data?.personal }
}

type AiDeps = { source: NonNullable<ReturnType<typeof discoverSource>>; library: Awaited<ReturnType<typeof loadLibrary>>; feed: Awaited<ReturnType<typeof loadFeed>>; learned?: LearnedTaste }

function useAi(deps: AiDeps | undefined) {
  const session = useSession()
  const config = discoverSettings().ai
  const cacheKey = `bc.discover.ai.${session.userId}`
  const [cache, setCache] = useState(() => load<AiCache | null>(cacheKey, null))
  const [steps, setSteps] = useState<string[]>([])
  const abort = useRef<AbortController | null>(null)

  const run = useMutation({
    mutationFn: async (wish?: string) => {
      if (!config || !deps) throw new Error('KI nicht eingerichtet')
      abort.current = new AbortController()
      setSteps([])
      const { source, library, feed, learned } = deps
      const name = (id: number) => feed.genres.find((g) => g.id === id)?.name
      return runAgent({
        config,
        source,
        hidden: (title) => library.has(title) || (discoverSettings().hidden ?? []).includes(titleKey(title)),
        genres: feed.genres,
        profile: [
          describeTaste(library.entries, topGenres(feed.taste, 5).map(name).filter((n): n is string => !!n)),
          ...(learned?.swipes.length ? [describeSwipes(learned)] : []),
        ].join('\n'),
        wish,
        language: getLanguage(),
        onStep: (step) => setSteps((s) => [...s, step]),
        signal: abort.current.signal,
      }).then((picks) => ({ at: Date.now(), wish, picks }))
    },
    onSuccess: (next) => {
      save(cacheKey, next)
      setCache(next)
    },
  })

  // Once every 12 hours on its own, so the page opens with fresh picks without asking the model on every visit.
  const stale = !cache || Date.now() - cache.at > AI_FRESH
  const ready = !!config && !!deps
  useEffect(() => {
    if (!ready || !stale || autoAsked.has(session.userId)) return
    autoAsked.add(session.userId)
    run.mutate(undefined)
  }, [ready, stale, run, session.userId])

  return {
    enabled: !!config,
    model: config?.model,
    picks: config ? (cache?.picks ?? []) : [],
    wish: cache?.wish,
    steps,
    running: run.isPending,
    error: run.error,
    ask: (wish?: string) => run.mutate(wish),
    cancel: () => {
      abort.current?.abort()
      run.reset()
    },
  }
}
