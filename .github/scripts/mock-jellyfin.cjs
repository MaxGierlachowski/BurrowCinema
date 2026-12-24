// Jellyfin stand in for the emulator smoke test. The emulator reaches it at http://10.0.2.2:8096.
// Serves the media from make-media.sh (MEDIA_DIR), records playback reports and prints them at GET /__report.
const crypto = require('crypto')
const fs = require('fs')
const http = require('http')
const path = require('path')

const MEDIA = process.env.MEDIA_DIR || '/tmp/bc-media'
const TICKS = 10_000_000
const RUNTIME = 60 * TICKS
const PERSON = { Id: 'p0', Name: 'Anna Beispiel', Role: 'Hauptrolle', Type: 'Actor' }

const movies = ['Dune', 'Arrival', 'Her', 'Drive', 'Sicario', 'Whiplash'].map((Name, i) => ({
  Id: `m${i}`, Name, Type: 'Movie', MediaType: 'Video', ProductionYear: 2010 + i, CommunityRating: 7 + i / 10,
  Overview: 'Testfilm', Genres: ['Drama'], RunTimeTicks: RUNTIME, People: [PERSON], DateCreated: `2026-11-0${i + 1}T12:00:00Z`,
}))
// Dune and Arrival are also science fiction, for the genre filter.
movies[0].Genres = movies[1].Genres = ['Drama', 'Science Fiction']
// Dune is also in Radarr (downloaded), so its detail offers a profile switch.
movies[0].ProviderIds = { Tmdb: '438631' }
movies[1].ProviderIds = { Tmdb: '1001' }
movies[0].Trickplay = { 'ms-m0': { 320: { Width: 320, Height: 180, TileWidth: 10, TileHeight: 10, ThumbnailCount: 6, Interval: 10000 } } }
movies[0].Chapters = [{ StartPositionTicks: 0, Name: 'Anfang' }, { StartPositionTicks: 30 * TICKS, Name: 'Mitte' }]
// Tenet: a Blu-ray remux (mediaSource below), the oldest film, so it is last in every row and moves no other card.
movies.push({ ...movies[5], Id: 'm6', Name: 'Tenet', ProductionYear: 2020, CommunityRating: 7.3, DateCreated: '2026-10-31T12:00:00Z' })

const series = { Id: 's0', Name: 'Severance', Type: 'Series', ImageTags: { Primary: 'p', Logo: 'l' }, ProductionYear: 2022, CriticRating: 96, Overview: 'Testserie', Genres: ['Drama'], ChildCount: 1, People: [PERSON], DateCreated: '2026-11-10T12:00:00Z', ProviderIds: { Tvdb: '371980' }, RemoteTrailers: [{ Url: 'https://www.youtube.com/watch?v=mockseries1' }] }
const season = { Id: 's0-1', Name: 'Staffel 1', Type: 'Season', IndexNumber: 1, SeriesId: 's0', SeriesName: 'Severance', ChildCount: 3 }
const episodes = ['Gute Nachrichten', 'Halbe Loop', 'Im Takt'].map((Name, i) => ({
  Id: `e${i + 1}`, Name, Type: 'Episode', MediaType: 'Video', IndexNumber: i + 1, ParentIndexNumber: 1, Overview: `Folge ${i + 1} der Testserie`,
  SeriesId: 's0', SeriesName: 'Severance', SeasonId: 's0-1', SeasonName: 'Staffel 1', RunTimeTicks: RUNTIME, DateCreated: '2026-11-10T12:00:00Z',
}))
const views = [
  { Id: 'v-movies', Name: 'Filme', Type: 'CollectionFolder', CollectionType: 'movies' },
  { Id: 'v-shows', Name: 'Serien', Type: 'CollectionFolder', CollectionType: 'tvshows' },
]
const all = [...movies, series, season, ...episodes]
const byId = Object.fromEntries(all.map((item) => [item.Id, item]))

const segments = { m0: [['Intro', 2, 20]], e1: [['Intro', 2, 20]], e2: [['Intro', 2, 20], ['Outro', 45, 60]], e3: [['Intro', 2, 20]] }

// Per user state, changed by the app.
const positions = { m1: 20 * TICKS }
// Stars on five films (not Dune, the phone test rates it), so Entdecken has enough to be personal.
const ratings = { m1: 10, m2: 8, m3: 8, m4: 6, m5: 2 }
const played = new Set(['e1'])
const favorites = new Set()
// Radarr and Sonarr are set up in the user's profile and point at the small ones below (same server, /radarr and /sonarr).
const RADARR_URL = process.env.MOCK_RADARR_URL ?? 'http://10.0.2.2:8096/radarr'
const MOCK_URL = RADARR_URL.replace('/radarr', '')
const prefs = {
  '/DisplayPreferences/burrowcinema-settings': {
    // 10.0.2.2 is the host as seen from the Android emulator; the server test runs on the host itself.
    settings: JSON.stringify({
      arr: { radarr: { url: RADARR_URL, apiKey: 'test' }, sonarr: { url: RADARR_URL.replace('/radarr', '/sonarr'), apiKey: 'test' } },
      // Entdecken asks the small TMDB and language model below.
      discover: { tmdb: { url: `${MOCK_URL}/tmdb/3`, apiKey: 'test' }, ai: { url: `${MOCK_URL}/llm/v1`, apiKey: 'test', model: process.env.MOCK_LLM_MODEL ?? 'mock-loop' } },
    }),
  },
}

/**
 * TMDB for Entdecken: made up titles with the posters of the library. Wüstenplanet has Dune's TMDB id and must never
 * show up (it is in the library); Fjordland has no TVDB id.
 */
