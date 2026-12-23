/**
 * Stage 3 of Entdecken: a language model behind an OpenAI compatible address (/chat/completions with tools) searches
 * the discover source itself and returns picks with a reason. Only titles that came back from a tool are accepted.
 */
import { t } from '../i18n.ts'
import { freshTitles } from './feed.ts'
import type { LibraryEntry } from './taste.ts'
import { titleKey, type DiscoverSource, type Genre, type Kind, type Pick, type Title } from './types.ts'

export type AiConfig = { url: string; apiKey: string; model: string }

type ToolCall = { id: string; type: 'function'; function: { name: string; arguments: string } }
type Message = { role: 'system' | 'user' | 'assistant' | 'tool'; content?: string | null; tool_calls?: ToolCall[]; tool_call_id?: string }
type Reply = { choices?: { message: Message }[]; usage?: { total_tokens?: number } }
type RawPick = { kind?: string; id?: number | string; reason?: string }

export type AgentInput = {
  config: AiConfig
  source: DiscoverSource
  /** In the library or dismissed: never offered to the model, never accepted from it. */
  hidden: (title: Title) => boolean
  genres: Genre[]
  profile: string
  wish?: string
  /** More about the task, for the system message. */
  note?: string
  /** How many titles to pick at most. */
  picks?: number
  timeoutMs?: number
  language: 'de' | 'en'
  onStep?: (text: string) => void
  signal?: AbortSignal
  fetch?: typeof fetch
}

export const MAX_ROUNDS = 8
const TIMEOUT_MS = 60_000
const TOKEN_BUDGET = 30_000
const MAX_PICKS = 12

const kindParam = { type: 'string', enum: ['movie', 'tv'] }
const fn = (name: string, description: string, properties: object, required: string[] = []) => ({
  type: 'function',
  function: { name, description, parameters: { type: 'object', properties, required } },
})

export const TOOLS = [
  fn('trending', 'Titles trending this week.', { kind: { type: 'string', enum: ['movie', 'tv', 'all'] } }),
  fn(
    'discover',
    'Find titles by genre, rating and release date.',
    {
      kind: kindParam,
      genres: { type: 'array', items: { type: 'string' }, description: 'Genre names from the list in the system message' },
      min_rating: { type: 'number', description: '0 to 10' },
      since_year: { type: 'number' },
      sort: { type: 'string', enum: ['popular', 'rating', 'newest'] },
      page: { type: 'number', description: 'From 1, for more results of the same search' },
    },
    ['kind'],
  ),
  fn('search_titles', 'Search titles by name.', { query: { type: 'string' } }, ['query']),
  fn('get_recommendations', 'Titles similar to one title.', { kind: kindParam, id: { type: 'number' } }, ['kind', 'id']),
  fn('get_details', 'Details of one title.', { kind: kindParam, id: { type: 'number' } }, ['kind', 'id']),
  fn(
    'submit_picks',
    'Finish with your picks. Only ids returned by the other tools.',
    {
      picks: {
        type: 'array',
        items: {
          type: 'object',
          properties: { kind: kindParam, id: { type: 'number' }, reason: { type: 'string', description: 'One short sentence' } },
          required: ['kind', 'id', 'reason'],
        },
      },
    },
    ['picks'],
  ),
]

/** The taste in a few lines for the model: loved, disliked and recently watched titles. */
export function describeTaste(entries: LibraryEntry[], topGenres: string[]) {
  const names = (list: LibraryEntry[], n: number) => list.slice(0, n).map((e) => e.title).join(', ') || '-'
  const loved = entries.filter((e) => (e.stars ?? 0) >= 4).sort((a, b) => (b.stars ?? 0) - (a.stars ?? 0))
  const disliked = entries.filter((e) => e.stars && e.stars <= 2)
  const recent = entries.filter((e) => e.lastPlayed).sort((a, b) => b.lastPlayed!.localeCompare(a.lastPlayed!))
  return [
    `Favourite genres: ${topGenres.join(', ') || '-'}`,
    `Loved: ${names(loved, 15)}`,
    `Disliked: ${names(disliked, 10)}`,
    `Recently watched: ${names(recent, 10)}`,
  ].join('\n')
}

