import assert from 'node:assert/strict'
import { beforeEach, describe, it, mock } from 'node:test'
import { configureAnalytics, flushAnalytics, getConsent, setConsent, track, type AnalyticsConfig } from './analytics.ts'
import { configurePlatform } from './platform.ts'

const CONFIG: AnalyticsConfig = {
  url: 'https://analytics.example/api',
  clientId: 'client',
  clientSecret: 'secret',
  device: { release: '050', __ip: '127.0.0.1' },
  userAgent: 'burrow-cinema (Linux; Android 15)',
}

const settle = () => new Promise((done) => setTimeout(done, 0))
const answer = (status: number) => Promise.resolve({ status } as Response)
const fetchMock = mock.fn((_url: string, _init: RequestInit) => answer(200))
const sent = () => fetchMock.mock.calls.map((call) => JSON.parse(call.arguments[1].body as string).payload)

let storage: Map<string, string>
const stored = () => JSON.parse(storage.get('bc.analytics') ?? '{}')

/** A fresh start of the app with empty (or the given) storage. */
function start(saved?: Map<string, string>) {
  storage = saved ?? new Map()
  configurePlatform({
    storage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => void storage.set(key, value),
      removeItem: (key) => void storage.delete(key),
    },
  })
  configureAnalytics(CONFIG)
}

beforeEach(() => {
  fetchMock.mock.resetCalls()
  fetchMock.mock.mockImplementation(() => answer(200))
  globalThis.fetch = fetchMock as never
  start()
})

describe('analytics', () => {
  it('sends nothing before the user agrees, then everything in order under a random id', async () => {
    track('app_installed')
    track('signed_in', { method: 'password' })
    await settle()
    assert.equal(fetchMock.mock.callCount(), 0)

    setConsent(true)
    await settle()
    const { id, queue } = stored()
    assert.match(id, /^[0-9a-f-]{36}$/)
    assert.deepEqual(queue, [])
    assert.deepEqual(
      sent().map((e) => [e.name, e.profileId]),
      [
        ['app_installed', id],
        ['signed_in', id],
      ],
    )
    assert.equal(sent()[1].properties.method, 'password')
    assert.equal(sent()[1].properties.__deviceId, id)
    assert.equal(sent()[1].properties.__ip, '127.0.0.1')
    const [url, init] = fetchMock.mock.calls[0].arguments
    assert.equal(url, `${CONFIG.url}/track`)
    assert.equal((init.headers as Record<string, string>)['openpanel-client-secret'], 'secret')
  })

  it('a no drops what was collected and stops tracking; the id is gone after a withdrawal', async () => {
    track('app_installed')
    setConsent(false)
    track('app_opened')
    await settle()
    assert.equal(fetchMock.mock.callCount(), 0)
    assert.deepEqual(stored().queue, [])

    setConsent(true)
    const first = stored().id
    setConsent(false)
    assert.equal(stored().id, null)
    setConsent(true)
    assert.notEqual(stored().id, first)
  })

  it('keeps the answer and unsent events across restarts, but nothing while undecided', async () => {
    track('app_installed')
    start(storage)
    assert.equal(getConsent(), null)
    setConsent(true)
    await settle()
    assert.equal(fetchMock.mock.callCount(), 0)

    fetchMock.mock.mockImplementation(() => Promise.reject(new Error('offline')))
    track('app_opened')
    await settle()
    start(storage)
    assert.equal(getConsent(), true)
    fetchMock.mock.mockImplementation(() => answer(200))
    await flushAnalytics()
    assert.deepEqual(
      sent()
        .slice(1)
        .map((e) => e.name),
      ['app_opened'],
    )
  })

  it('keeps events while the server is down, drops refused ones', async () => {
    setConsent(true)
    fetchMock.mock.mockImplementation(() => answer(503))
    track('app_opened')
    await settle()
    assert.equal(stored().queue.length, 1)

    fetchMock.mock.mockImplementation(() => answer(400))
    await flushAnalytics()
    assert.deepEqual(stored().queue, [])
  })
})