const tmdbTitle = (id, kind, name, year, genre, rating, art, extra = {}) => ({
  id, media_type: kind, [kind === 'movie' ? 'title' : 'name']: name, [kind === 'movie' ? 'release_date' : 'first_air_date']: `${year}-03-01`,
  overview: `${name}: ein ausgedachter Titel für den Test.`, genre_ids: genre, vote_average: rating, vote_count: 900,
  poster_path: `${MOCK_URL}/Items/${art}/Images/Primary`, backdrop_path: `${MOCK_URL}/Items/${art}/Images/Backdrop`, ...extra,
})
const tmdbMovies = [
  tmdbTitle(9001, 'movie', 'Salzwiesen', 2025, [18], 7.9, 'm1'),
  tmdbTitle(9002, 'movie', 'Kaltfront', 2026, [53, 18], 7.4, 'm2'),
  tmdbTitle(438631, 'movie', 'Wüstenplanet', 2021, [878], 7.8, 'm0'),
  tmdbTitle(9003, 'movie', 'Die Fährfrau', 2024, [18], 8.0, 'm3'),
  tmdbTitle(9004, 'movie', 'Letzter Halt', 2023, [80, 53], 7.6, 'm4'),
  tmdbTitle(9005, 'movie', 'Signal 7', 2025, [878], 7.1, 'm5'),
  tmdbTitle(9006, 'movie', 'Hochwasser', 2026, [18, 53], 7.0, 'm6'),
]
const tmdbSeries = [
  tmdbTitle(7001, 'tv', 'Grenzgänger', 2026, [80, 18], 8.2, 's0', { tvdb: 9701 }),
  tmdbTitle(7002, 'tv', 'Fjordland', 2024, [18], 8.7, 'm1'),
  tmdbTitle(7003, 'tv', 'Die Chronik', 2021, [18, 10765], 8.6, 'm2', { tvdb: 9703 }),
  tmdbTitle(7004, 'tv', 'Kupfer', 2023, [80], 8.5, 'm3', { tvdb: 9704 }),
]
const tmdbGenres = {
  movie: [{ id: 18, name: 'Drama' }, { id: 53, name: 'Thriller' }, { id: 80, name: 'Krimi' }, { id: 878, name: 'Science Fiction' }],
  tv: [{ id: 18, name: 'Drama' }, { id: 80, name: 'Krimi' }, { id: 10765, name: 'Sci-Fi & Fantasy' }],
}

function tmdb(res, p, q) {
  report.tmdbRequests.push(p)
  if (q.api_key !== 'test') return json(res, { status_message: 'Invalid API key' }, 401)
  const api = p.replace(/^\/tmdb\/3/, '')
  const page = (results) => json(res, { page: 1, results, total_pages: 1 })
  let match
  if ((match = /^\/genre\/(movie|tv)\/list$/.exec(api))) return json(res, { genres: tmdbGenres[match[1]] })
  if (api.startsWith('/trending/')) return page([tmdbMovies[0], tmdbSeries[0], tmdbMovies[2], tmdbMovies[1], tmdbSeries[1], tmdbMovies[5]])
  if (/^\/movie\/(now_playing|upcoming|top_rated)$/.test(api)) return page(tmdbMovies.slice(2))
  if (/^\/tv\/(on_the_air|top_rated)$/.test(api)) return page(tmdbSeries)
  if ((match = /^\/discover\/(movie|tv)$/.exec(api))) {
    const genres = (q.with_genres ?? '').split('|').filter(Boolean).map(Number)
    const list = match[1] === 'movie' ? tmdbMovies : tmdbSeries
    return page(list.filter((t) => !genres.length || t.genre_ids.some((g) => genres.includes(g))))
  }
  if (/^\/(movie|tv)\/\d+\/recommendations$/.test(api)) return page([tmdbMovies[3], tmdbMovies[2], tmdbMovies[4], tmdbSeries[2], tmdbMovies[6]])
  if (api === '/search/multi') return page([...tmdbMovies, ...tmdbSeries].filter((t) => (t.title ?? t.name).toLowerCase().includes((q.query ?? '').toLowerCase())))
  if ((match = /^\/(movie|tv)\/(\d+)$/.exec(api))) {
    const found = [...tmdbMovies, ...tmdbSeries].find((t) => t.media_type === match[1] && t.id === Number(match[2]))
    if (!found) return notFound(res)
    const genres = found.genre_ids.map((id) => [...tmdbGenres.movie, ...tmdbGenres.tv].find((g) => g.id === id))
    return json(res, {
      ...found, genres, runtime: 110, number_of_seasons: 1, external_ids: { tvdb_id: found.tvdb ?? null, imdb_id: null },
      credits: { cast: [{ name: 'Mira Okafor' }, { name: 'Jonas Wirth' }], crew: [{ job: 'Director', name: 'Lea Brandt' }] },
      videos: { results: [{ key: 'mock-tmdb-1', site: 'YouTube', type: 'Trailer', iso_639_1: 'de' }] },
      release_dates: { results: [{ iso_3166_1: 'DE', release_dates: [{ certification: '12' }] }] },
      content_ratings: { results: [{ iso_3166_1: 'DE', rating: '12' }] },
    })
  }
  return notFound(res)
}

/**
 * OpenAI compatible model for the Entdecken picks, chosen by model name: mock-loop calls two tools, then picks two
 * real titles and one made up id (which the app must drop); mock-401 rejects the key. Swipen gets its own picks, and
 * the taste in words when it asks without tools.
 */
function llm(res, p, body) {
  if (p.endsWith('/models')) return json(res, { data: [{ id: 'mock-loop' }] })
  const request = JSON.parse(body || '{}')
  report.llmRequests.push({ model: request.model, messages: request.messages.length, tools: (request.tools ?? []).length })
  if (request.model === 'mock-401') return json(res, { error: { message: 'Incorrect API key' } }, 401)
  const call = (id, name, args) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } })
  const answered = request.messages.some((m) => m.role === 'tool')
  if (!request.tools) return json(res, { choices: [{ message: { role: 'assistant', content: 'Du magst ruhige Dramen aus dem Norden.' } }] })
  const swiping = request.messages[0].content.includes('swiping')
  const tool_calls = answered && swiping
    ? [call('c3', 'submit_picks', { picks: [
        { kind: 'movie', id: 9001, reason: 'Ruhig und karg, wie du es magst' },
        { kind: 'movie', id: 9005, reason: 'Mal etwas anderes' },
        { kind: 'tv', id: 7004, reason: 'Ein Krimi für den Winter' },
      ] })]
    : answered
    ? [call('c3', 'submit_picks', { picks: [
        { kind: 'movie', id: 9002, reason: 'Spannend wie Sicario, nur kälter' },
        { kind: 'tv', id: 7001, reason: 'Ein Krimi in acht Folgen' },
        { kind: 'movie', id: 424242, reason: 'Ausgedacht' },
      ] })]
    : [call('c1', 'trending', { kind: 'all' }), call('c2', 'discover', { kind: 'tv', genres: ['Krimi'] })]
  return json(res, { choices: [{ message: { role: 'assistant', content: null, tool_calls } }], usage: { total_tokens: 1200 } })
}

// Interstellar is in Radarr and downloading: 42 % of 4 GB, five minutes left.
const GB = 1024 ** 3
const interstellar = { id: 7, title: 'Interstellar', year: 2014, tmdbId: 157336, youTubeTrailerId: 'mock-radarr', qualityProfileId: 1, monitored: true, hasFile: false, isAvailable: true, genres: ['Science Fiction'], images: [] }
const dune = { id: 8, title: 'Dune', year: 2010, tmdbId: 438631, qualityProfileId: 1, monitored: true, hasFile: true, isAvailable: true, genres: ['Drama'], images: [] }
// Like Radarr's: each profile lists its qualities and which of them it allows.
const profile = (id, name, resolution) => ({ id, name, cutoff: id, items: [{ quality: { id, name: `Bluray-${resolution}p`, resolution }, items: [], allowed: true }] })
const qualityProfiles = [profile(1, 'Ultra-HD', 2160), profile(2, 'HD-1080p', 1080)]

