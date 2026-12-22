import { randomUUID } from 'node:crypto'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import type { Hono } from 'hono'
import { cors } from 'hono/cors'
import { z } from 'zod'
import { createDraw, deleteDraw, drawStats, endDraw, getDraw, knownJellyfinBase, listDraws, startDraw, type ItemInput, type User } from './draws.ts'
import { addItem, listFolders, shareFolder } from './folders.ts'
import { resourceMetadataUrl, revokeConnection, verifyAccessToken, type McpUser } from './oauth.ts'

/**
 * MCP endpoint (Streamable HTTP, stateless): every request gets a fresh server whose tools act as the Jellyfin user
 * behind the OAuth token. Data formats (folders, settings, ratings) are the same as in the app and web app.
 */

class JellyfinAuthError extends Error {}

type Item = {
  Id: string
  Name: string
  Type: string
  ProductionYear?: number
  CommunityRating?: number
  Overview?: string
  Genres?: string[]
  RunTimeTicks?: number
  SeriesName?: string
  SeriesId?: string
  ParentIndexNumber?: number
  IndexNumber?: number
  ChildCount?: number
  ImageTags?: Record<string, string>
  UserData?: { Played?: boolean; IsFavorite?: boolean; Rating?: number; PlaybackPositionTicks?: number; UnplayedItemCount?: number }
}
type Items = { Items: Item[]; TotalRecordCount?: number }

const FIELDS = 'Overview,Genres,ChildCount,ProductionYear'
const TYPE = { movie: 'Movie', series: 'Series', episode: 'Episode', season: 'Season' } as const