function systemPrompt(input: AgentInput) {
  const language = input.language === 'de' ? 'German' : 'English'
  const picks = input.picks ?? MAX_PICKS
  return [
    'You recommend films and series that are NOT in the user\'s library yet. Use the tools to look titles up,',
    'never invent titles or ids. Titles already in the library are left out of every tool result.',
    `Prefer a mix of films and series unless the wish says otherwise. Write every reason in ${language}, one short sentence`,
    `that refers to the taste or the wish. Finish by calling submit_picks with ${picks / 2} to ${picks} picks.`,
    ...(input.note ? [input.note] : []),
    `Genres: ${[...new Set(input.genres.map((g) => g.name))].join(', ')}`,
  ].join(' ')
}

function chatError(status: number, body: { error?: { message?: string } } | null) {
  if (status === 401 || status === 403) return new Error(t('KI Schlüssel ungültig'))
  if (status === 404) return new Error(t('KI Adresse oder Modell nicht gefunden'))
  return new Error(t`KI: ${body?.error?.message ?? t`Fehler ${status}`}`)
}

/** Picks written as JSON into the text, for models that answer without calling submit_picks. */
export function parsePicks(content: string | null | undefined): RawPick[] | undefined {
  const json = content?.match(/\{[\s\S]*\}|\[[\s\S]*\]/)?.[0]
  if (!json) return undefined
  try {
    const parsed = JSON.parse(json)
    const picks = Array.isArray(parsed) ? parsed : parsed.picks
    return Array.isArray(picks) ? picks : undefined
  } catch {
    return undefined
  }
}

async function chat(config: AiConfig, body: { messages: Message[]; [option: string]: unknown }, signal: AbortSignal, doFetch = fetch) {
  const res = await doFetch(`${config.url}/chat/completions`, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}) },
    body: JSON.stringify({ model: config.model, temperature: 0.4, ...body }),
  })
  if (!res.ok) throw chatError(res.status, await res.json().catch(() => null))
  return (await res.json()) as Reply
}

/** The taste in words, for the next picks and for the user to read and correct. */
export async function writeTaste(config: AiConfig, profile: string, language: 'de' | 'en', doFetch?: typeof fetch) {
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS)
  const system = [
    'Describe the film and series taste of this user in 3 to 5 short sentences: what they like, what they avoid, moods, eras, exceptions.',
    'If a description exists, improve it with the new answers and keep what the user may have corrected in it.',
    `Write in ${language === 'de' ? 'German and address the user with "du"' : 'English and address the user with "you"'}. Plain text, no headings, lists or dashes.`,
  ].join(' ')
  try {
    const messages: Message[] = [{ role: 'system', content: system }, { role: 'user', content: profile }]
    const reply = await chat(config, { messages }, abort.signal, doFetch)
    return reply.choices?.[0]?.message.content?.trim() ?? ''
  } finally {
    clearTimeout(timer)
  }
}

