// End to end check of the MCP endpoint: OAuth discovery, registration, Jellyfin login, PKCE, tools and refresh.
// Runs against server/src/index.ts on :8788 with .github/scripts/mock-jellyfin.cjs as Jellyfin (see server.yml).
import { createHash, randomBytes } from 'node:crypto'
const BASE = 'http://127.0.0.1:8788'
const log = (...a) => console.log(...a)
// Exit code 1 when any check fails.
const ok = (cond, msg) => { log(cond ? 'ok  ' : 'FAIL', msg); if (!cond) process.exitCode = 1 }

let r = await fetch(`${BASE}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
ok(r.status === 401 && /resource_metadata=/.test(r.headers.get('www-authenticate') ?? ''), `401 with resource_metadata (${r.headers.get('www-authenticate')})`)
const prm = await (await fetch(`${BASE}/.well-known/oauth-protected-resource`)).json()
ok(prm.resource === `${BASE}/mcp`, 'protected resource metadata')
const asm = await (await fetch(`${BASE}/.well-known/oauth-authorization-server`)).json()
ok(asm.code_challenge_methods_supported?.includes('S256'), 'authorization server metadata')

const reg = await (await fetch(asm.registration_endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_name: 'Claude', redirect_uris: ['https://claude.ai/api/mcp/auth_callback'] }) })).json()
ok(!!reg.client_id, 'client registered')
const bad = await fetch(asm.registration_endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ redirect_uris: ['http://evil.example/cb'] }) })
ok(bad.status === 400, 'non loopback http redirect rejected')

const verifier = randomBytes(32).toString('base64url')
const challenge = createHash('sha256').update(verifier).digest('base64url')
const authUrl = `${asm.authorization_endpoint}?response_type=code&client_id=${reg.client_id}&redirect_uri=${encodeURIComponent('https://claude.ai/api/mcp/auth_callback')}&code_challenge=${challenge}&code_challenge_method=S256&state=xyz&scope=burrowcinema`
const page = await (await fetch(authUrl)).text()
const requestId = page.match(/name="request_id" value="([^"]+)"/)?.[1]
ok(!!requestId && page.includes('Burrow Cinema verbinden'), 'login page')

const wrong = await fetch(`${BASE}/oauth/authorize`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ request_id: requestId, username: 'max', password: 'nope', action: 'allow' }) })
ok(wrong.status === 401 && (await wrong.text()).includes('stimmt nicht'), 'wrong password shows an error')

// Whoever guesses passwords is stopped, also with a new made-up address in front of the one the proxy adds.
const guess = (i) => fetch(`${BASE}/oauth/authorize`, { method: 'POST', redirect: 'manual', headers: { 'X-Forwarded-For': `198.51.100.${i}, 203.0.113.9` }, body: new URLSearchParams({ request_id: requestId, username: 'max', password: 'nope', action: 'allow' }) })
const guesses = []
for (let i = 0; i < 11; i++) guesses.push((await guess(i)).status)
ok(guesses.slice(0, 10).every((s) => s === 401) && guesses[10] === 429, `the 11th wrong password is refused (${guesses.join()})`)

const login = await fetch(`${BASE}/oauth/authorize`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ request_id: requestId, username: 'max', password: 'secret', action: 'allow' }) })
const location = new URL(login.headers.get('location'))
ok(login.status === 302 && location.searchParams.get('state') === 'xyz' && location.searchParams.get('code'), `redirect with code (${location.origin}${location.pathname})`)
const code = location.searchParams.get('code')

const badPkce = await fetch(asm.token_endpoint, { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: reg.client_id, redirect_uri: 'https://claude.ai/api/mcp/auth_callback', code_verifier: 'wrong' }) })
ok(badPkce.status === 400, 'wrong PKCE verifier rejected (and the code is burned)')

// Second login for a fresh code, then the real exchange.
const page2 = await (await fetch(authUrl)).text()
const rid2 = page2.match(/name="request_id" value="([^"]+)"/)[1]
const login2 = await fetch(`${BASE}/oauth/authorize`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ request_id: rid2, username: 'max', password: 'secret', action: 'allow' }) })
const code2 = new URL(login2.headers.get('location')).searchParams.get('code')
const tokens = await (await fetch(asm.token_endpoint, { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', code: code2, client_id: reg.client_id, redirect_uri: 'https://claude.ai/api/mcp/auth_callback', code_verifier: verifier }) })).json()
ok(tokens.access_token && tokens.refresh_token && tokens.token_type === 'Bearer', 'tokens issued')

let id = 0
const rpc = async (method, params, token = tokens.access_token) => {
  const res = await fetch(`${BASE}/mcp`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'Mcp-Protocol-Version': '2025-06-18' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) })
  const text = await res.text()
  try { return JSON.parse(text) } catch { return { status: res.status, text } }
}
const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } })
ok(init.result?.serverInfo?.name === 'burrow-cinema', `initialize (${JSON.stringify(init).slice(0, 120)})`)
const list = await rpc('tools/list', {})
ok(list.result?.tools?.length === 24, `tools/list: ${list.result?.tools?.map((t) => t.name).join(', ')}`)
const tool = async (name, args) => {
  const res = await rpc('tools/call', { name, arguments: args })
  const text = res.result?.content?.[0]?.text
  return { error: res.result?.isError || res.error, text, data: (() => { try { return JSON.parse(text) } catch { return undefined } })() }
}
const search = await tool('search_library', { query: 'Dune' })
ok(search.data?.[0]?.title === 'Dune', `search_library Dune -> ${search.text?.slice(0, 80)}`)
const browse = await tool('browse_library', { type: 'movie', genre: 'Science Fiction' })
ok(browse.data?.total === 2, `browse_library Science Fiction total ${browse.data?.total}`)
ok((await tool('list_genres', { type: 'movie' })).data?.includes('Science Fiction'), 'list_genres')
const series = await tool('get_title', { id: 's0' })
ok(series.data?.seasons?.length === 1, `get_title series has seasons`)
ok(Array.isArray((await tool('continue_watching', {})).data), 'continue_watching')
ok(Array.isArray((await tool('next_up', {})).data), 'next_up')
ok(Array.isArray((await tool('recently_added', { type: 'movie' })).data), 'recently_added')
const rate = await tool('rate_title', { id: 'm1', stars: 5 })
ok(rate.data?.myStars === 5, `rate_title Arrival 5 -> ${rate.text}`)
const rateSeries = await tool('rate_title', { id: 's0', stars: 3 })
ok(rateSeries.error && /Staffel/.test(rateSeries.text), 'rate_title rejects a whole series')
const ratings = await tool('my_ratings', {})
ok(ratings.data?.[0]?.title === 'Arrival' && ratings.data[0].myStars === 5, `my_ratings -> ${ratings.text?.slice(0, 80)}`)
ok((await tool('set_watched', { id: 'm2', watched: true })).data?.watched === true, 'set_watched')
const add = await tool('add_to_folder', { folder: 'Filmabend', id: 'm0' })
ok(add.data?.titles === 1, `add_to_folder -> ${add.text}`)
const folders = await tool('list_folders', {})
ok(folders.data?.[0]?.titles?.[0]?.title === 'Dune', 'list_folders shows the new folder')
const dl = await tool('downloads', {})
ok(dl.data?.[0]?.title === 'Interstellar' && dl.data[0].progressPercent === 42, `downloads -> ${dl.text?.slice(0, 100)}`)
const wish = await tool('add_to_folder', { folder: 'Filmabend', id: '157336', source: 'radarr' })
ok(wish.data?.added === true && wish.data.inLibrary === false && wish.data.titles === 2, `add_to_folder from Radarr -> ${wish.text}`)
const again = await tool('add_to_folder', { folder: 'filmabend', id: '157336', source: 'radarr' })
ok(again.data?.added === false && again.data.titles === 2, 'adding the same title again keeps one entry')
ok((await tool('list_folders', {})).data?.[0]?.titles?.some((t) => t.title === 'Interstellar' && !t.inLibrary), 'list_folders shows the wish list entry')

// Already in Radarr with a profile that found nothing: switch the profile and search again.
const existing = await tool('request_title', { id: '157336', type: 'movie' })
ok(existing.data?.alreadyRequested === true && existing.data.qualityProfile === 'Ultra-HD', `request_title on an existing title -> ${existing.text?.slice(0, 120)}`)
const wrongProfile = await tool('request_title', { id: '157336', type: 'movie', quality_profile: 'SD' })
ok(wrongProfile.error && /HD-1080p/.test(wrongProfile.text), 'unknown profile lists the available ones')
const switched = await tool('request_title', { id: '157336', type: 'movie', quality_profile: 'hd-1080p', download: true })
ok(switched.data?.qualityProfile === 'HD-1080p' && switched.data.previousProfile === 'Ultra-HD' && switched.data.download && switched.data.searching, `profile switched -> ${switched.text?.slice(0, 120)}`)
const mock = await (await fetch('http://127.0.0.1:8096/__report')).json()
ok(mock.radarrProfiles.at(-1) === 2 && mock.radarrCommands.some((c) => c.name === 'MoviesSearch' && c.movieIds?.includes(7)), 'Radarr got the new profile and a search')
ok(mock.radarrTags.at(-1)?.includes('download'), 'Radarr got the download tag')

// One season of a series: Sonarr monitors season 2 next to season 1 and searches only that season.
const season = await tool('request_title', { id: '371980', type: 'series', season: 2 })
ok(season.data?.season === 2 && season.data.searching, `request_title season 2 -> ${season.text?.slice(0, 120)}`)
const sonarr = await (await fetch('http://127.0.0.1:8096/__report')).json()
ok(JSON.stringify(sonarr.sonarrSeasons.at(-1)) === '[1,2]', `Sonarr monitors seasons 1 and 2 (${JSON.stringify(sonarr.sonarrSeasons)})`)
ok(sonarr.sonarrCommands.some((c) => c.name === 'SeasonSearch' && c.seriesId === 1 && c.seasonNumber === 2), 'Sonarr searches season 2')
const noSeason = await tool('request_title', { id: '371980', type: 'series', season: 9 })
ok(noSeason.error && /1, 2/.test(noSeason.text), 'unknown season lists the known ones')

const refreshed = await (await fetch(asm.token_endpoint, { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: reg.client_id }) })).json()
ok(refreshed.access_token && refreshed.refresh_token !== tokens.refresh_token, 'refresh rotates')
const reuse = await fetch(asm.token_endpoint, { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: reg.client_id }) })
ok(reuse.status === 400, 'old refresh token no longer works')
ok((await rpc('tools/list', {}, refreshed.access_token)).result?.tools?.length === 24, 'new access token works')
ok((await rpc('tools/list', {}, 'garbage')).error === 'invalid_token', 'bad token -> 401 invalid_token')

// Auslosung through MCP; the vote goes through the normal app API (the mock's /Users/Me is Max).
ok((await tool('list_users', {})).data?.includes('Diana'), 'list_users')
const created = await tool('create_draw', { title: 'Sci Fi Abend', type: 'movie', genre: 'Science Fiction', invite: ['diana'], duration_hours: 2 })
ok(created.data?.titles === 2 && created.data?.participants?.length === 2, `create_draw -> ${created.text?.slice(0, 160)}`)
const drawId = created.data?.id
const badInvite = await tool('create_draw', { title: 'x', invite: ['Nobody'] })
ok(badInvite.error && /Unbekannte/.test(badInvite.text), 'create_draw rejects unknown users')
ok((await tool('list_draws', {})).data?.some((d) => d.id === drawId && d.status === 'running'), 'list_draws shows it running')
const running = await tool('draw_results', { id: drawId })
ok(running.data?.progress && !running.data?.ranking, 'draw_results hides votes while running')
const vote = await fetch(`${BASE}/api/draws/${drawId}/swipes/jellyfin:m0`, { method: 'PUT', headers: { Authorization: 'MediaBrowser Token="app"', 'Content-Type': 'application/json' }, body: JSON.stringify({ like: true }) })
ok(vote.status === 204, 'vote through the app API')
ok(!(await tool('end_draw', { id: drawId })).error, 'end_draw')
const ended = await tool('draw_results', { id: drawId })
ok(ended.data?.winner?.title === 'Dune', `draw_results winner -> ${ended.text?.slice(0, 160)}`)
ok((await tool('draw_stats', {})).data?.top?.[0]?.title === 'Dune', 'draw_stats')
const later = await tool('create_draw', { title: 'Später', starts_at: new Date(Date.now() + 3_600_000).toISOString(), duration_hours: 1 })
ok(later.data?.status === 'scheduled', 'create a scheduled draw')
ok((await tool('start_draw', { id: later.data?.id })).data?.status === 'running', 'start_draw')
ok((await tool('delete_draw', { id: later.data?.id })).data?.deleted === true, 'delete_draw')
ok((await tool('draw_results', { id: later.data?.id })).error, 'deleted draw is gone')