/**
 * Oppenheimer is in neither Radarr nor Jellyfin. Abspielen adds it without the download tag, so it goes to the
 * on demand client: searching for 2 s, provided until 5 s, waiting for import until 7 s, then Radarr has the file
 * and Jellyfin the film 2 s later (m7, plays like Dune).
 * For screenshots of every state: MOCK_PLAY_PACE stretches that time line (factor), MOCK_PLAY_CASE makes it go wrong:
 * broken (the version fails, Radarr searches again), blocked (import blocked), unavailable (client does not answer),
 * notfound (no release), nojellyfin (Radarr has the file since 3 min, Jellyfin never gets it).
 */
const PACE = Number(process.env.MOCK_PLAY_PACE ?? 1)
const CASE = process.env.MOCK_PLAY_CASE ?? 'ok'
const OPPENHEIMER_TMDB = '872585'
const oppenheimerLookup = { title: 'Oppenheimer', year: 2023, tmdbId: Number(OPPENHEIMER_TMDB), runtime: 180, genres: ['Drama'], images: [], tags: [] }
const play = { addedAt: 0, entry: null }
const elapsed = () => (play.entry ? (Date.now() - play.addedAt) / 1000 / PACE : -1)
function oppenheimerQueue() {
  const t = elapsed()
  if (t < 2 || CASE === 'notfound') return []
  const stuck = CASE === 'blocked' || CASE === 'unavailable'
  if (!stuck && (t >= 7 || (CASE === 'broken' && t >= 5))) return []
  const providing = CASE === 'unavailable' || t < 5
  const record = {
    id: 9, movieId: 9, title: 'Oppenheimer.2023.2160p.UHD.BluRay', downloadClient: 'ondemand', added: new Date(play.addedAt + 2000 * PACE).toISOString(),
    size: 4 * GB, sizeleft: providing ? Math.floor(4 * GB * Math.max(0.1, 1 - (t - 2) / 3)) : 0, timeleft: '00:00:03', status: providing ? 'downloading' : 'completed',
    trackedDownloadStatus: 'ok', trackedDownloadState: providing ? 'downloading' : 'importPending',
  }
  if (CASE === 'unavailable') Object.assign(record, { status: 'downloadClientUnavailable', trackedDownloadStatus: 'warning' })
  if (CASE === 'blocked' && t >= 5) {
    Object.assign(record, { trackedDownloadStatus: 'warning', statusMessages: [{ title: record.title, messages: ['Not an upgrade for existing movie file'] }] })
  }
  return [record]
}
function oppenheimerEntry() {
  if (!play.entry) return null
  const t = elapsed()
  const filed = CASE === 'ok' || CASE === 'nojellyfin'
  if (filed && t >= 7) {
    const added = CASE === 'nojellyfin' ? Date.now() - 180_000 : play.addedAt + 7000 * PACE
    Object.assign(play.entry, { hasFile: true, movieFile: { dateAdded: new Date(added).toISOString() } })
  }
  if (CASE === 'ok' && t >= 9 && !byId.m7) {
    const film = { ...movies[0], Id: 'm7', Name: 'Oppenheimer', ProductionYear: 2023, ProviderIds: { Tmdb: OPPENHEIMER_TMDB }, Trickplay: undefined, Chapters: undefined, DateCreated: new Date().toISOString() }
    movies.push(film)
    all.push(film)
    byId.m7 = film
  }
  return play.entry
}
const search = { name: 'MoviesSearch', status: 'started', body: { movieIds: [9] } }
function oppenheimerSearch() {
  const t = elapsed()
  if (!play.entry) return []
  if (t < 2 || (CASE === 'broken' && t >= 5)) return [search]
  if (CASE === 'notfound') return [{ ...search, status: 'completed', ended: new Date().toISOString(), message: 'Movie search completed. 0 reports downloaded.' }]
  return []
}
const oppenheimerFailures = () =>
  CASE === 'broken' && elapsed() >= 5
    ? [{ movieId: 9, date: new Date(play.addedAt + 5000 * PACE).toISOString(), eventType: 'downloadFailed', data: { message: 'Not on your server(s)' } }]
    : []

/** Downloads go to SABnzbd (tag "download"), everything else to the on demand client. */
const downloadClients = [{ name: 'ondemand', enable: true, tags: [] }, { name: 'SABnzbd', enable: true, tags: [1] }]

/** POSTed searches come back from GET /command as just finished, with one release grabbed, like the real ones. */
function finished(command, what) {
  return { name: command.name, status: 'completed', ended: new Date().toISOString(), message: `${what} search completed. 1 reports downloaded.`, body: command }
}
const radarrDone = []
const sonarrDone = []

// Severance in Sonarr: season 1 downloaded, season 2 known but not requested.
const severance = {
  id: 1, title: 'Severance', year: 2022, tvdbId: 371980, qualityProfileId: 1, monitored: true, images: [],
  seasons: [
    { seasonNumber: 0, monitored: false, statistics: { episodeFileCount: 0, episodeCount: 0, totalEpisodeCount: 0 } },
    { seasonNumber: 1, monitored: true, statistics: { episodeFileCount: 3, episodeCount: 3, totalEpisodeCount: 3 } },
    { seasonNumber: 2, monitored: false, statistics: { episodeFileCount: 0, episodeCount: 0, totalEpisodeCount: 10 } },
  ],
  statistics: { episodeFileCount: 3, episodeCount: 3 },
}

const severanceEpisodes = [
  ...[1, 2, 3].map((n) => ({ id: 100 + n, seriesId: 1, seasonNumber: 1, episodeNumber: n, title: `Folge ${n}`, hasFile: true, monitored: true, episodeFileId: 1000 + n })),
  ...Array.from({ length: 10 }, (_, i) => ({ id: 201 + i, seriesId: 1, seasonNumber: 2, episodeNumber: i + 1, title: `Neue Folge ${i + 1}`, hasFile: false, monitored: false })),
]

/** Radarr and Sonarr tags, like the "download" tag that Burrow Cinema sets for downloads instead of streaming. */
const radarrTags = [{ id: 1, label: 'download' }]
const sonarrTags = [{ id: 1, label: 'download' }]
function tags(store, res, m, body) {
  if (m !== 'POST') return json(res, store)
  const tag = { id: store.length + 1, label: JSON.parse(body).label }
  store.push(tag)
  return json(res, tag)
}

