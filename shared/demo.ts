// Demo mode: the app without a Jellyfin server, for app reviewers and anyone curious. request() in jellyfin.ts hands
// every call of the demo session to demoRequest(), which answers like Jellyfin from the made-up library in
// demoCatalog.ts. Pictures, clips and subtitles are static files on GitHub Pages (public/demo/). Changes such as
// watched, favorites, ratings, folders and positions live in memory until the app is closed.
import type { BaseItem, MediaSourceInfo, Person, Session, UserData } from './jellyfin'
import { DEMO_CLIP_SECONDS, demoMovies, demoSeries, type DemoTitle } from './demoCatalog'
import { t } from './i18n'

export const DEMO_SERVER = 'https://maxgierlachowski.github.io/burrow-cinema/demo'
/** From before the repository was renamed; sessions saved back then still carry it. */
const OLD_DEMO_SERVER = 'https://maxgierlachowski.github.io/BurrowCinema/demo'
export const demoSession: Session = { server: DEMO_SERVER, token: 'demo', userId: 'demo', userName: 'Demo' }
export const isDemo = (s: Pick<Session, 'server'>) => [DEMO_SERVER, OLD_DEMO_SERVER].includes(s.server)

export function demoImageUrl(id: string, type: string) {
  if (type === 'Logo') return `${DEMO_SERVER}/img/${id}-Logo.png`
  return `${DEMO_SERVER}/img/${id}-${type === 'Thumb' ? 'Backdrop' : type}.jpg`
}

const TICKS = 10_000_000
const RUNTIME = DEMO_CLIP_SECONDS * TICKS
const day = (n: number) => new Date(Date.UTC(2026, 11, 20 - n, 12)).toISOString()
const personId = (name: string) => `p-${name.toLowerCase().replace(/\W+/g, '-')}`
const people = (item: DemoTitle): Person[] => item.cast.map((Name, i) => ({ Id: personId(Name), Name, Type: 'Actor', Role: i ? t('Nebenrolle') : t('Hauptrolle') }))

function title(t: DemoTitle, Type: string, added: number): BaseItem {
  return {
    Id: t.id, Name: t.name, Type, ProductionYear: t.year, Genres: t.genres, CommunityRating: t.rating, OfficialRating: 'FSK 12',
    Overview: t.overview, Taglines: [t.tagline], People: people(t), Studios: [{ Name: 'Burrow Cinema Demo' }],
    ImageTags: { Primary: 'p', Logo: 'l' }, BackdropImageTags: ['b'], DateCreated: day(added), PremiereDate: `${t.year}-05-01T00:00:00Z`,
  }
}

const video = (item: BaseItem): BaseItem => ({
  ...item, MediaType: 'Video', RunTimeTicks: RUNTIME,
  Trickplay: { [`ms-${item.Id}`]: { 320: { Width: 320, Height: 180, TileWidth: 10, TileHeight: 1, ThumbnailCount: DEMO_CLIP_SECONDS / 10, Interval: 10_000 } } },
  Chapters: [{ StartPositionTicks: 0, Name: t('Anfang') }, { StartPositionTicks: 30 * TICKS, Name: t('Mitte') }],
})

const movies = demoMovies.map((t, i) => video(title(t, 'Movie', i * 3)))
const series = demoSeries.map((t, i) => ({ ...title(t, 'Series', 1 + i * 4), Status: 'Continuing', ChildCount: t.seasons.length }))
const seasons: BaseItem[] = []
const episodes: BaseItem[] = []
for (const s of demoSeries) {
  const parent = { SeriesId: s.id, SeriesName: s.name, SeriesPrimaryImageTag: 'p', ParentBackdropItemId: s.id, ParentBackdropImageTags: ['b'], ParentLogoItemId: s.id, ParentLogoImageTag: 'l' }
  s.seasons.forEach((names, si) => {
    const season = { ...parent, Id: `${s.id}-s${si + 1}`, Name: t`Staffel ${si + 1}`, Type: 'Season', IndexNumber: si + 1, ChildCount: names.length, ImageTags: { Primary: 'p' } }
    seasons.push(season)
    names.forEach((Name, ei) =>
      episodes.push(video({
        ...parent, Id: `${season.Id}e${ei + 1}`, Name, Type: 'Episode', IndexNumber: ei + 1, ParentIndexNumber: si + 1, SeasonId: season.Id,
        SeasonName: season.Name, ImageTags: { Primary: 'p' }, Overview: t`Folge ${ei + 1} von ${s.name}. ${s.overview}`, ProductionYear: s.year + si,
      })),
    )
  })
}

