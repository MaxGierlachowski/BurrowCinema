import { createHash, randomBytes, randomUUID } from 'node:crypto'
import type { Context, Hono } from 'hono'
import { cors } from 'hono/cors'
import { db } from './db.ts'

/**
 * OAuth 2.1 authorization server for the MCP endpoint, as MCP clients like Claude expect it:
 * metadata discovery (RFC 8414, RFC 9728), dynamic client registration (RFC 7591), authorization code with PKCE
 * and rotating refresh tokens. The login itself is the user's Jellyfin account, checked against JELLYFIN_URL.
 */

export type McpUser = { id: string; name: string; jellyfinToken: string; clientId: string; tokenHash: string }

const ACCESS_TTL = 60 * 60_000
const REFRESH_TTL = 90 * 24 * 60 * 60_000
const REQUEST_TTL = 10 * 60_000
const CODE_TTL = 60_000
const SCOPE = 'burrowcinema'

const sha256 = (value: string) => createHash('sha256').update(value).digest()
const hash = (value: string) => sha256(value).toString('hex')
const newToken = () => randomBytes(32).toString('base64url')

/** The address clients use; behind a proxy (Dokploy, Traefik) it comes from the forwarded headers. */
export function baseUrl(c: Context) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/+$/, '')
  const url = new URL(c.req.url)
  const proto = c.req.header('x-forwarded-proto')?.split(',')[0].trim() || url.protocol.slice(0, -1)
  const host = c.req.header('x-forwarded-host')?.split(',')[0].trim() || c.req.header('host') || url.host
  return `${proto}://${host}`
}

export const resourceMetadataUrl = (c: Context) => `${baseUrl(c)}/.well-known/oauth-protected-resource`

type Client = { id: string; name: string; redirect_uris: string }
type Pending = { clientId: string; clientName: string; redirectUri: string; state?: string; challenge: string; expires: number }
type Code = Omit<McpUser, 'tokenHash'> & { redirectUri: string; challenge: string; expires: number }

// Short lived steps of the flow stay in memory; a restart only means logging in again.
const pending = new Map<string, Pending>()
const codes = new Map<string, Code>()
const attempts = new Map<string, { count: number; reset: number }>()

function loadClient(id: string | undefined) {
  if (!id) return undefined
  return db.prepare('SELECT id, name, redirect_uris FROM oauth_clients WHERE id = ?').get(id) as Client | undefined
}

/** https, loopback http for local tools, or an app scheme; never script or file URLs. */
function validRedirect(uri: string) {
  try {
    const url = new URL(uri)
    if (['javascript:', 'data:', 'file:', 'vbscript:'].includes(url.protocol)) return false
    if (url.protocol === 'http:') return ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    return !url.hash
  } catch {
    return false
  }
}

function issueTokens(user: Omit<McpUser, 'tokenHash'>) {
  const access = newToken()
  const refresh = newToken()
  const insert = db.prepare(
    'INSERT INTO oauth_tokens (hash, kind, client_id, user_id, user_name, jellyfin_token, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
  insert.run(hash(access), 'access', user.clientId, user.id, user.name, user.jellyfinToken, Date.now() + ACCESS_TTL)
  insert.run(hash(refresh), 'refresh', user.clientId, user.id, user.name, user.jellyfinToken, Date.now() + REFRESH_TTL)
  return { access_token: access, token_type: 'Bearer', expires_in: ACCESS_TTL / 1000, refresh_token: refresh, scope: SCOPE }
}

/** The user behind a Bearer access token, or undefined. */
export function verifyAccessToken(authorization: string | undefined): McpUser | undefined {
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) return undefined
  const tokenHash = hash(token)
  const row = db
    .prepare("SELECT client_id, user_id, user_name, jellyfin_token FROM oauth_tokens WHERE hash = ? AND kind = 'access' AND expires_at > ?")
    .get(tokenHash, Date.now()) as { client_id: string; user_id: string; user_name: string; jellyfin_token: string } | undefined
  if (!row) return undefined
  return { id: row.user_id, name: row.user_name, jellyfinToken: row.jellyfin_token, clientId: row.client_id, tokenHash }
}

/** Jellyfin no longer accepts the login (signed out there): drop every token of that connection. */
export function revokeConnection(user: McpUser) {
  db.prepare('DELETE FROM oauth_tokens WHERE client_id = ? AND user_id = ? AND jellyfin_token = ?').run(user.clientId, user.id, user.jellyfinToken)
}