/** Interactive search: a good German release and one the profile rejects, named after what was searched. */
function releases(name) {
  return [
    { guid: `${name}-de`, indexerId: 1, indexer: 'Tracker', title: `${name}.German.DL.1080p.BluRay.x264`, size: 12 * GB, ageHours: 30, quality: { quality: { name: 'Bluray-1080p' } }, qualityWeight: 10, languages: [{ name: 'German' }, { name: 'English' }], protocol: 'torrent', seeders: 42, releaseWeight: 1, rejected: false },
    { guid: `${name}-uhd`, indexerId: 2, indexer: 'Usenet', title: `${name}.2160p.WEB-DL.DDP5.1`, size: 20 * GB, ageHours: 5, quality: { quality: { name: 'WEBDL-2160p' } }, qualityWeight: 20, languages: [{ name: 'English' }], protocol: 'usenet', releaseWeight: 2, rejected: true, rejections: ['Not wanted in profile'] },
  ]
}

/** Files on disk: Dune's movie file and one file per episode of Severance season 1. */
const file = (id, relativePath, extra) => ({ id, relativePath, size: 8 * GB, quality: { quality: { name: 'Bluray-1080p' } }, languages: [{ name: 'German' }], ...extra })
const duneFile = file(80, 'Dune (2010) Bluray-1080p.mkv')
const severanceFiles = [1, 2, 3].map((n) => file(1000 + n, `Season 01/Severance S01E0${n} Bluray-1080p.mkv`, { seasonNumber: 1 }))

function files(res, api, q, m, list, deleted) {
  if (m !== 'DELETE') return json(res, list)
  deleted.push(Number(api.split('/').pop()))
  return json(res, {})
}

function release(res, q, m, body, grabs, name) {
  if (m !== 'POST') return json(res, releases(name))
  grabs.push(JSON.parse(body).guid)
  return json(res, {})
}

function sonarr(res, p, q, m, body) {
  const api = p.replace(/^\/sonarr\/api\/v3/, '')
  if (api === '/tag') return tags(sonarrTags, res, m, body)
  if (api.startsWith('/episodefile')) return files(res, api, q, m, q.seriesid === '1' ? severanceFiles : [], report.sonarrDeleted)
  if (api === '/release') return release(res, q, m, body, report.sonarrGrabs, q.episodeid ? `Severance.E${q.episodeid}` : `Severance.S0${q.seasonnumber}`)
  if (api === '/system/status') return json(res, { version: '4.0.0' })
  if (api === '/qualityprofile') return json(res, qualityProfiles)
  if (api === '/rootfolder') return json(res, [{ id: 1, path: '/tv' }])
  if (api === '/downloadclient') return json(res, downloadClients)
  if (api === '/series') return json(res, q.tvdbid === undefined || q.tvdbid === '371980' ? [severance] : [])
  if (api === '/series/lookup') return json(res, (q.term ?? '').includes('371980') ? [severance] : [])
  if (api === '/series/1' && m === 'PUT') {
    const update = JSON.parse(body)
    Object.assign(severance, { qualityProfileId: update.qualityProfileId, seasons: update.seasons })
    report.sonarrSeasons.push(update.seasons.filter((s) => s.monitored).map((s) => s.seasonNumber))
    return json(res, severance)
  }
  if (api === '/series/1') return json(res, severance)
  if (api === '/episode') return json(res, q.seriesid === '1' ? severanceEpisodes : [])
  if (api === '/episode/monitor' && m === 'PUT') {
    report.sonarrEpisodes.push(JSON.parse(body).episodeIds)
    res.writeHead(202)
    return res.end()
  }
  if (api === '/command' && m === 'POST') {
    const command = JSON.parse(body)
    report.sonarrCommands.push(command)
    sonarrDone.push(finished(command, 'Season'))
    return json(res, { id: 1, status: 'queued' })
  }
  if (api === '/command') return json(res, sonarrDone)
  if (api === '/queue/details' || api === '/calendar') return json(res, [])
  if (api === '/history' || api === '/wanted/missing') return json(res, { records: [] })
  return notFound(res)
}
const interstellarQueue = {
  movieId: 7,
  title: 'Interstellar.2014.1080p.BluRay',
  size: 4 * GB,
  sizeleft: Math.floor(4 * GB * 0.58),
  timeleft: '00:05:00',
  status: 'downloading',
  trackedDownloadStatus: 'ok',
  trackedDownloadState: 'downloading',
}