export async function runAgent(input: AgentInput): Promise<Pick[]> {
  const { config, source, hidden, onStep } = input
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), input.timeoutMs ?? TIMEOUT_MS)
  input.signal?.addEventListener('abort', () => abort.abort())

  const seen = new Map<string, Title>()
  const genreIds = (names: string[] = []) =>
    input.genres.filter((g) => names.some((n) => n.toLowerCase() === g.name.toLowerCase())).map((g) => g.id)
  const genreNames = (ids: number[]) => ids.map((id) => input.genres.find((g) => g.id === id)?.name).filter(Boolean)
  const offer = (titles: Title[]) =>
    titles
      .filter((title) => !hidden(title))
      .slice(0, 15)
      .map((title) => {
        seen.set(titleKey(title), title)
        const { kind, id, year, rating } = title
        return { kind, id, title: title.title, year, rating, genres: genreNames(title.genres), overview: title.overview?.slice(0, 160) }
      })
  const nameOf = (kind: Kind, id: number) => seen.get(`${kind}:${id}`)?.title ?? String(id)

  type Args = { kind?: Kind | 'all'; id?: number; query?: string; genres?: string[]; min_rating?: number; since_year?: number; sort?: 'popular' | 'rating' | 'newest'; page?: number }
  const tools: Record<string, (a: Args) => Promise<unknown>> = {
    trending: async (a) => {
      onStep?.(t('Trends angesehen'))
      return offer(await source.trending(a.kind === 'all' ? undefined : a.kind))
    },
    discover: async (a) => {
      const kind = a.kind === 'tv' ? 'tv' : 'movie'
      onStep?.([kind === 'movie' ? t('Filme gesucht') : t('Serien gesucht'), ...(a.genres ?? []), a.since_year && t`ab ${a.since_year}`].filter(Boolean).join(' · '))
      const since = a.since_year ? `${a.since_year}-01-01` : undefined
      const filter = { kind, genres: genreIds(a.genres), minRating: a.min_rating, since, sort: a.sort, page: a.page } as const
      return offer(await freshTitles(source, filter, (title) => !hidden(title), { pages: 5 }))
    },
    search_titles: async (a) => {
      onStep?.(t`Gesucht: ${a.query}`)
      return offer(await source.search(String(a.query ?? '')))
    },
    get_recommendations: async (a) => {
      const kind = a.kind === 'tv' ? 'tv' : 'movie'
      onStep?.(t`Ähnliche Titel zu ${nameOf(kind, Number(a.id))}`)
      return offer(await source.recommendations(kind, Number(a.id)))
    },
    get_details: async (a) => {
      const d = await source.details(a.kind === 'tv' ? 'tv' : 'movie', Number(a.id))
      return { title: d.title, year: d.year, genres: d.genreNames, runtime: d.runtime, seasons: d.seasons, rating: d.rating, overview: d.overview }
    },
  }

  const finish = (raw: RawPick[]) => {
    onStep?.(t('Auswahl gegen deine Bibliothek geprüft'))
    const picks = new Map<string, Pick>()
    for (const p of raw) {
      const title = seen.get(`${p.kind}:${Number(p.id)}`)
      if (!title || hidden(title)) continue
      picks.set(titleKey(title), { ...title, reason: p.reason ? { tone: 'ai', text: p.reason } : undefined })
    }
    return [...picks.values()].slice(0, input.picks ?? MAX_PICKS)
  }

  const askForPicks = (messages: Message[], force: boolean) =>
    chat(config, { messages, tools: TOOLS, tool_choice: force ? { type: 'function', function: { name: 'submit_picks' } } : 'auto' }, abort.signal, input.fetch)

  const messages: Message[] = [
    { role: 'system', content: systemPrompt(input) },
    { role: 'user', content: `${input.profile}\n\nWish: ${input.wish?.trim() || 'Surprise me with something fitting.'}` },
  ]
  let tokens = 0
  try {
    for (let round = 1; round <= MAX_ROUNDS; round++) {
      const reply = await askForPicks(messages, round === MAX_ROUNDS || tokens > TOKEN_BUDGET)
      tokens = reply.usage?.total_tokens ?? tokens
      const message = reply.choices?.[0]?.message
      if (!message) throw new Error(t('KI: leere Antwort'))
      messages.push({ role: 'assistant', content: message.content ?? null, tool_calls: message.tool_calls })
      const calls = message.tool_calls ?? []
      if (!calls.length) {
        const picks = parsePicks(message.content)
        if (picks) return finish(picks)
        messages.push({ role: 'user', content: 'Call submit_picks now.' })
        continue
      }
      for (const call of calls) {
        const args = JSON.parse(call.function.arguments || '{}')
        if (call.function.name === 'submit_picks') return finish(args.picks ?? [])
        const tool = tools[call.function.name]
        const result = tool ? await tool(args).catch((e: Error) => ({ error: e.message })) : { error: 'unknown tool' }
        messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result) })
      }
    }
    throw new Error(t('Die KI hat keine Auswahl getroffen'))
  } catch (error) {
    if (abort.signal.aborted && !input.signal?.aborted) throw new Error(t('Die KI hat zu lange gebraucht'))
    throw error
  } finally {
    clearTimeout(timer)
  }
}