function jellyfin(base: string, user: McpUser) {
  async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await fetch(`${base}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', Authorization: `MediaBrowser Client="Burrow Cinema MCP", Token="${user.jellyfinToken}"` },
    })
    if (res.status === 401) throw new JellyfinAuthError('Die Jellyfin Anmeldung ist nicht mehr gültig. Bitte Burrow Cinema in Claude neu verbinden.')
    if (!res.ok) throw new Error(`Jellyfin antwortet mit ${res.status}`)
    return (res.status === 204 ? undefined : await res.json().catch(() => undefined)) as T
  }
  const query = (params: Record<string, string | number | boolean | undefined>) =>
    new URLSearchParams(Object.entries({ userId: user.id, ...params }).flatMap(([k, v]) => (v === undefined || v === '' ? [] : [[k, String(v)]]))).toString()
  return { call, query }
}

const stars = (item: Item) => {
  const rating = item.UserData?.Rating
  return rating && rating > 0 ? Math.round(rating / 2) : undefined
}

/** What the model sees of a title: compact, with the user's own state. */
function summary(item: Item) {
  const code = item.ParentIndexNumber !== undefined && item.IndexNumber !== undefined ? `S${item.ParentIndexNumber}E${item.IndexNumber}` : undefined
  return {
    id: item.Id,
    title: item.Name,
    type: item.Type,
    series: item.SeriesName,
    episode: item.Type === 'Episode' ? code : undefined,
    year: item.ProductionYear,
    genres: item.Genres?.length ? item.Genres : undefined,
    communityRating: item.CommunityRating ? Math.round(item.CommunityRating * 10) / 10 : undefined,
    myStars: stars(item),
    watched: item.UserData?.Played || undefined,
    favorite: item.UserData?.IsFavorite || undefined,
    resumeAtMinutes: item.UserData?.PlaybackPositionTicks ? Math.round(item.UserData.PlaybackPositionTicks / 600_000_000) : undefined,
    unwatchedEpisodes: item.Type === 'Series' || item.Type === 'Season' ? item.UserData?.UnplayedItemCount : undefined,
  }
}

const result = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] })
const fail = (message: string) => ({ content: [{ type: 'text' as const, text: message }], isError: true })

type ArrKind = 'radarr' | 'sonarr'
type ArrConfig = { url: string; apiKey: string }
type Settings = { arr?: Partial<Record<ArrKind, ArrConfig>>; lastRequest?: Partial<Record<ArrKind, { qualityProfileId: number; rootFolderPath: string }>> }
type Folder = { id: string; name: string; items: { key: string; source: string; id: string; type: string; title: string; year?: number; rating?: number; poster?: string }[]; createdAt: number ; shared?: { owner: User; members: User[] } }

function buildServer(base: string, publicJellyfin: string | undefined, user: McpUser) {
  const { call, query } = jellyfin(base, user)
  const server = new McpServer({ name: 'burrow-cinema', version: '1.0.0' })

  // Same documents and client as the app (shared/jellyfin.ts prefsPath).
  const prefs = (doc: string) => `/DisplayPreferences/${doc}?${query({ client: 'BurrowCinema' })}`
  const readPref = async <T>(doc: string, key: string, fallback: T): Promise<T> => {
    const value = (await call<{ CustomPrefs?: Record<string, string> }>(prefs(doc))).CustomPrefs?.[key]
    return value ? (JSON.parse(value) as T) : fallback
  }
  const writePref = async (doc: string, key: string, value: unknown) => {
    const current = await call<{ CustomPrefs?: Record<string, string> }>(prefs(doc))
    await call(prefs(doc), { method: 'POST', body: JSON.stringify({ ...current, CustomPrefs: { ...current.CustomPrefs, [key]: JSON.stringify(value) } }) })
  }

  const arr = async (kind: ArrKind) => {
    const settings = await readPref<Settings>('burrowcinema-settings', 'settings', {})
    const config = settings.arr?.[kind]
    if (!config) throw new Error(`${kind === 'radarr' ? 'Radarr' : 'Sonarr'} ist in Burrow Cinema nicht eingerichtet (Einstellungen in der App).`)
    const label = kind === 'radarr' ? 'Radarr' : 'Sonarr'
    const fetchArr = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
      const res = await fetch(`${config.url}/api/v3${path}`, { ...init, headers: { 'X-Api-Key': config.apiKey, 'Content-Type': 'application/json' } }).catch(() => {
        throw new Error(`${label} ist vom Burrow Cinema Server aus nicht erreichbar (${config.url}).`)
      })
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { errorMessage?: string }[] | { message?: string } | null
        throw new Error((Array.isArray(body) ? body[0]?.errorMessage : body?.message) ?? `${label} antwortet mit ${res.status}`)
      }
      return res.json() as Promise<T>
    }
    return { fetchArr, settings }
  }

  const readOnly = { readOnlyHint: true, openWorldHint: false }

  /** Personal folders from Jellyfin and the shared ones from this server, like the app shows them. */
  const allFolders = async (): Promise<Folder[]> => [...(await readPref<Folder[]>('burrowcinema', 'folders', [])), ...listFolders(me)]

  /**
   * Posters need the Jellyfin address the devices use, not the server's internal one:
   * JELLYFIN_PUBLIC_URL, else what earlier folder entries or draws used.
   */
  const posterBase = (folders: Folder[] = []) => {
    if (publicJellyfin) return publicJellyfin
    const known = folders.flatMap((f) => f.items).find((i) => i.source === 'jellyfin' && i.poster?.includes('/Items/'))?.poster
    return known ? known.slice(0, known.indexOf('/Items/')) : knownJellyfinBase()
  }
  /** Same shape as fromJellyfin in shared/folders.ts, used by folders and draws. */
  const folderItem = (item: Item, poster: string | undefined): ItemInput => ({
    key: `jellyfin:${item.Id}`,
    source: 'jellyfin',
    id: item.Id,
    type: item.Type === 'Series' ? 'series' : 'movie',
    title: item.Name,
    year: item.ProductionYear,
    rating: item.CommunityRating,
    poster: item.ImageTags?.Primary && poster ? `${poster}/Items/${item.Id}/Images/Primary?maxWidth=400&quality=85` : undefined,
  })

  // Every tool reports failures as a readable tool error. An expired Jellyfin login also ends this connection,
  // so the next request is answered with 401 and the client asks the user to log in again.
  const register = ((name: string, config: unknown, handler: (...args: unknown[]) => Promise<unknown>) =>
    server.registerTool(name, config as never, (async (...args: unknown[]) => {
      try {
        return await handler(...args)
      } catch (error) {
        if (error instanceof JellyfinAuthError) revokeConnection(user)
        return fail(error instanceof Error ? error.message : String(error))
      }
    }) as never)) as typeof server.registerTool

  register(
    'search_library',
    {
      title: 'Bibliothek durchsuchen',
      description: 'Searches the Jellyfin library by title. Returns ids for the other tools, plus the user\'s stars, watched state and progress.',
      inputSchema: {
        query: z.string().min(1).describe('Title or part of it'),
        type: z.enum(['movie', 'series', 'episode', 'all']).default('all'),
        limit: z.number().int().min(1).max(50).default(20),
      },
      annotations: readOnly,
    },
    async ({ query: term, type, limit }) => {
      const types = type === 'all' ? 'Movie,Series,Episode' : TYPE[type]
      const data = await call<Items>(`/Items?${query({ searchTerm: term, IncludeItemTypes: types, Recursive: true, Limit: limit, Fields: FIELDS })}`)
      return result(data.Items.map(summary))
    },
  )

  register(
    'browse_library',
    {
      title: 'Bibliothek stöbern',
      description: 'Lists movies or series of the library, optionally by genre and watched state, sorted. Use list_genres for valid genre names.',
      inputSchema: {
        type: z.enum(['movie', 'series']),
        genre: z.string().optional(),
        filter: z.enum(['all', 'unwatched', 'watched', 'favorites']).default('all'),
        sort: z.enum(['added', 'name', 'year', 'rating', 'random']).default('added'),
        limit: z.number().int().min(1).max(100).default(30),
      },
      annotations: readOnly,
    },
    async ({ type, genre, filter, sort, limit }) => {
      const sortBy = { added: 'DateCreated', name: 'SortName', year: 'ProductionYear', rating: 'CommunityRating', random: 'Random' }[sort]
      const filters = { all: undefined, unwatched: 'IsUnplayed', watched: 'IsPlayed', favorites: 'IsFavorite' }[filter]
      const data = await call<Items>(
        `/Items?${query({ IncludeItemTypes: TYPE[type], Recursive: true, Genres: genre, Filters: filters, SortBy: sortBy, SortOrder: sort === 'name' ? 'Ascending' : 'Descending', Limit: limit, Fields: FIELDS })}`,
      )
      return result({ total: data.TotalRecordCount, items: data.Items.map(summary) })
    },
  )

  register(
    'list_genres',
    { title: 'Genres', description: 'Genre names present in the library for movies or series.', inputSchema: { type: z.enum(['movie', 'series']) }, annotations: readOnly },
    async ({ type }) => {
      const data = await call<Items>(`/Genres?${query({ IncludeItemTypes: TYPE[type], Recursive: true, SortBy: 'SortName' })}`)
      return result(data.Items.map((g) => g.Name))
    },
  )

  register(
    'get_title',
    {
      title: 'Titel Details',
      description: 'Details of a movie, series, season or episode. Series include their seasons (with season ids for rate_title), seasons their episodes.',
      inputSchema: { id: z.string() },
      annotations: readOnly,
    },
    async ({ id }) => {
      const [item] = (await call<Items>(`/Items?${query({ ids: id, Fields: `${FIELDS},People,Studios,Taglines` })}`)).Items
      if (!item) return fail('Titel nicht gefunden')
      const details = { ...summary(item), overview: item.Overview, runtimeMinutes: item.RunTimeTicks ? Math.round(item.RunTimeTicks / 600_000_000) : undefined }
      if (item.Type === 'Series') {
        const seasons = await call<Items>(`/Shows/${id}/Seasons?${query({ Fields: 'ChildCount' })}`)
        return result({ ...details, seasons: seasons.Items.map((s) => ({ ...summary(s), episodes: s.ChildCount })) })
      }
      if (item.Type === 'Season' && item.SeriesId) {
        const episodes = await call<Items>(`/Shows/${item.SeriesId}/Episodes?${query({ seasonId: id, Fields: 'Overview' })}`)
        return result({ ...details, episodes: episodes.Items.map(summary) })
      }
      return result(details)
    },
  )

  register(
    'continue_watching',
    { title: 'Weiterschauen', description: 'Titles the user started and has not finished.', inputSchema: { limit: z.number().int().min(1).max(50).default(15) }, annotations: readOnly },
    async ({ limit }) => {
      const data = await call<Items>(`/UserItems/Resume?${query({ Limit: limit, MediaTypes: 'Video', Fields: FIELDS })}`)
      return result(data.Items.map(summary))
    },
  )

  register(
    'next_up',
    { title: 'Nächste Folgen', description: 'The next unwatched episode of each series the user is watching.', inputSchema: { limit: z.number().int().min(1).max(50).default(15) }, annotations: readOnly },
    async ({ limit }) => {
      const data = await call<Items>(`/Shows/NextUp?${query({ Limit: limit, Fields: FIELDS })}`)
      return result(data.Items.map(summary))
    },
  )

  register(
    'recently_added',
    {
      title: 'Neu hinzugefügt',
      description: 'Newest titles in the library.',
      inputSchema: { type: z.enum(['movie', 'series', 'all']).default('all'), limit: z.number().int().min(1).max(50).default(20) },
      annotations: readOnly,
    },
    async ({ type, limit }) => {
      const types = type === 'all' ? 'Movie,Series' : TYPE[type]
      const data = await call<Item[]>(`/Items/Latest?${query({ IncludeItemTypes: types, Limit: limit, Fields: FIELDS })}`)
      return result(data.map(summary))
    },
  )

  register(
    'my_ratings',
    {
      title: 'Meine Bewertungen',
      description: 'All movies and seasons the user rated (1 to 5 stars), best first, with genres. A good basis for recommendations.',
      inputSchema: { type: z.enum(['movie', 'season', 'all']).default('all') },
      annotations: readOnly,
    },
    async ({ type }) => {
      const types = type === 'all' ? 'Movie,Season' : TYPE[type]
      const data = await call<Items>(`/Items?${query({ IncludeItemTypes: types, Recursive: true, Fields: 'Genres,ProductionYear', EnableImages: false })}`)
      const rated = data.Items.filter((item) => stars(item)).map(summary)
      return result(rated.sort((a, b) => (b.myStars ?? 0) - (a.myStars ?? 0)))
    },
  )

  register(
    'rate_title',
    {
      title: 'Bewerten',
      description: 'Rates a movie or a season with 1 to 5 stars (0 removes the rating). Series are rated season by season; get_title lists the season ids.',
      inputSchema: { id: z.string(), stars: z.number().int().min(0).max(5) },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ id, stars: value }) => {
      const [item] = (await call<Items>(`/Items?${query({ ids: id })}`)).Items
      if (!item) return fail('Titel nicht gefunden')
      if (item.Type !== 'Movie' && item.Type !== 'Season') return fail('Bewertet werden Filme und einzelne Staffeln. Mit get_title bekommst du die Staffel ids einer Serie.')
      await call(`/UserItems/${id}/UserData?${query({})}`, { method: 'POST', body: JSON.stringify({ Rating: value * 2 }) })
      return result({ id, title: item.Type === 'Season' ? `${item.SeriesName} ${item.Name}` : item.Name, myStars: value || undefined })
    },
  )

  register(
    'set_watched',
    {
      title: 'Als gesehen markieren',
      description: 'Marks a movie, episode, season or whole series as watched or unwatched.',
      inputSchema: { id: z.string(), watched: z.boolean() },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ id, watched }) => {
      await call(`/UserPlayedItems/${id}?${query({})}`, { method: watched ? 'POST' : 'DELETE' })
      return result({ id, watched })
    },
  )

  register(
    'list_folders',
    { title: 'Ordner', description: 'The user\'s Burrow Cinema folders (own collections like a watchlist, some shared with other users) with their titles.', inputSchema: {}, annotations: readOnly },
    async () => {
      const folders = await allFolders()
      return result(
        folders.map((f) => ({
          id: f.id,
          name: f.name,
          sharedWith: f.shared?.members.filter((m) => m.id !== user.id).map((m) => m.name),
          titles: f.items.map((i) => ({ id: i.id, title: i.title, year: i.year, inLibrary: i.source === 'jellyfin' })),
        })),
      )
    },
  )

  register(
    'add_to_folder',
    {
      title: 'Zu Ordner hinzufügen',
      description:
        'Adds a movie or series to a folder (created by name if missing). From the library with an id from search_library, or not downloaded yet with source radarr/sonarr and the id from search_requestable: that only notes the title like a wish list, it is not requested.',
      inputSchema: {
        folder: z.string().min(1).describe('Folder name'),
        id: z.string(),
        source: z.enum(['library', 'radarr', 'sonarr']).default('library'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ folder: name, id, source }) => {
      const folders = await readPref<Folder[]>('burrowcinema', 'folders', [])
      let entry: ItemInput
      if (source === 'library') {
        const [item] = (await call<Items>(`/Items?${query({ ids: id })}`)).Items
        if (!item || (item.Type !== 'Movie' && item.Type !== 'Series')) return fail('Nur Filme und Serien aus der Bibliothek können in Ordner.')
        entry = folderItem(item, posterBase(folders))
      } else {
        // Same shape as fromArr in shared/folders.ts, so the app shows it with its Radarr/Sonarr status.
        type Raw = { title: string; year?: number; images?: { coverType: string; remoteUrl?: string }[]; ratings?: { value?: number; tmdb?: { value?: number }; imdb?: { value?: number } } }
        const { fetchArr } = await arr(source)
        const raw =
          source === 'radarr'
            ? await fetchArr<Raw>(`/movie/lookup/tmdb?tmdbId=${encodeURIComponent(id)}`)
            : (await fetchArr<Raw[]>(`/series/lookup?term=tvdb:${encodeURIComponent(id)}`))[0]
        if (!raw?.title) return fail('Titel nicht gefunden')
        const poster = raw.images?.find((i) => i.coverType === 'poster')?.remoteUrl?.replace('/t/p/original/', '/t/p/w342/')
        entry = {
          key: `${source}:${id}`,
          source,
          id,
          type: source === 'radarr' ? 'movie' : 'series',
          title: raw.title,
          year: raw.year || undefined,
          rating: raw.ratings?.tmdb?.value ?? raw.ratings?.imdb?.value ?? raw.ratings?.value,
          poster,
        }
      }
      const shared = listFolders(me).find((f) => f.name.toLowerCase() === name.toLowerCase())
      if (shared) {
        const added = !shared.items.some((i) => i.key === entry.key)
        addItem(shared.id, me, entry)
        return result({ folder: shared.name, title: entry.title, added, inLibrary: source === 'library', titles: shared.items.length + (added ? 1 : 0) })
      }
      let folder = folders.find((f) => f.name.toLowerCase() === name.toLowerCase())
      if (!folder) {
        folder = { id: randomUUID(), name, items: [], createdAt: Date.now() }
        folders.push(folder)
      }
      const added = !folder.items.some((i) => i.key === entry.key)
      if (added) folder.items.push(entry)
      await writePref('burrowcinema', 'folders', folders)
      return result({ folder: folder.name, title: entry.title, added, inLibrary: source === 'library', titles: folder.items.length })
    },
  )

  register(
    'share_folder',
    {
      title: 'Ordner teilen',
      description:
        'Shares a folder with other users by name (list_users), so they see it and can add and remove titles too. Replaces who it is shared with; an empty list keeps it only for the user.',
      inputSchema: { folder: z.string().min(1).describe('Folder name'), with: z.array(z.string()).describe('User names') },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ folder: name, with: names }) => {
      const people = names.length ? await users() : []
      const members = names.map((n) => people.find((u) => u.Name.toLowerCase() === n.trim().toLowerCase()))
      const unknown = names.filter((_, i) => !members[i])
      if (unknown.length) return fail(`Unbekannte Benutzer: ${unknown.join(', ')}. Vorhanden: ${people.map((u) => u.Name).join(', ')}`)
      const chosen = members.map((u) => ({ id: u!.Id, name: u!.Name }))
      const matches = (f: { name: string }) => f.name.toLowerCase() === name.toLowerCase()

      const shared = listFolders(me).find(matches)
      if (shared) {
        if (shared.shared.owner.id !== user.id) return fail(`Nur ${shared.shared.owner.name} kann ändern, mit wem der Ordner geteilt ist.`)
        const folder = shareFolder(me, { ...shared, members: chosen })
        return result({ folder: folder.name, sharedWith: folder.shared.members.filter((m) => m.id !== user.id).map((m) => m.name) })
      }
      const personal = await readPref<Folder[]>('burrowcinema', 'folders', [])
      const folder = personal.find(matches)
      if (!folder) return fail(`Ordner nicht gefunden. Vorhanden: ${personal.map((f) => f.name).join(', ') || 'keine'}`)
      // Same move as in the app: the folder leaves the Jellyfin preferences and lives on this server from now on.
      const moved = shareFolder(me, { ...folder, members: chosen })
      await writePref('burrowcinema', 'folders', personal.filter((f) => f.id !== folder.id))
      return result({ folder: moved.name, sharedWith: chosen.map((m) => m.name) })
    },
  )

  register(
    'downloads',
    {
      title: 'Downloads',
      description: 'What Radarr and Sonarr are downloading right now: title, state, progress and time left.',
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () => {
      const out: unknown[] = []
      for (const kind of ['radarr', 'sonarr'] as const) {
        const client = await arr(kind).catch(() => undefined)
        if (!client) continue
        const path = kind === 'radarr' ? '/queue/details?includeMovie=true' : '/queue/details?includeSeries=true&includeEpisode=true'
        type Record = { title?: string; status?: string; trackedDownloadState?: string; size?: number; sizeleft?: number; timeleft?: string; movie?: { title?: string }; series?: { title?: string }; episode?: { seasonNumber?: number; episodeNumber?: number } }
        // One unreachable instance should not hide the other one's downloads.
        const records = await client.fetchArr<Record[]>(path).catch((error: Error) => {
          out.push({ source: kind, error: error.message })
          return []
        })
        for (const r of records) {
          out.push({
            source: kind,
            title: r.movie?.title ?? r.series?.title ?? r.title,
            episode: r.episode ? `S${r.episode.seasonNumber}E${r.episode.episodeNumber}` : undefined,
            state: r.trackedDownloadState === 'importPending' || r.trackedDownloadState === 'importing' ? r.trackedDownloadState : r.status,
            progressPercent: r.size ? Math.floor((1 - (r.sizeleft ?? 0) / r.size) * 100) : undefined,
            timeLeft: r.timeleft,
          })
        }
      }
      return result(out)
    },
  )

  register(
    'search_requestable',
    {
      title: 'Anfragbare Titel suchen',
      description: 'Searches Radarr (movies) or Sonarr (series) for titles that are not in the library yet. Returns ids for request_title.',
      inputSchema: { query: z.string().min(1), type: z.enum(['movie', 'series']) },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ query: term, type }) => {
      const kind: ArrKind = type === 'movie' ? 'radarr' : 'sonarr'
      const { fetchArr } = await arr(kind)
      type Raw = { id?: number; title: string; year?: number; tmdbId?: number; tvdbId?: number; overview?: string }
      const found = await fetchArr<Raw[]>(`${kind === 'radarr' ? '/movie/lookup' : '/series/lookup'}?term=${encodeURIComponent(term)}`)
      return result(
        found.slice(0, 15).map((r) => ({ id: String(kind === 'radarr' ? r.tmdbId : r.tvdbId), title: r.title, year: r.year, alreadyRequested: Boolean(r.id), overview: r.overview?.slice(0, 200) })),
      )
    },
  )

  register(
    'request_title',
    {
      title: 'Titel anfragen',
      description:
        'Adds a movie to Radarr or a series to Sonarr and starts the search, like the request button in Burrow Cinema. quality_profile is a profile name; without it the one chosen last in the app is used. A title that is already there (e.g. nothing found with its profile, or downloaded in the wrong quality) switches to the given quality_profile and is searched again. With season only that season of a series is monitored and searched (the series is added with just that season when needed). Titles are streamed on demand by default; download: true sets the "download" tag so they get downloaded instead.',
      inputSchema: {
        id: z.string().describe('TMDB id (movie) or TVDB id (series) from search_requestable'),
        type: z.enum(['movie', 'series']),
        quality_profile: z.string().optional().describe('Profile name, e.g. "HD-1080p"'),
        season: z.number().int().positive().optional().describe('Series only: request just this season'),
        download: z.boolean().optional().describe('Download the files instead of streaming on demand (sets the "download" tag)'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ id, type, quality_profile, season, download = false }) => {
      const kind: ArrKind = type === 'movie' ? 'radarr' : 'sonarr'
      const { fetchArr, settings } = await arr(kind)
      // Radarr's lookup by TMDB id never says whether the movie is already added, so the library is asked first.
      const [existing] = await fetchArr<Record<string, unknown>[]>(
        kind === 'radarr' ? `/movie?tmdbId=${encodeURIComponent(id)}` : `/series?tvdbId=${encodeURIComponent(id)}`,
      )
      const raw =
        existing ??
        (kind === 'radarr'
          ? await fetchArr<Record<string, unknown>>(`/movie/lookup/tmdb?tmdbId=${encodeURIComponent(id)}`)
          : (await fetchArr<Record<string, unknown>[]>(`/series/lookup?term=tvdb:${encodeURIComponent(id)}`))[0])
      if (!raw) return fail('Titel nicht gefunden')

      const profiles = await fetchArr<{ id: number; name: string }[]>('/qualityprofile')
      const named = quality_profile ? profiles.find((p) => p.name.toLowerCase() === quality_profile.trim().toLowerCase()) : undefined
      if (quality_profile && !named) return fail(`Profil nicht gefunden. Vorhanden: ${profiles.map((p) => p.name).join(', ')}`)
      // The "download" tag decides between download and on demand streaming; created on first use.
      const tagged = async (tags: unknown) => {
        const all = await fetchArr<{ id: number; label: string }[]>('/tag')
        let tag = all.find((t) => t.label.toLowerCase() === 'download')?.id
        const current = ((tags as number[] | undefined) ?? []).filter((t) => t !== tag)
        if (!download) return current
        tag ??= (await fetchArr<{ id: number }>('/tag', { method: 'POST', body: JSON.stringify({ label: 'download' }) })).id
        return [...current, tag]
      }
      const search = (entryId: number) =>
        fetchArr('/command', { method: 'POST', body: JSON.stringify(kind === 'radarr' ? { name: 'MoviesSearch', movieIds: [entryId] } : { name: 'SeriesSearch', seriesId: entryId }) })

      const last = settings.lastRequest?.[kind]
      const folders = await fetchArr<{ path: string }[]>('/rootfolder')
      const options = {
        qualityProfileId: named?.id ?? profiles.find((p) => p.id === last?.qualityProfileId)?.id ?? profiles[0]?.id,
        rootFolderPath: folders.find((f) => f.path === last?.rootFolderPath)?.path ?? folders[0]?.path,
      }

      if (season !== undefined) {
        if (kind !== 'sonarr') return fail('Staffeln gibt es nur bei Serien.')
        type Season = { seasonNumber: number; monitored: boolean }
        const all = (raw.seasons as Season[] | undefined) ?? []
        if (!all.some((s) => s.seasonNumber === season)) return fail(`Staffel ${season} kennt Sonarr nicht. Vorhanden: ${all.map((s) => s.seasonNumber).filter((n) => n > 0).join(', ')}`)
        const seasons = all.map((s) => ({ ...s, monitored: s.seasonNumber === season || (!!raw.id && s.monitored) }))
        let seriesId = raw.id as number | undefined
        if (seriesId) {
          const entry = await fetchArr<Record<string, unknown>>(`/series/${seriesId}`)
          const qualityProfileId = named?.id ?? entry.qualityProfileId
          const tags = await tagged(entry.tags)
          await fetchArr(`/series/${seriesId}`, { method: 'PUT', body: JSON.stringify({ ...entry, seasons, tags, qualityProfileId, monitored: true }) })
        } else {
          if (!options.qualityProfileId || !options.rootFolderPath) return fail('Sonarr hat kein Qualitätsprofil oder keinen Speicherort.')
          const body = { ...raw, ...options, tags: await tagged(raw.tags), seasons, languageProfileId: 1, monitored: true, seasonFolder: true, addOptions: { searchForMissingEpisodes: false } }
          seriesId = (await fetchArr<{ id: number }>('/series', { method: 'POST', body: JSON.stringify(body) })).id
        }
        await fetchArr('/command', { method: 'POST', body: JSON.stringify({ name: 'SeasonSearch', seriesId, seasonNumber: season }) })
        return result({ title: raw.title, season, download, searching: true })
      }

      if (raw.id) {
        const path = `${kind === 'radarr' ? '/movie' : '/series'}/${raw.id}`
        const entry = await fetchArr<Record<string, unknown>>(path)
        const current = profiles.find((p) => p.id === entry.qualityProfileId)?.name
        if (!named) return result({ title: raw.title, alreadyRequested: true, qualityProfile: current, hint: 'Mit quality_profile lässt sich das Profil wechseln und neu suchen.', profiles: profiles.map((p) => p.name) })
        const tags = await tagged(entry.tags)
        await fetchArr(path, { method: 'PUT', body: JSON.stringify({ ...entry, tags, qualityProfileId: named.id, monitored: true }) })
        await search(Number(raw.id))
        return result({ title: raw.title, qualityProfile: named.name, previousProfile: current, download, searching: true })
      }

      if (!options.qualityProfileId || !options.rootFolderPath) return fail(`${kind} hat kein Qualitätsprofil oder keinen Speicherort.`)
      const tags = await tagged(raw.tags)
      const body =
        kind === 'radarr'
          ? { ...raw, ...options, tags, monitored: true, minimumAvailability: 'released', addOptions: { searchForMovie: true } }
          : { ...raw, ...options, tags, languageProfileId: 1, monitored: true, seasonFolder: true, addOptions: { monitor: 'all', searchForMissingEpisodes: true } }
      await fetchArr(kind === 'radarr' ? '/movie' : '/series', { method: 'POST', body: JSON.stringify(body) })
      return result({ title: raw.title, requested: true, qualityProfile: profiles.find((p) => p.id === options.qualityProfileId)?.name, download, searching: true })
    },
  )

  // Auslosung: the same rules as in the app (draws.ts): only participants see a draw, only its creator changes it,
  // votes stay hidden until it ends.
  const me = { id: user.id, name: user.name }
  const iso = (ms: number) => new Date(ms).toISOString()
  const writes = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }

  const users = async () => {
    type JellyfinUser = { Id: string; Name: string }
    // Older servers only allow admins to list everyone; then the users shown on the login screen.
    const all = await call<JellyfinUser[]>('/Users').catch(() => call<JellyfinUser[]>('/Users/Public'))
    return all.filter((u) => u.Id !== user.id)
  }

  register(
    'list_users',
    { title: 'Jellyfin Benutzer', description: 'Other Jellyfin users that can be invited to a draw.', inputSchema: {}, annotations: readOnly },
    async () => result((await users()).map((u) => u.Name)),
  )

  register(
    'list_draws',
    {
      title: 'Auslosungen',
      description: 'The user\'s draws (Auslosungen: everyone swipes through titles, the matches win) with status, times and how far each participant got.',
      inputSchema: {},
      annotations: readOnly,
    },
    async () =>
      result(
        listDraws(me).map((d) => ({
          id: d.id,
          title: d.title,
          status: d.status,
          source: d.sourceLabel,
          type: d.itemType,
          titles: d.itemCount,
          startsAt: iso(d.startsAt),
          endsAt: iso(d.endsAt),
          owner: d.owner.name,
          isOwner: d.isOwner,
          participants: (d.participants as { name: string; swiped: number }[]).map((p) => `${p.name}: ${p.swiped}/${d.itemCount}`),
        })),
      ),
  )

  register(
    'create_draw',
    {
      title: 'Auslosung anlegen',
      description:
        'Creates a draw from the library (optionally one genre and only unwatched titles) or from a folder, invites users by name (list_users) and sets when it runs. Without starts_at it starts now; without ends_at it runs duration_hours (default 24).',
      inputSchema: {
        title: z.string().min(1),
        type: z.enum(['movie', 'series', 'both']).default('movie'),
        source: z.enum(['library', 'folder']).default('library'),
        folder: z.string().optional().describe('Folder name when source is folder'),
        genre: z.string().optional().describe('Library only; see list_genres'),
        unwatched_only: z.boolean().default(false).describe('Library only'),
        invite: z.array(z.string()).default([]).describe('Jellyfin user names'),
        starts_at: z.string().optional().describe('ISO date and time'),
        ends_at: z.string().optional().describe('ISO date and time'),
        duration_hours: z.number().min(0.25).max(24 * 30).optional(),
      },
      annotations: writes,
    },
    async (args) => {
      const itemType = { movie: 'Movie', series: 'Series', both: 'Movie,Series' }[args.type]
      const wanted = (type: string) => args.type === 'both' || type === args.type
      let items: ItemInput[]
      let sourceLabel: string
      if (args.source === 'folder') {
        const folders = await allFolders()
        const folder = folders.find((f) => f.name.toLowerCase() === (args.folder ?? '').toLowerCase())
        if (!folder) return fail(`Ordner nicht gefunden. Vorhanden: ${folders.map((f) => f.name).join(', ') || 'keine'}`)
        items = folder.items.filter((i) => wanted(i.type))
        sourceLabel = folder.name
      } else {
        const data = await call<Items>(
          `/Items?${query({ IncludeItemTypes: itemType, Recursive: true, Genres: args.genre, Filters: args.unwatched_only ? 'IsUnplayed' : undefined, Fields: 'ProductionYear', Limit: 2000 })}`,
        )
        const poster = posterBase(await readPref<Folder[]>('burrowcinema', 'folders', []).catch(() => []))
        items = data.Items.map((item) => folderItem(item, poster))
        sourceLabel = ['Bibliothek', args.genre, args.unwatched_only ? 'ungesehen' : undefined].filter(Boolean).join(', ')
      }
      if (!items.length) return fail('Für diese Auswahl gibt es keine Titel.')

      const people = args.invite.length ? await users() : []
      const invitees = args.invite.map((name) => people.find((u) => u.Name.toLowerCase() === name.trim().toLowerCase()))
      const unknown = args.invite.filter((_, i) => !invitees[i])
      if (unknown.length) return fail(`Unbekannte Benutzer: ${unknown.join(', ')}. Vorhanden: ${people.map((u) => u.Name).join(', ')}`)

      const startsAt = args.starts_at ? Date.parse(args.starts_at) : Date.now()
      const endsAt = args.ends_at ? Date.parse(args.ends_at) : startsAt + (args.duration_hours ?? 24) * 3_600_000
      if (Number.isNaN(startsAt) || Number.isNaN(endsAt)) return fail('Start oder Ende ist kein gültiges Datum (ISO, zum Beispiel 2026-12-01T20:00:00+01:00).')

      const draw = createDraw(me, {
        title: args.title,
        itemType,
        sourceLabel,
        startsAt,
        endsAt,
        invitees: invitees.map((u) => ({ id: u!.Id, name: u!.Name })),
        items,
      })
      return result({ id: draw.id, title: draw.title, status: draw.status, titles: draw.itemCount, source: sourceLabel, startsAt: iso(draw.startsAt), endsAt: iso(draw.endsAt), participants: (draw.participants as { name: string }[]).map((p) => p.name) })
    },
  )

  register(
    'start_draw',
    { title: 'Auslosung starten', description: 'Starts a scheduled draw now (creator only).', inputSchema: { id: z.string() }, annotations: { ...writes, idempotentHint: true } },
    async ({ id }) => {
      const draw = startDraw(id, me)
      return result({ id: draw.id, title: draw.title, status: draw.status, endsAt: iso(draw.endsAt) })
    },
  )

  register(
    'end_draw',
    { title: 'Auslosung beenden', description: 'Ends a draw early (creator only); afterwards draw_results shows the votes.', inputSchema: { id: z.string() }, annotations: { ...writes, idempotentHint: true } },
    async ({ id }) => {
      endDraw(id, me)
      return result({ id, status: 'ended' })
    },
  )

  register(
    'delete_draw',
    { title: 'Auslosung löschen', description: 'Deletes a draw with all votes (creator only). Cannot be undone.', inputSchema: { id: z.string() }, annotations: { ...writes, destructiveHint: true, idempotentHint: true } },
    async ({ id }) => {
      deleteDraw(id, me)
      return result({ id, deleted: true })
    },
  )

  register(
    'draw_results',
    {
      title: 'Auslosung auswerten',
      description:
        'Analysis of one draw. Ended: every title ranked by likes, matches (liked by everyone who voted on it) and the winner. Running: only progress, votes stay hidden like in the app.',
      inputSchema: { id: z.string() },
      annotations: readOnly,
    },
    async ({ id }) => {
      const draw = getDraw(id, me)
      const participants = draw.participants as { name: string; swiped: number }[]
      const base = { id: draw.id, title: draw.title, status: draw.status, source: draw.sourceLabel, titles: draw.itemCount, startsAt: iso(draw.startsAt), endsAt: iso(draw.endsAt) }
      const progress = participants.map((p) => ({ name: p.name, swiped: p.swiped, of: draw.itemCount }))
      if (!draw.results) return result({ ...base, progress, mySwipes: Object.keys(draw.mySwipes).length, note: 'Stimmen sind sichtbar, sobald die Auslosung vorbei ist.' })

      const byKey = new Map(draw.items.map((i) => [i.key, i]))
      const ranked = draw.results
        .map((r) => ({ title: byKey.get(r.key)?.title ?? r.key, id: byKey.get(r.key)?.id, year: byKey.get(r.key)?.year, likes: r.likes, votes: r.votes, match: r.votes > 1 && r.likes === r.votes }))
        .sort((a, b) => b.likes - a.likes || b.likes / b.votes - a.likes / a.votes)
      return result({ ...base, progress, winner: ranked[0]?.likes ? ranked[0] : undefined, matches: ranked.filter((r) => r.match), ranking: ranked.slice(0, 30), withoutVotes: draw.itemCount - ranked.length })
    },
  )

  register(
    'draw_stats',
    {
      title: 'Auslosung Statistik',
      description: 'Over all finished draws of the user: which titles were liked most, how often they came up and their like rate.',
      inputSchema: { limit: z.number().int().min(1).max(100).default(20) },
      annotations: readOnly,
    },
    async ({ limit }) => {
      const rows = drawStats(me)
        .map((r) => ({ title: r.title, id: r.id, year: r.year ?? undefined, inLibrary: r.source === 'jellyfin', likes: r.likes, votes: r.votes, likeRate: Math.round((r.likes / r.votes) * 100), draws: r.draws }))
        .sort((a, b) => b.likes - a.likes || b.likeRate - a.likeRate)
      return result({ finishedDrawTitles: rows.length, top: rows.slice(0, limit) })
    },
  )

  return server
}

export function mountMcp(app: Hono<any>, jellyfinUrl: string) {
  const publicJellyfin = process.env.JELLYFIN_PUBLIC_URL?.replace(/\/+$/, '')
  app.use('/mcp', cors({ origin: '*', allowHeaders: ['Authorization', 'Content-Type', 'Mcp-Session-Id', 'Mcp-Protocol-Version', 'Last-Event-ID'], exposeHeaders: ['Mcp-Session-Id', 'WWW-Authenticate'] }))

  app.all('/mcp', async (c) => {
    const user = verifyAccessToken(c.req.header('Authorization'))
    if (!user) {
      // The pointer to the metadata starts the OAuth flow in the client.
      return c.json({ error: 'invalid_token', error_description: 'Anmeldung nötig' }, 401, {
        'WWW-Authenticate': `Bearer resource_metadata="${resourceMetadataUrl(c)}"`,
      })
    }
    const server = buildServer(jellyfinUrl, publicJellyfin, user)
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
    await server.connect(transport)
    return transport.handleRequest(c.req.raw)
  })
}