function radarr(res, p, q, m, body) {
  report.radarrRequests.push(p)
  const api = p.replace(/^\/radarr\/api\/v3/, '')
  if (api === '/tag') return tags(radarrTags, res, m, body)
  if (api.startsWith('/moviefile')) return files(res, api, q, m, q.movieid === '8' ? [duneFile] : [], report.radarrDeleted)
  if (api === '/release') return release(res, q, m, body, report.radarrGrabs, q.movieid === '8' ? 'Dune.2010' : 'Interstellar.2014')
  if (api === '/qualityprofile') return json(res, qualityProfiles)
  if (api === '/rootfolder') return json(res, [{ id: 1, path: '/movies' }])
  if (api === '/downloadclient') return json(res, downloadClients)
  if (api === '/movie' && m === 'POST') {
    const added = JSON.parse(body)
    report.radarrAdds.push({ tmdbId: added.tmdbId, qualityProfileId: added.qualityProfileId, tags: added.tags, search: added.addOptions?.searchForMovie })
    play.entry = { ...oppenheimerLookup, id: 9, qualityProfileId: added.qualityProfileId, tags: added.tags, monitored: true, hasFile: false, isAvailable: true }
    play.addedAt = Date.now()
    return json(res, play.entry)
  }
  if (api === '/movie/9' && m === 'DELETE') {
    report.radarrRemoved.push(9)
    play.entry = null
    return json(res, {})
  }
  if (api === '/movie/9') return json(res, oppenheimerEntry())
  if (api.startsWith('/history/movie')) return json(res, oppenheimerFailures())
  if (api.startsWith('/queue/') && m === 'DELETE') {
    report.radarrQueueRemoved.push(Number(api.split('/').pop()))
    return json(res, {})
  }
  if (api === '/movie/8' && m === 'PUT') {
    const update = JSON.parse(body)
    Object.assign(dune, { qualityProfileId: update.qualityProfileId, tags: update.tags })
    report.radarrTags.push(update.tags.map((id) => radarrTags.find((t) => t.id === id)?.label))
    report.radarrProfiles.push(dune.qualityProfileId)
    return json(res, dune)
  }
  if (api === '/movie/8') return json(res, dune)
  if (api === '/movie/7' && m === 'PUT') {
    const update = JSON.parse(body)
    Object.assign(interstellar, { qualityProfileId: update.qualityProfileId, tags: update.tags })
    report.radarrTags.push(update.tags.map((id) => radarrTags.find((t) => t.id === id)?.label))
    report.radarrProfiles.push(interstellar.qualityProfileId)
    return json(res, interstellar)
  }
  if (api === '/command' && m === 'POST') {
    const command = JSON.parse(body)
    report.radarrCommands.push(command)
    radarrDone.push(finished(command, 'Movie'))
    return json(res, { id: 1, status: 'queued' })
  }
  if (api === '/system/status') return json(res, { version: '5.0.0' })
  if (api === '/movie/lookup') {
    const term = (q.term ?? '').toLowerCase()
    return json(res, term.includes('inter') ? [interstellar] : term.includes('oppen') ? [oppenheimerEntry() ?? oppenheimerLookup] : [])
  }
  // Like the real Radarr: the lookup by TMDB id has no library id, even for movies that are added.
  if (api === '/movie/lookup/tmdb') return json(res, q.tmdbid === OPPENHEIMER_TMDB ? (oppenheimerEntry() ?? oppenheimerLookup) : { ...interstellar, id: 0, ratings: { imdb: { value: 7.9 }, rottenTomatoes: { value: 92 } } })
  if (api === '/movie') {
    const entry = q.tmdbid === OPPENHEIMER_TMDB ? oppenheimerEntry() : null
    return json(res, q.tmdbid === '157336' ? [interstellar] : q.tmdbid === '438631' ? [dune] : entry ? [entry] : [])
  }
  if (api === '/movie/7') return json(res, interstellar)
  if (api === '/queue/details') {
    const oppenheimer = oppenheimerQueue().map((r) => (q.includemovie === 'true' ? { ...r, movie: play.entry } : r))
    return json(res, [q.includemovie === 'true' ? { ...interstellarQueue, id: 1, movie: interstellar } : interstellarQueue, ...oppenheimer])
  }
  if (api === '/history') {
    const grabbed = { id: 1, date: new Date(Date.now() - 600_000).toISOString(), eventType: 'grabbed', sourceTitle: interstellarQueue.title, quality: { quality: { name: 'Bluray-1080p' } }, movie: interstellar }
    return json(res, { records: [grabbed] })
  }
  if (api === '/wanted/missing') return json(res, { records: [] })
  if (api === '/command') return json(res, [...radarrDone, ...oppenheimerSearch()])
  return notFound(res)
}
let sessionCounter = 0
let connectPolls = 0

const supportChat = []
const report = {
  supportMessages: [], tmdbRequests: [], llmRequests: [],
  playing: [], progress: [], stopped: [], streamRequests: [], playbackInfo: [], subtitleRequests: [], trickplayRequests: [], radarrRequests: [], radarrAdds: [], radarrRemoved: [], radarrQueueRemoved: [], radarrProfiles: [], radarrCommands: [], radarrTags: [], radarrGrabs: [], sonarrGrabs: [], radarrDeleted: [], sonarrDeleted: [], sonarrSeasons: [], sonarrEpisodes: [], sonarrCommands: [], ratings: {},
  activeEncodingsDeleted: 0, played: [], favorites: [], authorizedCodes: [], quickConnectLogins: 0,
  // Segments of the two variants of the Apple stream (appleStream below) that the player fetched, and the copy jobs started.
  hlsVariants: { copy: 0, fallback: 0 }, hlsCopyJobs: 0,
}

function userData(item) {
  const position = positions[item.Id] ?? 0
  const data = {
    PlaybackPositionTicks: position, PlayedPercentage: item.RunTimeTicks && position ? (100 * position) / item.RunTimeTicks : undefined,
    Played: played.has(item.Id), PlayCount: played.has(item.Id) ? 1 : 0, IsFavorite: favorites.has(item.Id), Key: item.Id,
    Rating: ratings[item.Id],
  }
  if (item.Type === 'Series' || item.Type === 'Season') data.UnplayedItemCount = episodes.filter((e) => !played.has(e.Id)).length
  return data
}

// Like Jellyfin for AVPlayer with an HDR film (DynamicHlsHelper): the master playlist lists the copied picture first
// and a re-encoded H.264 fallback after it, with the same bandwidth. The copy's first init segment takes 8 s, as when
// the server starts the stream cold from network storage; AVPlayer gives a variant about 6 s, then takes the next one.
// Jellyfin keys a job by file, User-Agent, device and play session (StreamingHelpers.GetOutputFilePath): a request
// with another User-Agent starts a new job, cold again, and stops the running one.
// (The VIDEO-RANGE labels are left out: the simulator shows no HDR.)
const APPLE_STREAM = '/Videos/m2/apple/master.m3u8'
const COLD_START_MS = 8000
let copyJob = null

function appleStream(req, res, p, q) {
  const file = p.split('/').pop()
  const variant = q.variant === 'fallback' ? 'fallback' : 'copy'
  trackStream(req, res, 'hls')
  if (file === 'master.m3u8') {
    const inf = '#EXT-X-STREAM-INF:BANDWIDTH=900000,AVERAGE-BANDWIDTH=900000,CODECS="avc1.42c01e,mp4a.40.2",RESOLUTION=640x360,FRAME-RATE=25'
    const body = ['#EXTM3U', inf, 'main.m3u8?variant=copy', inf, 'main.m3u8?variant=fallback&AllowVideoStreamCopy=false', ''].join('\n')
    res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' })
    return res.end(body)
  }
  if (file === 'main.m3u8') {
    const playlist = fs.readFileSync(path.join(MEDIA, 'hls-fmp4', 'index.m3u8'), 'utf8')
      .replace('URI="init.mp4"', `URI="init.mp4?variant=${variant}"`)
      .replace(/^(seg\d+\.m4s)$/gm, `$1?variant=${variant}`)
    res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' })
    return res.end(playlist)
  }
  if (file === 'init.mp4') {
    const send = () => sendFile(req, res, path.join(MEDIA, 'hls-fmp4', 'init.mp4'), 'video/mp4')
    const userAgent = req.headers['user-agent'] ?? ''
    if (variant === 'copy' && copyJob !== userAgent) {
      copyJob = userAgent
      report.hlsCopyJobs++
      return setTimeout(send, COLD_START_MS)
    }
    return send()
  }
  if (/^seg\d+\.m4s$/.test(file)) {
    report.hlsVariants[variant]++
    return sendFile(req, res, path.join(MEDIA, 'hls-fmp4', file), 'video/iso.segment')
  }
  return notFound(res)
}

