import type { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { HTTPException } from 'hono/http-exception'
import { createHmac } from 'node:crypto'
import * as z from 'zod'

// Support chat through a self hosted Chatwoot (API inbox with identity validation). The apps never talk to Chatwoot:
// they send a random device id, which is the contact there. Without these settings the routes answer 503.
const { CHATWOOT_URL, CHATWOOT_INBOX_IDENTIFIER, CHATWOOT_HMAC_TOKEN } = process.env
const INBOX = `${CHATWOOT_URL?.replace(/\/+$/, '')}/public/api/v1/inboxes/${CHATWOOT_INBOX_IDENTIFIER}`

const CALLS_PER_MINUTE = 60
const INCOMING = 0
const OUTGOING = 1

const deviceSchema = z.uuid()
const messageSchema = z.object({ text: z.string().trim().min(1).max(4000), app: z.string().max(100) })

type Message = { id: number; content: string | null; message_type: number; created_at: number; sender?: { name?: string; available_name?: string } }
type Conversation = { id: number; status: string; messages: Message[] }

/** Returns null when Chatwoot does not know the contact yet. */
async function chatwoot<T>(path: string, body?: unknown): Promise<T | null> {
  const res = await fetch(`${INBOX}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null)
  if (res?.status === 404) return null
  if (!res?.ok) {
    console.error(`[support] Chatwoot ${res?.status ?? 'unreachable'}`)
    throw new HTTPException(502, { message: 'Support nicht erreichbar' })
  }
  return (await res.json()) as T
}

const getConversations = (device: string) => chatwoot<Conversation[]>(`/contacts/${device}/conversations`)

async function getMessages(device: string) {
  const conversations = (await getConversations(device)) ?? []
  return conversations
    .flatMap((c) => c.messages)
    .filter((m) => m.content && [INCOMING, OUTGOING].includes(m.message_type))
    .map((m) => ({
      id: m.id,
      text: m.content,
      fromTeam: m.message_type === OUTGOING,
      author: m.message_type === OUTGOING ? (m.sender?.available_name ?? m.sender?.name ?? null) : null,
      at: m.created_at * 1000,
    }))
    .sort((a, b) => a.id - b.id)
}

async function sendMessage(device: string, { text, app }: z.infer<typeof messageSchema>) {
  let conversations = await getConversations(device)
  if (!conversations) {
    const hash = createHmac('sha256', CHATWOOT_HMAC_TOKEN!).update(device).digest('hex')
    await chatwoot('/contacts', { source_id: device, identifier: device, identifier_hash: hash, name: app })
    conversations = []
  }
  // A closed conversation stays closed, the next message opens a new one.
  const conversation =
    conversations.findLast((c) => c.status !== 'resolved') ?? (await chatwoot<Conversation>(`/contacts/${device}/conversations`, {}))
  const sent = conversation && (await chatwoot(`/contacts/${device}/conversations/${conversation.id}/messages`, { content: text }))
  if (!sent) throw new HTTPException(502, { message: 'Support nicht erreichbar' })
}

/** Counts per client address and minute. The proxy in front (Traefik) adds the address as the last one. */
let calls = new Map<string, number>()
setInterval(() => (calls = new Map()), 60_000).unref()

function limit(address: string) {
  const count = (calls.get(address) ?? 0) + 1
  calls.set(address, count)
  if (count > CALLS_PER_MINUTE) throw new HTTPException(429, { message: 'Zu viele Anfragen' })
}

/** Has to be mounted before the Jellyfin login check: the chat also helps people who cannot sign in. */
export function mountSupport(app: Hono<any>) {
  const enabled = Boolean(CHATWOOT_URL && CHATWOOT_INBOX_IDENTIFIER && CHATWOOT_HMAC_TOKEN)

  const deviceOf = (header: string | undefined) => {
    const device = deviceSchema.safeParse(header)
    if (!device.success) throw new HTTPException(400, { message: 'Ungültiges Gerät' })
    return device.data
  }

  app.use('/api/support/*', bodyLimit({ maxSize: 32 * 1024 }), async (c, next) => {
    if (!enabled) throw new HTTPException(503, { message: 'Support ist nicht eingerichtet' })
    limit(c.req.header('X-Forwarded-For')?.split(',').at(-1)?.trim() ?? '')
    await next()
  })

  app.get('/api/support/messages', async (c) => c.json(await getMessages(deviceOf(c.req.header('X-Support-Device')))))

  app.post('/api/support/messages', async (c) => {
    const device = deviceOf(c.req.header('X-Support-Device'))
    const message = messageSchema.safeParse(await c.req.json().catch(() => null))
    if (!message.success) throw new HTTPException(400, { message: 'Ungültige Nachricht' })
    await sendMessage(device, message.data)
    return c.json(await getMessages(device))
  })
}
