import { ChatwootError, createSupport, Limiter, supportConfigFromEnv, UnknownContact, type Support } from '@mxgi/app-kit/server'
import type { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { HTTPException } from 'hono/http-exception'
import * as z from 'zod'
import { addressOf } from './address.ts'

// Support chat through a self hosted Chatwoot (API inbox with identity validation). The apps never talk to Chatwoot:
// they send a random device id, which is the contact there. Without these settings the routes answer 503.
const support = createSupport(supportConfigFromEnv())

/** Per address. */
const calls = new Limiter(60, 60_000)

const deviceSchema = z.uuid()
const messageSchema = z.object({ text: z.string().trim().min(1).max(4000), app: z.string().max(100) })

/** Turns any trouble with Chatwoot into one answer. */
async function reachable<T>(work: Promise<T>): Promise<T> {
  try {
    return await work
  } catch (err) {
    if (!(err instanceof ChatwootError)) throw err
    console.error(`[support] ${err.message}`)
    throw new HTTPException(502, { message: 'Support nicht erreichbar' })
  }
}

/** Nothing before the first message: until then Chatwoot does not know the device. */
const getMessages = (chat: Support, device: string) =>
  reachable(
    chat.messages(device).catch((err) => {
      if (err instanceof UnknownContact) return []
      throw err
    }),
  )

const sendMessage = (chat: Support, device: string, { text, app }: z.infer<typeof messageSchema>) =>
  reachable(
    chat.send(device, text).catch(async (err) => {
      if (!(err instanceof UnknownContact)) throw err
      await chat.createContact({ identifier: device, sourceId: device, name: app })
      await chat.send(device, text)
    }),
  )

/** Has to be mounted before the Jellyfin login check: the chat also helps people who cannot sign in. */
export function mountSupport(app: Hono<any>) {
  const deviceOf = (header: string | undefined) => {
    const device = deviceSchema.safeParse(header)
    if (!device.success) throw new HTTPException(400, { message: 'Ungültiges Gerät' })
    return device.data
  }

  app.use('/api/support/*', bodyLimit({ maxSize: 32 * 1024 }), async (c, next) => {
    if (!support) throw new HTTPException(503, { message: 'Support ist nicht eingerichtet' })
    const address = addressOf(c)
    if (calls.retryAfter(address)) throw new HTTPException(429, { message: 'Zu viele Anfragen' })
    calls.hit(address)
    await next()
  })

  app.get('/api/support/messages', async (c) => c.json(await getMessages(support!, deviceOf(c.req.header('X-Support-Device')))))

  app.post('/api/support/messages', async (c) => {
    const device = deviceOf(c.req.header('X-Support-Device'))
    const message = messageSchema.safeParse(await c.req.json().catch(() => null))
    if (!message.success) throw new HTTPException(400, { message: 'Ungültige Nachricht' })
    await sendMessage(support!, device, message.data)
    return c.json(await getMessages(support!, device))
  })
}
