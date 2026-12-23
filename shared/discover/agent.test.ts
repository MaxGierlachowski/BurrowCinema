import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { MAX_ROUNDS, parsePicks, runAgent, type AgentInput } from './agent.ts'
import type { DiscoverSource, Title } from './types.ts'

const title = (id: number, kind: 'movie' | 'tv' = 'movie'): Title => ({ kind, id, title: `T${id}`, genres: [35] })
const source: DiscoverSource = {
  label: 'Test',
  trending: async () => [title(1), title(2), title(3, 'tv')],
  list: async () => [],
  discover: async (f) => (f.genres?.includes(35) ? [title(4), title(5)] : []),
  recommendations: async () => [title(6)],
  details: async (kind, id) => ({ ...title(id, kind), genreNames: ['Komödie'], cast: [] }),
  search: async () => [],
  genres: async () => [{ id: 35, name: 'Komödie' }],
}

type Call = { name: string; args: object }
/** A model that answers each round with the next entry: tool calls or text. */
function model(rounds: (Call[] | string)[], status = 200) {
  const bodies: { messages: { role: string }[]; tool_choice: unknown }[] = []
  const fetch = (async (_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)))
    const next = rounds[Math.min(bodies.length, rounds.length) - 1]
    const message =
      typeof next === 'string'
        ? { role: 'assistant', content: next }
        : { role: 'assistant', content: null, tool_calls: next.map((c, i) => ({ id: `c${i}`, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args) } })) }
    return new Response(JSON.stringify(status === 200 ? { choices: [{ message }] } : { error: { message: 'nope' } }), { status })
  }) as typeof globalThis.fetch
  return { fetch, bodies }
}

const input = (fetch: typeof globalThis.fetch, extra: Partial<AgentInput> = {}): AgentInput => ({
  config: { url: 'http://llm/v1', apiKey: 'k', model: 'm' },
  source,
  hidden: (t) => t.id === 2,
  genres: [{ id: 35, name: 'Komödie' }],
  profile: 'Favourite genres: Komödie',
  language: 'de',
  fetch,
  ...extra,
})

describe('runAgent', () => {
  it('runs the tools and keeps only titles a tool returned', async () => {
    const steps: string[] = []
    const { fetch, bodies } = model([
      [{ name: 'trending', args: { kind: 'all' } }, { name: 'discover', args: { kind: 'movie', genres: ['komödie'] } }],
      [{ name: 'submit_picks', args: { picks: [{ kind: 'movie', id: 4, reason: 'Leicht' }, { kind: 'movie', id: 99, reason: 'erfunden' }, { kind: 'tv', id: 3, reason: 'Serie' }] } }],
    ])
    const picks = await runAgent(input(fetch, { onStep: (s) => steps.push(s) }))
    assert.deepEqual(picks.map((p) => p.id), [4, 3])
    assert.deepEqual(picks[0].reason, { tone: 'ai', text: 'Leicht' })
    assert.ok(steps.includes('Filme gesucht · komödie'))
    // The tool results went back to the model, without the hidden title.
    const toolResults = bodies[1].messages.filter((m) => m.role === 'tool') as unknown as { content: string }[]
    assert.equal(toolResults.length, 2)
    assert.ok(!toolResults[0].content.includes('"id":2,'))
  })

  it('never accepts a hidden title', async () => {
    const { fetch } = model([[{ name: 'trending', args: {} }], [{ name: 'submit_picks', args: { picks: [{ kind: 'movie', id: 2 }, { kind: 'movie', id: 1 }] } }]])
    assert.deepEqual((await runAgent(input(fetch))).map((p) => p.id), [1])
  })

  it('reads picks written as JSON into the text', async () => {
    const { fetch } = model([[{ name: 'trending', args: {} }], 'Hier: ```json\n{"picks":[{"kind":"movie","id":1,"reason":"Gut"}]}\n```'])
    assert.deepEqual((await runAgent(input(fetch))).map((p) => p.id), [1])
  })

  it('forces submit_picks in the last round', async () => {
    const { fetch, bodies } = model([[{ name: 'trending', args: {} }]])
    await assert.rejects(runAgent(input(fetch)), /keine Auswahl/)
    assert.equal(bodies.length, MAX_ROUNDS)
    assert.equal(bodies[0].tool_choice, 'auto')
    assert.deepEqual(bodies[MAX_ROUNDS - 1].tool_choice, { type: 'function', function: { name: 'submit_picks' } })
  })

  it('names a wrong key', async () => {
    const { fetch } = model(['x'], 401)
    await assert.rejects(runAgent(input(fetch)), /KI Schlüssel ungültig/)
  })
})

describe('parsePicks', () => {
  it('takes a bare list or an object with picks', () => {
    assert.equal(parsePicks('[{"kind":"tv","id":3}]')?.length, 1)
    assert.equal(parsePicks('kein JSON'), undefined)
  })
})