const all: BaseItem[] = [...movies, ...series, ...seasons, ...episodes]
const byId = new Map(all.map((item) => [item.Id, item]))
const views = [
  { Id: 'demo-movies', Name: t('Filme'), Type: 'CollectionFolder', CollectionType: 'movies' },
  { Id: 'demo-shows', Name: t('Serien'), Type: 'CollectionFolder', CollectionType: 'tvshows' },
]
const segments: Record<string, [string, number, number][]> = Object.fromEntries(episodes.map((e) => [e.Id, [['Intro', 3, 15]]]))

// What a user has done so far: one film half seen, a series started, a favorite.
const positions: Record<string, number> = { dm2: 25 * TICKS, 'ds1-s1e2': 18 * TICKS }
const played = new Set(['ds1-s1e1', 'dm8'])
const favorites = new Set(['dm3'])
const ratings: Record<string, number> = { dm8: 9 }
const prefs: Record<string, Record<string, string | null>> = {}

function userData(item: BaseItem): UserData {
  const position = positions[item.Id] ?? 0
  const data: UserData = {
    PlaybackPositionTicks: position, PlayedPercentage: position ? (100 * position) / RUNTIME : undefined, Played: played.has(item.Id),
    PlayCount: played.has(item.Id) ? 1 : 0, IsFavorite: favorites.has(item.Id), Rating: ratings[item.Id],
  }
  if (item.Type === 'Series' || item.Type === 'Season') {
    const own = episodes.filter((e) => e.SeriesId === (item.SeriesId ?? item.Id) && (item.Type === 'Series' || e.SeasonId === item.Id))
    data.UnplayedItemCount = own.filter((e) => !played.has(e.Id)).length
    data.Played = data.UnplayedItemCount === 0
  }
  return data
}

const withData = (item: BaseItem): BaseItem => ({ ...item, UserData: userData(item), ...(item.MediaType ? { MediaSources: [mediaSource(item)] } : {}) })
const list = (items: BaseItem[]) => ({ Items: items.map(withData), TotalRecordCount: items.length })

/** A plain H.264 clip on GitHub Pages, which every player of the app plays directly, with German subtitles. */
function mediaSource(item: BaseItem): MediaSourceInfo {
  return {
    Id: `ms-${item.Id}`, Name: item.Name, Path: `${DEMO_SERVER}/video/${item.Id}.mp4`, Protocol: 'Http', IsRemote: true, Container: 'mp4',
    RunTimeTicks: RUNTIME, Size: 1_000_000, Bitrate: 150_000, SupportsDirectPlay: true, SupportsDirectStream: true, SupportsTranscoding: false,
    MediaStreams: [
      { Index: 0, Type: 'Video', Codec: 'h264', Width: 960, Height: 540, DisplayTitle: '540p H264', RealFrameRate: 25, Profile: 'Main' },
      { Index: 1, Type: 'Audio', Codec: 'aac', Language: 'ger', DisplayTitle: t('Deutsch AAC Stereo'), Channels: 2, IsDefault: true },
      {
        Index: 2, Type: 'Subtitle', Codec: 'vtt', Language: 'ger', DisplayTitle: t('Deutsch'), IsExternal: true, IsTextSubtitleStream: true,
        SupportsExternalStream: true, DeliveryMethod: 'External', DeliveryUrl: '/subs/de.vtt',
      },
    ],
    DefaultAudioStreamIndex: 1, DefaultSubtitleStreamIndex: -1, HasSegments: !!segments[item.Id],
  }
}

