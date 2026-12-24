import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { discoverSource } from '../discover/source'
import type { Title } from '../discover/types'
import type { FolderItem } from '../folders'
import { t } from '../i18n'
import { getPlatform } from '../platform'
import { NOTHING_LEARNED, ratedSwipes, swipeTitle, toSwipe, withoutSwipe, withSwipe, type Answer, type LearnedTaste, type Swipe } from '../swipe/learn'
import { tasteStore } from '../swipe/store'
import { useSession } from './useAuth'
import { useFolders } from './useFolders'

/** What the user said while swiping and what was learned from it. */
export function useTaste() {
  const session = useSession()
  return useQuery({ queryKey: ['taste', session.userId], queryFn: () => tasteStore(session).load() })
}

/** "Will ich" collects the titles here; found again when the app changed its language. */
const WATCHLIST = [t('Will ich sehen'), 'Will ich sehen', 'Want to watch']

/** Changes to the answers: shown right away, then saved one after the other. */
export function useAnswers() {
  const session = useSession()
  const client = useQueryClient()
  const { setInFolder } = useFolders()
  const store = tasteStore(session)
  const queryKey = ['taste', session.userId]

  const saving = useMutation({
    mutationFn: (call: () => Promise<unknown>) => call(),
    retry: 2,
    scope: { id: 'taste' },
    onError: (error) => {
      getPlatform().notify.error(t`Antwort nicht gespeichert: ${error.message}`)
      void client.invalidateQueries({ queryKey })
    },
  })
  const update = (change: (taste: LearnedTaste) => LearnedTaste, call: () => Promise<unknown>) => {
    void client.cancelQueries({ queryKey })
    client.setQueryData<LearnedTaste>(queryKey, (taste = NOTHING_LEARNED) => change(taste))
    saving.mutate(call)
  }

  /** Radarr knows films by TMDB id, Sonarr series by TVDB id; a series without one stays out of the folder. */
  const folderItem = async (title: Title): Promise<FolderItem | undefined> => {
    const { kind, id, year, rating, poster } = title
    const base = { title: title.title, year, rating: rating ? Math.round(rating * 10) / 10 : undefined, poster }
    if (kind === 'movie') return { ...base, key: `radarr:${id}`, source: 'radarr', id: String(id), type: 'movie' }
    const queryFn = () => discoverSource(session)!.details(kind, id)
    const { tvdbId } = await client.fetchQuery({ queryKey: ['discover-details', kind, id], queryFn, staleTime: Infinity })
    return tvdbId ? { ...base, key: `sonarr:${tvdbId}`, source: 'sonarr', id: String(tvdbId), type: 'series' } : undefined
  }
  const setWanted = (title: Title, wanted: boolean) =>
    folderItem(title)
      .then((item) => item && setInFolder(WATCHLIST, item, wanted))
      .catch((error: Error) => getPlatform().notify.error(t`Ordner nicht geändert: ${error.message}`))

  const before = (key: string) => client.getQueryData<LearnedTaste>(queryKey)?.swipes.find((s) => s.key === key)?.answer

  return {
    answer: (title: Title, answer: Answer) => {
      const swipe = toSwipe(title, answer)
      const wasWanted = before(swipe.key) === 'like'
      update((taste) => withSwipe(taste, swipe), () => store.answer(swipe))
      if (wasWanted !== (answer === 'like')) void setWanted(title, answer === 'like')
    },
    remove: (swipe: Pick<Swipe, 'key'>) => {
      const old = client.getQueryData<LearnedTaste>(queryKey)?.swipes.find((s) => s.key === swipe.key)
      update((taste) => withoutSwipe(taste, swipe.key), () => store.remove(swipe.key))
      if (old?.answer === 'like') void setWanted(swipeTitle(old), false)
    },
    setText: (text: string) => {
      const textSwipes = ratedSwipes(client.getQueryData<LearnedTaste>(queryKey)?.swipes ?? []).length
      update((taste) => ({ ...taste, text, textSwipes }), () => store.setText(text, textSwipes))
    },
    clear: () => update(() => NOTHING_LEARNED, store.clear),
  }
}
