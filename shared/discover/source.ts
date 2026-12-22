import { api, getDrawServer } from '../draws'
import { locale } from '../i18n'
import type { Session } from '../jellyfin'
import { getSettings, updateSettings } from '../userSettings'
import { normalizeUrl } from '../storage'
import { seerrSource } from './seerr.ts'
import { query, tmdbKeyGetter, tmdbSource } from './tmdb.ts'
import type { DiscoverSettings, DiscoverSource } from './types.ts'

export const TMDB_URL = 'https://api.themoviedb.org/3'

export const discoverSettings = (): DiscoverSettings => getSettings().discover ?? {}

export function setDiscover(change: Partial<DiscoverSettings>) {
  const next = { ...discoverSettings(), ...change }
  if (next.seerr) next.seerr = { url: normalizeUrl(next.seerr.url), apiKey: next.seerr.apiKey.trim() }
  if (next.ai) next.ai = { ...next.ai, url: normalizeUrl(next.ai.url) }
  return updateSettings({ discover: next })
}

/**
 * Where Entdecken gets its titles: the user's own TMDB key, else Seerr, else the Burrow Cinema server (which holds
 * a TMDB key for everyone). The first two need no own server.
 */
export function discoverSource(s: Session): DiscoverSource | undefined {
  const d = discoverSettings()
  const language = locale()
  if (d.tmdb?.apiKey) return tmdbSource(tmdbKeyGetter(d.tmdb.url ?? TMDB_URL, d.tmdb.apiKey), 'TMDB', language)
  if (d.seerr?.url) return seerrSource(d.seerr, language)
  if (getDrawServer()) return tmdbSource((path, params) => api(s, `/tmdb${path}?${query(params)}`), 'Burrow Cinema Server', language)
  return undefined
}