/** Query parameters with lower case names: Jellyfin treats them case insensitively. */
function params(path: string) {
  const out: Record<string, string> = {}
  for (const pair of (path.split('?')[1] ?? '').split('&').filter(Boolean)) {
    const [key, value = ''] = pair.split('=')
    out[key.toLowerCase()] = decodeURIComponent(value)
  }
  return out
}

function listItems(q: Record<string, string>) {
  let items: BaseItem[]
  if (q.ids) items = q.ids.split(',').map((id) => byId.get(id)).filter((item) => !!item)
  else if (q.parentid === 'demo-movies') items = movies
  else if (q.parentid === 'demo-shows') items = series
  else items = all.filter((item) => item.Type === 'Movie' || item.Type === 'Series')
  if (q.includeitemtypes) items = items.filter((item) => q.includeitemtypes.split(',').includes(item.Type))
  if (q.searchterm) items = items.filter((item) => item.Name.toLowerCase().includes(q.searchterm.toLowerCase()))
  if (q.personids) items = items.filter((item) => item.People?.some((p) => p.Id === q.personids))
  if (q.genres) items = items.filter((item) => q.genres.split('|').some((g) => item.Genres?.includes(g)))
  for (const filter of (q.filters ?? '').split(',')) {
    if (filter === 'IsPlayed') items = items.filter((item) => userData(item).Played)
    if (filter === 'IsUnplayed') items = items.filter((item) => !userData(item).Played)
    if (filter === 'IsFavorite') items = items.filter((item) => favorites.has(item.Id))
    if (filter === 'IsResumable') items = items.filter((item) => positions[item.Id] > 0)
  }
  const key = (q.sortby ?? 'SortName').split(',')[0]
  const value = (item: BaseItem) => (key === 'SortName' ? item.Name : (item as unknown as Record<string, unknown>)[key]) as string | number
  items = [...items].sort((a, b) => (value(a) > value(b) ? 1 : value(a) < value(b) ? -1 : 0))
  if (q.sortorder === 'Descending') items.reverse()
  const start = Number(q.startindex ?? 0)
  const page = items.slice(start, start + Number(q.limit ?? items.length))
  return { Items: page.map(withData), TotalRecordCount: items.length }
}

const newestFirst = (items: BaseItem[]) => [...items].sort((a, b) => (b.DateCreated ?? '').localeCompare(a.DateCreated ?? ''))