// Tenet is a Blu-ray remux (make-media.sh test.mkv): DTS 5.1 and PGS, which Apple's player only gets converted by the
// server. The Apple TV app's second player (AetherEngine, profile "Burrow Cinema AetherEngine") plays the file directly.
const REMUX = 'm6'

function mediaSource(item, directPlay = true, profile = '') {
  const id = item.Id
  const noAudio = id === 'm3'
  // Whiplash: an old XviD AVI that ExoPlayer cannot read, so the app plays it with mpv.
  const avi = id === 'm5'
  const remux = id === REMUX
  const engine = /AetherEngine/.test(profile)
  const streams = [
    avi
      ? { Index: 0, Type: 'Video', Codec: 'mpeg4', Width: 640, Height: 360, DisplayTitle: '360p MPEG4', RealFrameRate: 25 }
      : { Index: 0, Type: 'Video', Codec: 'h264', Width: 640, Height: 360, DisplayTitle: '360p H264', RealFrameRate: 25, Profile: 'Constrained Baseline' },
  ]
  const audioCodec = avi ? 'mp3' : 'aac'
  if (remux) streams.push({ Index: 1, Type: 'Audio', Codec: 'dts', Profile: 'DTS', Language: 'ger', DisplayTitle: 'Deutsch DTS 5.1', Channels: 6, ChannelLayout: '5.1', IsDefault: true })
  else if (!noAudio) streams.push({ Index: 1, Type: 'Audio', Codec: audioCodec, Language: 'ger', DisplayTitle: `Deutsch ${audioCodec.toUpperCase()} Stereo`, Channels: 2, IsDefault: true })
  const canDirect = directPlay && id !== 'm2' && (!remux || engine)
  if (remux) {
    // Image subtitles stay in the file for direct play; for a server stream Jellyfin burns them in.
    streams.push({
      Index: 2, Type: 'Subtitle', Codec: 'PGSSUB', Language: 'ger', DisplayTitle: 'Deutsch (PGS)', IsExternal: false, IsTextSubtitleStream: false,
      SupportsExternalStream: false, IsDefault: true, DeliveryMethod: canDirect ? 'Embed' : 'Encode',
    })
  } else {
    streams.push({
      // Like an SRT track inside an MKV: Jellyfin calls it subrip and delivers it under that extension.
      Index: 2, Type: 'Subtitle', Codec: 'subrip', Language: 'ger', DisplayTitle: 'Deutsch', IsExternal: false, IsTextSubtitleStream: true,
      SupportsExternalStream: true, DeliveryMethod: 'External', DeliveryUrl: `/Videos/${id}/ms-${id}/Subtitles/2/0/Stream.subrip`,
    })
  }
  const apple = !canDirect && /AVPlayer/.test(profile) && !remux
  const reasons = remux ? 'ContainerNotSupported,AudioCodecNotSupported,SubtitleCodecNotSupported' : 'VideoCodecNotSupported'
  const container = avi ? 'avi' : remux ? 'mkv' : 'mp4'
  return {
    Id: `ms-${id}`, Name: item.Name, Path: `/media/${id}.${container}`, Protocol: 'File', IsRemote: false, Container: container, RunTimeTicks: RUNTIME,
    Size: 5_000_000, Bitrate: 700_000, ETag: `etag-${id}`, SupportsDirectPlay: canDirect, SupportsDirectStream: canDirect, SupportsTranscoding: true,
    TranscodingUrl: canDirect
      ? undefined
      : apple
        ? `${APPLE_STREAM}?MediaSourceId=ms-${id}&VideoCodec=hevc,h264&AudioCodec=aac&SegmentContainer=mp4&TranscodeReasons=ContainerNotSupported`
        : `/Videos/${id}/master.m3u8?MediaSourceId=ms-${id}&VideoCodec=h264&AudioCodec=aac&TranscodeReasons=${reasons}`,
    TranscodingSubProtocol: canDirect ? undefined : 'hls', TranscodingContainer: canDirect ? undefined : apple ? 'mp4' : 'ts',
    MediaStreams: streams, DefaultAudioStreamIndex: noAudio ? undefined : 1, DefaultSubtitleStreamIndex: remux ? 2 : -1, HasSegments: !!segments[id],
  }
}

// Generated artwork (make-media.sh) for every item; seasons and episodes also show the series backdrop.
const ART = { ImageTags: { Primary: 'p' }, BackdropImageTags: ['b'] }

function withData(item) {
  const full = { ...ART, ...item, UserData: userData(item) }
  if (item.MediaType === 'Video') full.MediaSources = [mediaSource(item)]
  if (item.Type === 'Episode' || item.Type === 'Season') full.ParentBackdropItemId = 's0'
  return full
}

// Jellyfin treats query names case insensitively.
function params(url) {
  const out = {}
  for (const [key, value] of url.searchParams) out[key.toLowerCase()] = value
  return out
}

function listItems(q) {
  let items
  if (q.ids) items = q.ids.split(',').map((id) => byId[id]).filter(Boolean)
  else if (q.parentid === 'v-movies') items = movies
  else if (q.parentid === 'v-shows') items = [series]
  else if (q.parentid === 's0') items = [season]
  else if (q.parentid === 's0-1') items = episodes
  else items = all
  if (q.includeitemtypes) {
    const types = q.includeitemtypes.split(',')
    items = items.filter((item) => types.includes(item.Type))
  } else if (!q.ids) items = items.filter((item) => item.Type !== 'Season' && item.Type !== 'Episode')
  if (q.searchterm) items = items.filter((item) => item.Name.toLowerCase().includes(q.searchterm.toLowerCase()))
  if (q.personids) items = items.filter((item) => item.People?.some((p) => p.Id === q.personids))
  if (q.genres) items = items.filter((item) => q.genres.split('|').some((g) => item.Genres?.includes(g)))
  for (const filter of (q.filters ?? '').split(',').filter(Boolean)) {
    if (filter === 'IsPlayed') items = items.filter((item) => played.has(item.Id))
    if (filter === 'IsUnplayed') items = items.filter((item) => !played.has(item.Id))
    if (filter === 'IsFavorite') items = items.filter((item) => favorites.has(item.Id))
    if (filter === 'IsResumable') items = items.filter((item) => positions[item.Id] > 0)
  }
  const sortBy = (q.sortby ?? 'SortName').split(',')[0]
  const key = { SortName: 'Name', DateCreated: 'DateCreated', ProductionYear: 'ProductionYear', CommunityRating: 'CommunityRating' }[sortBy] ?? 'Name'
  items = [...items].sort((a, b) => (a[key] > b[key] ? 1 : a[key] < b[key] ? -1 : 0))
  if (q.sortorder === 'Descending') items.reverse()
  const start = Number(q.startindex ?? 0)
  const limit = Number(q.limit ?? items.length)
  return { Items: items.slice(start, start + limit).map(withData), TotalRecordCount: items.length }
}

