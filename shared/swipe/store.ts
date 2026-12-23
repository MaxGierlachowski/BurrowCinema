import { api, getDrawServer } from '../draws'
import type { Session } from '../jellyfin'
import { load, save } from '../storage'
import { NOTHING_LEARNED, withoutSwipe, withSwipe, type LearnedTaste, type Swipe } from './learn.ts'

type TasteStore = {
  load: () => Promise<LearnedTaste>
  answer: (swipe: Swipe) => Promise<unknown>
  remove: (key: string) => Promise<unknown>
  setText: (text: string, textSwipes: number) => Promise<unknown>
  clear: () => Promise<unknown>
}

const MAX_LOCAL = 500

const serverStore = (s: Session): TasteStore => {
  const put = (path: string, body: object) => api(s, path, { method: 'PUT', body: JSON.stringify(body) })
  return {
    load: () => api(s, '/taste'),
    answer: ({ key, ...swipe }) => put(`/taste/swipes/${key}`, swipe),
    remove: (key) => api(s, `/taste/swipes/${key}`, { method: 'DELETE' }),
    setText: (text, textSwipes) => put('/taste/text', { text, textSwipes }),
    clear: () => api(s, '/taste', { method: 'DELETE' }),
  }
}

function deviceStore(s: Session): TasteStore {
  const key = `bc.taste.${s.userId}`
  const read = () => load<LearnedTaste>(key, NOTHING_LEARNED)
  const change = async (next: LearnedTaste) => save(key, { ...next, swipes: next.swipes.slice(0, MAX_LOCAL) })
  return {
    load: async () => read(),
    answer: (swipe) => change(withSwipe(read(), swipe)),
    remove: (titleKey) => change(withoutSwipe(read(), titleKey)),
    setText: (text, textSwipes) => change({ ...read(), text, textSwipes }),
    clear: () => change(NOTHING_LEARNED),
  }
}

/** The answers of a user live on the Burrow Cinema server, for all devices; without one on this device. */
export const tasteStore = (s: Session) => (getDrawServer() ? serverStore(s) : deviceStore(s))