/** Answers a Jellyfin API call of the demo session: the status and the JSON body. */
export function demoRequest(fullPath: string, init: RequestInit = {}): { status: number; body?: unknown } {
  const path = fullPath.split('?')[0]
  const q = params(fullPath)
  const post = init.method === 'POST'
  const body = typeof init.body === 'string' ? JSON.parse(init.body) : {}
  const ok = (data: unknown) => ({ status: 200, body: data })
  const done = { status: 204 }
  let match: RegExpExecArray | null

  if (path === '/Users/Me') return ok({ Id: 'demo', Name: 'Demo', Configuration: { EnableNextEpisodeAutoPlay: true, SubtitleMode: 'Default', AudioLanguagePreference: 'ger' } })
  if (path === '/Users' || path === '/Users/Public') return ok([{ Id: 'demo-2', Name: 'Alex' }, { Id: 'demo-3', Name: 'Sam' }])
  if (path === '/Sessions/Logout' || path.endsWith('/Password') || path.startsWith('/Sessions/Playing') && !path.endsWith('Stopped')) return done
  if (path === '/Sessions/Playing/Stopped') {
    if (body.ItemId && !played.has(body.ItemId)) positions[body.ItemId] = body.PositionTicks ?? 0
    return done
  }
  if (path === '/Videos/ActiveEncodings') return done
  if (path.startsWith('/DisplayPreferences/')) {
    if (post) prefs[path] = body.CustomPrefs ?? {}
    return post ? done : ok({ CustomPrefs: prefs[path] ?? {} })
  }
  if (path === '/Genres') {
    const types = (q.includeitemtypes ?? '').split(',')
    const names = [...new Set(all.filter((item) => types.includes(item.Type)).flatMap((item) => item.Genres ?? []))].sort()
    return ok({ Items: names.map((Name) => ({ Id: Name, Name })), TotalRecordCount: names.length })
  }
  if (path === '/UserViews') return ok({ Items: views, TotalRecordCount: views.length })
  if (path === '/UserItems/Resume') return ok(list(all.filter((item) => positions[item.Id] > 0 && !played.has(item.Id))))
  if (path === '/Shows/NextUp') {
    const next = series
      .filter((s) => !q.seriesid || s.Id === q.seriesid)
      .map((s) => episodes.find((e) => e.SeriesId === s.Id && !played.has(e.Id) && (q.enableresumable === 'true' || !positions[e.Id])))
      .filter((e) => !!e)
    return ok(list(next))
  }
  if (path === '/Items/Latest') return ok(newestFirst(q.parentid === 'demo-shows' ? series : movies).map(withData))
  if (path === '/Items') return ok(listItems(q))
  if (path === '/Persons') {
    const names = [...new Set([...demoMovies, ...demoSeries].flatMap((t) => t.cast))]
    const found = names.filter((name) => name.toLowerCase().includes((q.searchterm ?? '').toLowerCase()))
    return ok({ Items: found.map((Name) => ({ Id: personId(Name), Name, Type: t('Person') })), TotalRecordCount: found.length })
  }
  if ((match = /^\/Items\/([^/]+)\/Similar$/.exec(path))) {
    const item = byId.get(match[1])
    const pool = item?.Type === 'Series' ? series : movies
    const similar = pool.filter((other) => other.Id !== item?.Id && other.Genres?.some((g) => item?.Genres?.includes(g)))
    return ok(list(similar.slice(0, Number(q.limit ?? 12))))
  }
  if ((match = /^\/Shows\/([^/]+)\/Seasons$/.exec(path))) return ok(list(seasons.filter((s) => s.SeriesId === match![1])))
  if ((match = /^\/Shows\/([^/]+)\/Episodes$/.exec(path))) {
    const own = episodes.filter((e) => e.SeriesId === match![1])
    const index = own.findIndex((e) => e.Id === q.adjacentto)
    if (index >= 0) return ok(list(own.slice(Math.max(0, index - 1), index + 2)))
    return ok(list(q.seasonid ? own.filter((e) => e.SeasonId === q.seasonid) : own))
  }
  if ((match = /^\/UserItems\/([^/]+)\/UserData$/.exec(path)) && post) {
    if (body.Rating !== undefined) ratings[match[1]] = body.Rating
    return ok(userData(byId.get(match[1])!))
  }
  if ((match = /^\/User(Played|Favorite)Items\/([^/]+)$/.exec(path))) {
    const [, kind, id] = match
    const item = byId.get(id)
    // Marking a series or season marks its episodes, like Jellyfin.
    const ids = kind === 'Played' ? [id, ...episodes.filter((e) => e.SeriesId === id || e.SeasonId === id).map((e) => e.Id)] : [id]
    const set = kind === 'Played' ? played : favorites
    for (const each of ids) {
      if (post) set.add(each)
      else set.delete(each)
      if (kind === 'Played') delete positions[each]
    }
    return ok(item ? userData(item) : {})
  }
  if ((match = /^\/Items\/([^/]+)\/PlaybackInfo$/.exec(path))) {
    const item = byId.get(match[1])
    return item ? ok({ PlaySessionId: `demo-${Date.now()}`, MediaSources: [mediaSource(item)] }) : { status: 404 }
  }
  if ((match = /^\/MediaSegments\/([^/]+)$/.exec(path))) {
    const id = match[1]
    const items = (segments[id] ?? []).map(([Type, start, end], i) => ({ Id: `${id}-${i}`, ItemId: id, Type, StartTicks: start * TICKS, EndTicks: end * TICKS }))
    return ok({ Items: items, TotalRecordCount: items.length })
  }
  return { status: 404 }
}