const json = (res, body, status = 200) => {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(body))
}
const noContent = (res) => {
  res.writeHead(204)
  res.end()
}
const notFound = (res) => {
  res.writeHead(404)
  res.end()
}

function sendFile(req, res, file, type) {
  if (!fs.existsSync(file)) return notFound(res)
  const size = fs.statSync(file).size
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range ?? '')
  if (!range) {
    res.writeHead(200, { 'content-type': type, 'content-length': size, 'accept-ranges': 'bytes' })
    return req.method === 'HEAD' ? res.end() : fs.createReadStream(file).pipe(res)
  }
  const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]))
  const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1
  if (start >= size) {
    res.writeHead(416, { 'content-range': `bytes */${size}` })
    return res.end()
  }
  res.writeHead(206, { 'content-type': type, 'content-length': end - start + 1, 'content-range': `bytes ${start}-${end}/${size}`, 'accept-ranges': 'bytes' })
  return req.method === 'HEAD' ? res.end() : fs.createReadStream(file, { start, end }).pipe(res)
}

function trackStream(req, res, kind) {
  // How the request was signed in: the Authorization header, or the token in the URL (ApiKey).
  const signedIn = { header: !!req.headers.authorization, urlToken: /[?&](api_?key)=/i.test(req.url) }
  const entry = { path: req.url.split('?')[0], kind, range: req.headers.range ?? null, status: 0, ...signedIn }
  report.streamRequests.push(entry)
  res.on('finish', () => (entry.status = res.statusCode))
}

const auth = () => ({ AccessToken: 'tok', User: { Id: 'u1', Name: 'Max' }, ServerId: 'mock' })

