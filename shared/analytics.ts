import { getPlatform, uuid } from './platform.ts'

/**
 * Product analytics through the shared OpenPanel (docs/analytics.md lists every event). Opt-in: nothing leaves the
 * device before the user agrees, and a no drops what was collected. Only the store builds of the app configure it
 * (app/src/lib/analytics.ts); web, development builds and tests send nothing. Never track titles, Jellyfin or TMDB
 * ids, search terms, folder or draw names, server addresses, user names or any other free text.
 */
export type AnalyticsProps = Record<string, string | number | boolean | undefined>
type AnalyticsEvent = { name: string; properties: AnalyticsProps }

export type AnalyticsConfig = {
  /** OpenPanel API, e.g. https://analytics.example/api */
  url: string
  /** Write client of the Burrow Cinema project: may only send events. */
  clientId: string
  clientSecret: string
  /** Sent with every event: release, country, system, model. */
  device: AnalyticsProps
  userAgent: string
}

type State = {
  /** null until the user decides. */
  consent: boolean | null
  /** Random, only while the user agrees, never the Jellyfin user id. */
  id: string | null
  /** Not sent yet; only kept across restarts with consent. */
  queue: AnalyticsEvent[]
}

const KEY = 'bc.analytics'
// Apple TV keeps settings in NSUserDefaults (500 KB for everything), so the queue stays small.
const MAX_QUEUE = 100

let config: AnalyticsConfig | undefined
let state: State = { consent: null, id: null, queue: [] }
const listeners = new Set<() => void>()

function update(next: Partial<State>) {
  state = { ...state, ...next }
  const { consent, id, queue } = state
  try {
    getPlatform().storage.setItem(KEY, JSON.stringify({ consent, id, queue: consent ? queue : [] }))
  } catch {
    // Storage full or unavailable: the events of this run are still sent.
  }
}

function stored(): Partial<State> {
  try {
    return JSON.parse(getPlatform().storage.getItem(KEY) ?? '{}')
  } catch {
    return {}
  }
}

/** Called once at app start by builds that have an analytics server. */
export function configureAnalytics(next: AnalyticsConfig) {
  config = next
  state = { consent: null, id: null, queue: [], ...stored() }
}

export const analyticsAvailable = () => !!config

const MEDIA_TYPES: Record<string, string> = { Movie: 'movie', Episode: 'episode', Series: 'series', 'Movie,Series': 'mixed' }
/** The kind of a Jellyfin item for events (movie, episode, series, mixed, other), never its title or id. */
export const mediaType = (type?: string) => MEDIA_TYPES[type ?? ''] ?? 'other'

export const getConsent = () => state.consent

export function onConsentChange(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** The answer to the question, or the switch in the settings. A yes makes a new random id, a no forgets it. */
export function setConsent(consent: boolean) {
  if (consent === state.consent) return
  update(consent ? { consent, id: uuid() } : { consent, id: null, queue: [] })
  listeners.forEach((listener) => listener())
  void flushAnalytics()
}

/** Records an event and sends it as soon as the user agreed and the device is online. */
export function track(name: string, properties: AnalyticsProps = {}) {
  if (!config || state.consent === false) return
  const event = { name, properties: { ...config.device, ...properties, __timestamp: new Date().toISOString() } }
  update({ queue: [...state.queue, event].slice(-MAX_QUEUE) })
  void flushAnalytics()
}

async function send({ name, properties }: AnalyticsEvent, id: string, { url, clientId, clientSecret, userAgent }: AnalyticsConfig) {
  const res = await fetch(`${url}/track`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'openpanel-client-id': clientId,
      'openpanel-client-secret': clientSecret,
      'user-agent': userAgent,
    },
    body: JSON.stringify({ type: 'track', payload: { name, profileId: id, properties: { ...properties, __deviceId: id } } }),
  })
  if (res.status === 429 || res.status >= 500) throw new Error(`Analytics answered ${res.status}`)
}

let flushing = false

/** Sends the queue in order. Whatever fails stays for the next event or app start; refused events are dropped. */
export async function flushAnalytics() {
  if (flushing || !config) return
  flushing = true
  try {
    while (state.id && state.queue[0]) {
      const event = state.queue[0]
      await send(event, state.id, config)
      update({ queue: state.queue.filter((e) => e !== event) })
    }
  } catch {
    // Offline or the server is down.
  } finally {
    flushing = false
  }
}
