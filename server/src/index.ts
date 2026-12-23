import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { existsSync } from 'node:fs'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { HTTPException } from 'hono/http-exception'
import { createDraw, deleteDraw, drawStats, endDraw, getDraw, listDraws, swipe, type NewDraw, type User } from './draws.ts'
import { addItem, deleteFolder, listFolders, removeItem, renameFolder, shareFolder } from './folders.ts'
import { mountMcp } from './mcp.ts'
import { mountOAuth } from './oauth.ts'
import { mountSupport } from './support.ts'
import { mountTaste } from './taste.ts'
import { mountTmdb } from './tmdb.ts'

const JELLYFIN_URL = (process.env.JELLYFIN_URL ?? '').replace(/\/+$/, '')
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGIN ?? 'https://maxgierlachowski.github.io').split(',')
const PORT = Number(process.env.PORT ?? 8787)
const PUBLIC_DIR = process.env.PUBLIC_DIR ?? './public'

if (!JELLYFIN_URL) throw new Error('JELLYFIN_URL is required')

// Identity comes from Jellyfin: the app's token is checked against /Users/Me and cached briefly.
const identities = new Map<string, { user: User; expires: number }>()

async function identify(authorization: string | undefined): Promise<User> {
  if (!authorization) throw new HTTPException(401, { message: 'Nicht angemeldet' })
  const cached = identities.get(authorization)
  if (cached && cached.expires > Date.now()) return cached.user

  const res = await fetch(`${JELLYFIN_URL}/Users/Me`, { headers: { Authorization: authorization } }).catch(() => null)
  if (!res) throw new HTTPException(502, { message: 'Jellyfin nicht erreichbar' })
  if (!res.ok) throw new HTTPException(401, { message: 'Jellyfin Anmeldung ungültig' })
  const me = (await res.json()) as { Id: string; Name: string }
  const user = { id: me.Id, name: me.Name }
  identities.set(authorization, { user, expires: Date.now() + 5 * 60_000 })
  return user
}

const app = new Hono<{ Variables: { user: User } }>()

app.use('/api/*', cors({ origin: ALLOWED_ORIGINS, allowMethods: ['GET', 'POST', 'PUT', 'DELETE'] }))
app.get('/api/health', (c) => c.json({ ok: true }))
mountSupport(app)
app.use('/api/*', async (c, next) => {
  c.set('user', await identify(c.req.header('Authorization')))
  await next()
})

// The app's Android log, sent by hand from its settings after a crash without a report. It only goes to the server log.
app.post('/api/diagnostics', async (c) => {
  const { device, log } = await c.req.json<{ device?: string; log?: string }>()
  console.log(`[diagnostics] ${c.get('user').name} · ${device}\n${String(log ?? '').slice(-300_000)}\n[diagnostics end]`)
  return c.body(null, 204)
})

// Auslosung (logic in draws.ts, shared with the MCP tools)
app.get('/api/draws', (c) => c.json(listDraws(c.get('user'))))
app.post('/api/draws', async (c) => c.json(createDraw(c.get('user'), await c.req.json<NewDraw>()), 201))
app.get('/api/draws/:id', (c) => c.json(getDraw(c.req.param('id'), c.get('user'))))
app.put('/api/draws/:id/swipes/:key', async (c) => {
  const { like } = await c.req.json<{ like: boolean }>()
  swipe(c.req.param('id'), c.get('user'), c.req.param('key'), like)
  return c.body(null, 204)
})
app.delete('/api/draws/:id/swipes/:key', (c) => {
  swipe(c.req.param('id'), c.get('user'), c.req.param('key'), null)
  return c.body(null, 204)
})
app.post('/api/draws/:id/end', (c) => {
  endDraw(c.req.param('id'), c.get('user'))
  return c.body(null, 204)
})
app.delete('/api/draws/:id', (c) => {
  deleteDraw(c.req.param('id'), c.get('user'))
  return c.body(null, 204)
})
app.get('/api/stats', (c) => c.json(drawStats(c.get('user'))))

// Entdecken: TMDB with the server's key and a cache (tmdb.ts)
mountTmdb(app)

// Swipen: the answers and the learned taste of each user (taste.ts)
mountTaste(app)

// Shared folders (logic in folders.ts, shared with the MCP tools)
app.get('/api/folders', (c) => c.json(listFolders(c.get('user'))))
app.put('/api/folders/:id', async (c) => c.json(shareFolder(c.get('user'), { ...(await c.req.json()), id: c.req.param('id') })))
app.put('/api/folders/:id/name', async (c) => {
  renameFolder(c.req.param('id'), c.get('user'), (await c.req.json<{ name: string }>()).name)
  return c.body(null, 204)
})
app.put('/api/folders/:id/items/:key', async (c) => {
  addItem(c.req.param('id'), c.get('user'), { ...(await c.req.json()), key: c.req.param('key') })
  return c.body(null, 204)
})
app.delete('/api/folders/:id/items/:key', (c) => {
  removeItem(c.req.param('id'), c.get('user'), c.req.param('key'))
  return c.body(null, 204)
})
app.delete('/api/folders/:id', (c) => {
  deleteFolder(c.req.param('id'), c.get('user'))
  return c.body(null, 204)
})

// MCP for Claude and other clients at /mcp, with an OAuth login against Jellyfin.
mountOAuth(app, JELLYFIN_URL)
mountMcp(app, JELLYFIN_URL)

// In the all in one image the built web app sits next to the API, so both share one address.
if (existsSync(PUBLIC_DIR)) {
  app.use(
    '/*',
    serveStatic({
      root: PUBLIC_DIR,
      onFound: (path, c) => {
        c.header('Cache-Control', path.endsWith('.html') ? 'no-cache' : 'public, max-age=31536000, immutable')
      },
    }),
  )
}

app.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ message: err.message }, err.status)
  console.error(err)
  return c.json({ message: 'Interner Fehler' }, 500)
})

serve({ fetch: app.fetch, port: PORT }, () => console.log(`Burrow Cinema on :${PORT}, Jellyfin at ${JELLYFIN_URL}`))