function handle(req, res, body) {
  const url = new URL(req.url, 'http://x')
  const p = url.pathname
  const q = params(url)
  const m = req.method
  let match

  if (p === '/__report') return json(res, report)
  if (p.startsWith('/radarr/')) return radarr(res, p, q, m, body)
  if (p.startsWith('/sonarr/')) return sonarr(res, p, q, m, body)
  if (p.startsWith('/tmdb/3/')) return tmdb(res, p, q)
  if (p.startsWith('/llm/v1/')) return llm(res, p, body)
  // Support chat of the Burrow Cinema server: every message gets an answer.
  if (p === '/api/support/messages') {
    if (m === 'POST') {
      const { text, app } = JSON.parse(body)
      report.supportMessages.push({ text, app, device: req.headers['x-support-device'] })
      const add = (message) => supportChat.push({ id: supportChat.length + 1, at: Date.now(), ...message })
      add({ text, fromTeam: false, author: null })
      add({ text: 'Danke, wir schauen nach', fromTeam: true, author: 'Support' })
    }
    return json(res, supportChat)
  }
  if (p === '/System/Info/Public') return json(res, { ServerName: 'Mock', Version: '10.11.5', Id: 'mock', StartupWizardCompleted: true })
  if (p === '/Users/AuthenticateByName') {
    const { Username, Pw } = JSON.parse(body || '{}')
    return Username === 'max' && Pw === 'secret' ? json(res, auth()) : json(res, { error: 'bad login' }, 401)
  }
  if (p === '/Users/Me') return json(res, { Id: 'u1', Name: 'Max', Configuration: { EnableNextEpisodeAutoPlay: true, SubtitleMode: 'Default', AudioLanguagePreference: 'ger' } })
  if (p === '/Users') return json(res, [{ Id: 'u2', Name: 'Diana' }])
  if (p === '/Sessions/Logout') return noContent(res)

  // Quick Connect: the first two polls are not yet authorized.
  if (p === '/QuickConnect/Enabled') return json(res, true)
  if (p === '/QuickConnect/Initiate') {
    connectPolls = 0
    return json(res, { Code: '482913', Secret: 'sec', Authenticated: false })
  }
  if (p === '/QuickConnect/Connect') return json(res, { Code: '482913', Secret: q.secret, Authenticated: ++connectPolls > 2 })
  if (p === '/QuickConnect/Authorize') {
    report.authorizedCodes.push(q.code)
    return json(res, true)
  }
  if (p === '/Users/AuthenticateWithQuickConnect') {
    report.quickConnectLogins++
    return JSON.parse(body || '{}').Secret === 'sec' ? json(res, auth()) : json(res, { error: 'bad secret' }, 401)
  }

  if (p.startsWith('/DisplayPreferences/')) {
    if (m === 'POST') {
      prefs[p] = JSON.parse(body || '{}').CustomPrefs
      return noContent(res)
    }
    return json(res, { CustomPrefs: prefs[p] ?? {} })
  }

  if (p === '/Genres') {
    const types = (q.includeitemtypes ?? '').split(',')
    const names = [...new Set(all.filter((item) => types.includes(item.Type)).flatMap((item) => item.Genres ?? []))].sort()
    return json(res, { Items: names.map((Name) => ({ Name, Id: Name })), TotalRecordCount: names.length })
  }
  if (p === '/UserViews') return json(res, { Items: views, TotalRecordCount: views.length })
  if (p === '/UserItems/Resume') {
    const items = all.filter((item) => positions[item.Id] > 0 && !played.has(item.Id)).map(withData)
    return json(res, { Items: items, TotalRecordCount: items.length })
  }
  if (p === '/Shows/NextUp') {
    const next = episodes.find((e) => !played.has(e.Id))
    return json(res, { Items: next ? [withData(next)] : [], TotalRecordCount: next ? 1 : 0 })
  }
  if (p === '/Items/Latest') {
    // Newest first, like Jellyfin.
    const latest = q.parentid === 'v-shows' ? [series] : [...movies].sort((a, b) => b.DateCreated.localeCompare(a.DateCreated))
    return json(res, latest.map(withData))
  }
  if (p === '/Items') return json(res, listItems(q))
  if (p === '/Persons') {
    const people = [{ ...PERSON, Type: 'Person' }].filter((person) => !q.searchterm || person.Name.toLowerCase().includes(q.searchterm.toLowerCase()))
    return json(res, { Items: people, TotalRecordCount: people.length })
  }
  if ((match = /^\/Items\/([^/]+)\/Similar$/.exec(p))) {
    const items = movies.filter((item) => item.Id !== match[1]).slice(0, 4).map(withData)
    return json(res, { Items: items, TotalRecordCount: items.length })
  }
  if (/^\/Shows\/s0\/Seasons$/.test(p)) return json(res, { Items: [withData(season)], TotalRecordCount: 1 })
  if (p.includes('/Seasons')) return json(res, { Items: [], TotalRecordCount: 0 })
  if (/^\/Shows\/s0\/Episodes$/.test(p)) {
    let items = episodes
    const index = episodes.findIndex((e) => e.Id === q.adjacentto)
    if (index >= 0) items = episodes.slice(Math.max(0, index - 1), index + 2)
    return json(res, { Items: items.map(withData), TotalRecordCount: items.length })
  }

  if ((match = /^\/UserItems\/([^/]+)\/UserData$/.exec(p)) && m === 'POST') {
    const { Rating } = JSON.parse(body || '{}')
    if (Rating !== undefined) ratings[match[1]] = report.ratings[match[1]] = Rating
    return json(res, userData(byId[match[1]]))
  }
  if ((match = /^\/User(Played|Favorite)Items\/([^/]+)$/.exec(p))) {
    const [, kind, id] = match
    const set = kind === 'Played' ? played : favorites
    if (m === 'POST') set.add(id)
    else set.delete(id)
    if (kind === 'Played' && m === 'POST') delete positions[id]
    report[kind === 'Played' ? 'played' : 'favorites'] = [...set]
    return json(res, byId[id] ? userData(byId[id]) : {})
  }

  if ((match = /^\/Items\/([^/]+)\/PlaybackInfo$/.exec(p))) {
    const item = byId[match[1]]
    if (!item) return notFound(res)
    const info = JSON.parse(body || '{}')
    report.playbackInfo.push({
      ItemId: item.Id, EnableDirectPlay: info.EnableDirectPlay, StartTimeTicks: info.StartTimeTicks, MediaSourceId: info.MediaSourceId,
      AudioStreamIndex: info.AudioStreamIndex, SubtitleStreamIndex: info.SubtitleStreamIndex, MaxStreamingBitrate: info.MaxStreamingBitrate,
      HasDeviceProfile: !!info.DeviceProfile, Profile: info.DeviceProfile?.Name,
    })
    const profile = info.DeviceProfile?.Name ?? ''
    return json(res, { PlaySessionId: `ps-${++sessionCounter}`, MediaSources: [mediaSource(item, info.EnableDirectPlay !== false, profile)] })
  }
  if ((match = /^\/MediaSegments\/([^/]+)$/.exec(p))) {
    const items = (segments[match[1]] ?? []).map(([Type, start, end], i) => ({ Id: `${match[1]}-seg${i}`, ItemId: match[1], Type, StartTicks: start * TICKS, EndTicks: end * TICKS }))
    return json(res, { Items: items, TotalRecordCount: items.length })
  }

  if (p === '/Sessions/Playing' || p === '/Sessions/Playing/Progress' || p === '/Sessions/Playing/Stopped') {
    const r = JSON.parse(body || '{}')
    const entry = { ItemId: r.ItemId, PositionTicks: r.PositionTicks, IsPaused: r.IsPaused, PlayMethod: r.PlayMethod, PlaySessionId: r.PlaySessionId, Failed: r.Failed, at: Date.now() }
    const list = p.endsWith('Stopped') ? 'stopped' : p.endsWith('Progress') ? 'progress' : 'playing'
    report[list].push(entry)
    if (list === 'stopped' && r.ItemId && !played.has(r.ItemId)) positions[r.ItemId] = r.PositionTicks
    return noContent(res)
  }
  if (p === '/Videos/ActiveEncodings' && m === 'DELETE') {
    report.activeEncodingsDeleted++
    return noContent(res)
  }

  if ((match = /^\/Videos\/([^/]+)\/stream(\.\w+)?$/.exec(p))) {
    trackStream(req, res, 'direct')
    if (match[1] === 'm4') {
      // Sicario: the direct stream is broken, so the player has to fall back to the transcode.
      res.writeHead(200, { 'content-type': 'video/mp4', 'content-length': 1024 })
      return res.end(crypto.randomBytes(1024))
    }
    if (match[1] === REMUX) return sendFile(req, res, path.join(MEDIA, 'test.mkv'), 'video/x-matroska')
    if (match[1] === 'm5') return sendFile(req, res, path.join(MEDIA, 'test.avi'), 'video/x-msvideo')
    return sendFile(req, res, path.join(MEDIA, match[1] === 'm3' ? 'test-noaudio.mp4' : 'test.mp4'), 'video/mp4')
  }
  if (p.startsWith(path.dirname(APPLE_STREAM) + '/')) return appleStream(req, res, p, q)
  if ((match = /^\/Videos\/[^/]+\/(?:master|main|index)\.m3u8$/.exec(p))) {
    trackStream(req, res, 'hls')
    return sendFile(req, res, path.join(MEDIA, 'hls', 'index.m3u8'), 'application/vnd.apple.mpegurl')
  }
  if ((match = /^\/Videos\/[^/]+\/(?:.*\/)?(seg\d+\.ts)$/.exec(p))) {
    trackStream(req, res, 'hls')
    return sendFile(req, res, path.join(MEDIA, 'hls', match[1]), 'video/mp2t')
  }
  if (/^\/Videos\/[^/]+\/[^/]+\/Subtitles\/\d+\/\d+\/Stream\.\w+$/.test(p)) {
    report.subtitleRequests.push(p)
    return sendFile(req, res, path.join(MEDIA, 'test.srt'), 'application/x-subrip')
  }
  if ((match = /^\/Items\/([^/]+)\/Images\/Logo(?:\/\d+)?$/.exec(p))) {
    return sendFile(req, res, path.join(MEDIA, 'img', `${match[1]}-Logo.png`), 'image/png')
  }
  if ((match = /^\/Items\/([^/]+)\/Images\/(Primary|Backdrop|Thumb)(?:\/\d+)?$/.exec(p))) {
    return sendFile(req, res, path.join(MEDIA, 'img', `${match[1]}-${match[2] === 'Thumb' ? 'Backdrop' : match[2]}.jpg`), 'image/jpeg')
  }
  if (/^\/Videos\/[^/]+\/Trickplay\/\d+\/\d+\.jpg$/.test(p)) {
    report.trickplayRequests.push(p)
    return sendFile(req, res, path.join(MEDIA, 'trickplay-0.jpg'), 'image/jpeg')
  }
  return notFound(res)
}

http
  .createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      if (!req.url.startsWith('/__report')) console.log(req.method, req.url, req.headers.range ?? '')
      try {
        handle(req, res, body)
      } catch (error) {
        console.error(error)
        json(res, { error: String(error) }, 500)
      }
    })
  })
  .listen(8096, '0.0.0.0', () => console.log(`mock jellyfin on 8096, media from ${MEDIA}`))