async function jellyfinLogin(jellyfinUrl: string, clientId: string, clientName: string, username: string, password: string) {
  const deviceId = `mcp-${hash(`${clientId}:${username.toLowerCase()}`).slice(0, 24)}`
  const res = await fetch(`${jellyfinUrl}/Users/AuthenticateByName`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `MediaBrowser Client="Burrow Cinema MCP", Device="${clientName.replace(/"/g, '')}", DeviceId="${deviceId}", Version="1.0"`,
    },
    body: JSON.stringify({ Username: username, Pw: password }),
  }).catch(() => null)
  if (!res) return { error: 'Jellyfin ist gerade nicht erreichbar.' }
  if (!res.ok) return { error: 'Benutzername oder Passwort stimmt nicht.' }
  const data = (await res.json()) as { AccessToken: string; User: { Id: string; Name: string } }
  return { user: { id: data.User.Id, name: data.User.Name, jellyfinToken: data.AccessToken } }
}

const escape = (value: string) => value.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`)

/** The login page: Burrow Cinema colors, German, one form. */
function loginPage({ requestId, clientName, error, username = '' }: { requestId: string; clientName: string; error?: string; username?: string }) {
  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Burrow Cinema verbinden</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 16px; background: #110d0a; color: #f6f1e9;
    font: 16px/1.5 system-ui, -apple-system, Segoe UI, Roboto, sans-serif; }
  main { width: 100%; max-width: 380px; background: #1b1612; border: 1px solid #f6ede017; border-radius: 16px; padding: 28px; }
  h1 { margin: 0 0 4px; font-size: 22px; }
  p { margin: 0 0 20px; color: #a9a094; font-size: 14px; }
  label { display: block; margin: 14px 0 6px; font-size: 14px; font-weight: 600; }
  input { width: 100%; height: 44px; padding: 0 12px; border-radius: 10px; border: 1px solid #f6ede024; background: #28211d; color: inherit; font: inherit; }
  input:focus { outline: 2px solid #f3bd5c99; outline-offset: 1px; }
  .error { margin: 16px 0 0; padding: 10px 12px; border-radius: 10px; background: #ef685622; color: #ef6856; font-size: 14px; }
  .actions { display: flex; gap: 8px; margin-top: 22px; }
  button { flex: 1; height: 44px; border: 0; border-radius: 10px; font: inherit; font-weight: 600; cursor: pointer; }
  .allow { background: #f3bd5c; color: #271a09; }
  .deny { background: #2a241f; color: #f6f1e9; }
  small { display: block; margin-top: 18px; color: #a9a094; font-size: 12px; }
</style></head>
<body><main>
  <h1>Burrow Cinema verbinden</h1>
  <p><strong>${escape(clientName)}</strong> möchte mit deinem Jellyfin Account auf Burrow Cinema zugreifen: Bibliothek durchsuchen, Bewertungen und Ordner lesen und ändern, Downloads ansehen und Titel anfragen.</p>
  <form method="post" action="/oauth/authorize">
    <input type="hidden" name="request_id" value="${escape(requestId)}">
    <label for="username">Jellyfin Benutzername</label>
    <input id="username" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required value="${escape(username)}">
    <label for="password">Passwort</label>
    <input id="password" name="password" type="password" autocomplete="current-password">
    ${error ? `<div class="error">${escape(error)}</div>` : ''}
    <div class="actions">
      <button class="deny" name="action" value="deny" formnovalidate>Abbrechen</button>
      <button class="allow" name="action" value="allow">Anmelden und erlauben</button>
    </div>
  </form>
  <small>Die Verbindung lässt sich jederzeit in Jellyfin unter Geräte (Burrow Cinema MCP) trennen.</small>
</main></body></html>`
}

