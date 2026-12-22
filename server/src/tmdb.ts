import type { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import type { User } from './draws.ts'

// Entdecken in the apps asks TMDB through here, so one key on the server serves every user and device.
const KEY = process.env.TMDB_API_KEY ?? ''
const BASE = (process.env.TMDB_BASE_URL ?? 'https://api.themoviedb.org/3').replace(/\/+$/, '')
const TTL_MS = 6 * 3_600_000
const MAX_ENTRIES = 2000
const ALLOWED = /^\/(trending|movie|tv|discover|search|genre)\/[\w/]+$/

const cache = new Map<string, { at: number; body: string }>()

async function fetchTmdb(path: string, params: URLSearchParams) {
  params.delete('api_key')
  params.sort()
  const key = `${path}?${params}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < TTL_MS) return hit.body

  // A v4 read token goes into the header, a v3 key into the address.
  const bearer = KEY.includes('.')
  if (!bearer) params.set('api_key', KEY)
  const res = await fetch(`${BASE}${path}?${params}`, { headers: bearer ? { Authorization: `Bearer ${KEY}` } : {} }).catch(() => null)
  if (!res) throw new HTTPException(502, { message: 'TMDB nicht erreichbar' })
  if (!res.ok) throw new HTTPException(res.status === 404 ? 404 : 502, { message: `TMDB: Fehler ${res.status}` })
  const body = await res.text()
  if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!)
  cache.set(key, { at: Date.now(), body })
  return body
}

export function mountTmdb(app: Hono<{ Variables: { user: User } }>) {
  app.get('/api/tmdb/*', async (c) => {
    if (!KEY) throw new HTTPException(503, { message: 'Entdecken ist auf dem Server nicht eingerichtet (TMDB_API_KEY fehlt)' })
    const path = c.req.path.replace(/^\/api\/tmdb/, '')
    if (!ALLOWED.test(path)) throw new HTTPException(404, { message: 'Unbekannter Pfad' })
    const body = await fetchTmdb(path, new URL(c.req.url).searchParams)
    return c.body(body, 200, { 'Content-Type': 'application/json' })
  })
}