function errorPage(message: string) {
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Burrow Cinema</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;padding:16px;background:#110d0a;color:#f6f1e9;font:16px/1.5 system-ui,sans-serif}main{max-width:380px;background:#1b1612;border-radius:16px;padding:28px}</style>
</head><body><main><h1 style="margin:0 0 8px;font-size:20px">Verbindung nicht möglich</h1><p style="margin:0;color:#a9a094">${escape(message)}</p></main></body></html>`
}

function redirectWith(uri: string, params: Record<string, string | undefined>) {
  const url = new URL(uri)
  for (const [key, value] of Object.entries(params)) if (value !== undefined) url.searchParams.set(key, value)
  return url.toString()
}

async function formBody(c: Context): Promise<Record<string, string>> {
  const type = c.req.header('content-type') ?? ''
  if (type.includes('application/json')) return ((await c.req.json().catch(() => ({}))) ?? {}) as Record<string, string>
  const body = await c.req.parseBody().catch(() => ({}))
  return Object.fromEntries(Object.entries(body).map(([k, v]) => [k, String(v)]))
}

const oauthError = (c: Context, error: string, description: string, status: 400 | 401 = 400) =>
  c.json({ error, error_description: description }, status, { 'Cache-Control': 'no-store' })

export function mountOAuth(app: Hono<any>, jellyfinUrl: string) {
  // Discovery and the token endpoint are called from browsers by some MCP tools; no cookies are involved.
  app.use('/.well-known/*', cors({ origin: '*' }))
  app.use('/oauth/token', cors({ origin: '*' }))
  app.use('/oauth/register', cors({ origin: '*' }))

  const protectedResource = (c: Context) =>
    c.json({
      resource: `${baseUrl(c)}/mcp`,
      authorization_servers: [baseUrl(c)],
      scopes_supported: [SCOPE],
      bearer_methods_supported: ['header'],
      resource_name: 'Burrow Cinema',
    })
  app.get('/.well-known/oauth-protected-resource', protectedResource)
  app.get('/.well-known/oauth-protected-resource/mcp', protectedResource)

  app.get('/.well-known/oauth-authorization-server', (c) => {
    const base = baseUrl(c)
    return c.json({
      issuer: base,
      authorization_endpoint: `${base}/oauth/authorize`,
      token_endpoint: `${base}/oauth/token`,
      registration_endpoint: `${base}/oauth/register`,
      scopes_supported: [SCOPE],
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
    })
  })

  app.post('/oauth/register', async (c) => {
    const body = (await c.req.json().catch(() => null)) as { redirect_uris?: unknown; client_name?: unknown } | null
    const uris = Array.isArray(body?.redirect_uris) ? body.redirect_uris.filter((u): u is string => typeof u === 'string') : []
    if (!uris.length || uris.length > 10 || !uris.every(validRedirect)) {
      return oauthError(c, 'invalid_redirect_uri', 'Mindestens eine gültige redirect_uri (https oder localhost) ist nötig')
    }
    const name = typeof body?.client_name === 'string' && body.client_name.trim() ? body.client_name.trim().slice(0, 80) : 'MCP Client'
    const id = randomUUID()
    db.prepare('INSERT INTO oauth_clients (id, name, redirect_uris, created_at) VALUES (?, ?, ?, ?)').run(id, name, JSON.stringify(uris), Date.now())
    return c.json(
      {
        client_id: id,
        client_name: name,
        redirect_uris: uris,
        client_id_issued_at: Math.floor(Date.now() / 1000),
        token_endpoint_auth_method: 'none',
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        scope: SCOPE,
      },
      201,
    )
  })

  app.get('/oauth/authorize', (c) => {
    const q = c.req.query()
    const client = loadClient(q.client_id)
    const uris = client ? (JSON.parse(client.redirect_uris) as string[]) : []
    const redirectUri = q.redirect_uri ?? (uris.length === 1 ? uris[0] : undefined)
    // Without a known client and redirect there is nowhere safe to send an error to.
    if (!client) return c.html(errorPage('Diese App ist bei Burrow Cinema nicht registriert. Bitte die Verbindung neu einrichten.'), 400)
    if (!redirectUri || !uris.includes(redirectUri)) return c.html(errorPage('Die Rücksprungadresse dieser App ist nicht registriert.'), 400)

    if (q.response_type !== 'code') return c.redirect(redirectWith(redirectUri, { error: 'unsupported_response_type', state: q.state }))
    if (!q.code_challenge || q.code_challenge_method !== 'S256') {
      return c.redirect(redirectWith(redirectUri, { error: 'invalid_request', error_description: 'PKCE mit S256 ist nötig', state: q.state }))
    }
    const requestId = newToken()
    pending.set(requestId, { clientId: client.id, clientName: client.name, redirectUri, state: q.state, challenge: q.code_challenge, expires: Date.now() + REQUEST_TTL })
    return c.html(loginPage({ requestId, clientName: client.name }))
  })

  app.post('/oauth/authorize', async (c) => {
    const body = await formBody(c)
    const request = pending.get(body.request_id ?? '')
    if (!request || request.expires < Date.now()) return c.html(errorPage('Die Anmeldung ist abgelaufen. Bitte in der App erneut verbinden.'), 400)
    if (body.action === 'deny') {
      pending.delete(body.request_id)
      return c.redirect(redirectWith(request.redirectUri, { error: 'access_denied', state: request.state }))
    }

    // A few attempts per address and ten minutes, so the form cannot be used to guess passwords.
    const ip = c.req.header('x-forwarded-for')?.split(',')[0].trim() || 'local'
    const limit = attempts.get(ip)
    if (limit && limit.reset > Date.now() && limit.count >= 10) {
      return c.html(loginPage({ requestId: body.request_id, clientName: request.clientName, error: 'Zu viele Versuche. Bitte in ein paar Minuten erneut.', username: body.username }), 429)
    }

    const result = await jellyfinLogin(jellyfinUrl, request.clientId, request.clientName, body.username ?? '', body.password ?? '')
    if (!result.user) {
      attempts.set(ip, limit && limit.reset > Date.now() ? { ...limit, count: limit.count + 1 } : { count: 1, reset: Date.now() + REQUEST_TTL })
      return c.html(loginPage({ requestId: body.request_id, clientName: request.clientName, error: result.error, username: body.username }), 401)
    }

    pending.delete(body.request_id)
    const code = newToken()
    codes.set(code, { ...result.user, clientId: request.clientId, redirectUri: request.redirectUri, challenge: request.challenge, expires: Date.now() + CODE_TTL })
    return c.redirect(redirectWith(request.redirectUri, { code, state: request.state, iss: baseUrl(c) }))
  })

  app.post('/oauth/token', async (c) => {
    const body = await formBody(c)
    c.header('Cache-Control', 'no-store')

    if (body.grant_type === 'authorization_code') {
      const code = codes.get(body.code ?? '')
      codes.delete(body.code ?? '') // one use only, also when the exchange fails
      if (!code || code.expires < Date.now()) return oauthError(c, 'invalid_grant', 'Der Code ist ungültig oder abgelaufen')
      if (code.clientId !== body.client_id || (body.redirect_uri && body.redirect_uri !== code.redirectUri)) {
        return oauthError(c, 'invalid_grant', 'Client oder redirect_uri passen nicht zum Code')
      }
      const verifier = body.code_verifier ?? ''
      if (sha256(verifier).toString('base64url') !== code.challenge) return oauthError(c, 'invalid_grant', 'PKCE Prüfung fehlgeschlagen')
      return c.json(issueTokens(code))
    }

    if (body.grant_type === 'refresh_token') {
      const tokenHash = hash(body.refresh_token ?? '')
      const row = db
        .prepare("SELECT client_id, user_id, user_name, jellyfin_token FROM oauth_tokens WHERE hash = ? AND kind = 'refresh' AND expires_at > ?")
        .get(tokenHash, Date.now()) as { client_id: string; user_id: string; user_name: string; jellyfin_token: string } | undefined
      if (!row || (body.client_id && body.client_id !== row.client_id)) return oauthError(c, 'invalid_grant', 'Refresh Token ungültig oder abgelaufen')
      // Rotation: the used refresh token is gone, a new pair takes its place.
      db.prepare('DELETE FROM oauth_tokens WHERE hash = ?').run(tokenHash)
      return c.json(issueTokens({ id: row.user_id, name: row.user_name, jellyfinToken: row.jellyfin_token, clientId: row.client_id }))
    }

    return oauthError(c, 'unsupported_grant_type', 'Nur authorization_code und refresh_token')
  })

  // Housekeeping: expired tokens and flow steps.
  setInterval(() => {
    const now = Date.now()
    db.prepare('DELETE FROM oauth_tokens WHERE expires_at < ?').run(now)
    for (const map of [pending, codes] as Map<string, { expires: number }>[]) for (const [key, value] of map) if (value.expires < now) map.delete(key)
    for (const [key, value] of attempts) if (value.reset < now) attempts.delete(key)
  }, 10 * 60_000).unref()
}
