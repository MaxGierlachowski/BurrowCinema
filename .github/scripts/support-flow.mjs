// Checks the support chat of the server (server/src/support.ts) against a small fake of the Chatwoot client API.
import { spawn } from 'node:child_process'
import { createHmac, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'

const BASE = 'http://127.0.0.1:8789'
const TOKEN = 'hmac-token'
const ok = (cond, msg) => {
  console.log(cond ? 'ok  ' : 'FAIL', msg)
  if (!cond) process.exitCode = 1
}

const contacts = new Map() // source id → conversations
let nextId = 1

const chatwoot = createServer(async (req, res) => {
  let raw = ''
  for await (const chunk of req) raw += chunk
  const body = JSON.parse(raw || '{}')
  const reply = (status, data) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data))
  const [, source, , conversationId] = req.url.replace('/public/api/v1/inboxes/inbox1/', '').split('/')
  if (!source) {
    const valid = body.identifier_hash === createHmac('sha256', TOKEN).update(body.identifier).digest('hex')
    if (!valid) return reply(500, {})
    contacts.set(body.source_id, [])
    return reply(200, { source_id: body.source_id, name: body.name })
  }
  const conversations = contacts.get(source)
  if (!conversations) return reply(404, {})
  if (req.method === 'GET') return reply(200, conversations)
  if (!conversationId) {
    conversations.push({ id: nextId++, status: 'open', messages: [] })
    return reply(200, conversations.at(-1))
  }
  const message = { id: nextId++, content: body.content, message_type: 0, created_at: 1 }
  conversations.find((c) => c.id === Number(conversationId)).messages.push(message)
  reply(200, message)
}).listen(8097)

const server = spawn('node', ['server/src/index.ts'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    JELLYFIN_URL: 'http://127.0.0.1:1',
    PORT: '8789',
    DATA_DIR: '/tmp/bc-support',
    PUBLIC_DIR: '/nonexistent',
    CHATWOOT_URL: 'http://127.0.0.1:8097/',
    CHATWOOT_INBOX_IDENTIFIER: 'inbox1',
    CHATWOOT_HMAC_TOKEN: TOKEN,
  },
})

const device = randomUUID()
const call = (init = {}, id = device) =>
  fetch(`${BASE}/api/support/messages`, { ...init, headers: { 'Content-Type': 'application/json', 'X-Support-Device': id } })
const send = (text) => call({ method: 'POST', body: JSON.stringify({ text, app: 'Test 1' }) })

try {
  for (let i = 0; i < 30 && !(await fetch(`${BASE}/api/health`).catch(() => null))?.ok; i++) await new Promise((r) => setTimeout(r, 300))

  ok((await call({}, 'nope')).status === 400, 'a malformed device id is rejected')
  ok((await (await call()).json()).length === 0 && contacts.size === 0, 'reading creates no contact')
  ok((await send(' ')).status === 400, 'an empty message is rejected')

  const first = await (await send('Hallo')).json()
  ok(first.length === 1 && first[0].text === 'Hallo' && !first[0].fromTeam, 'first message arrives')

  const conversations = contacts.get(device)
  const agent = { sender: { name: 'Team' }, message_type: 1, created_at: 2 }
  conversations[0].messages.push({ ...agent, id: nextId++, content: 'Hi' }, { ...agent, id: nextId++, content: 'activity', message_type: 2 })
  const second = await (await send('Danke')).json()
  ok(second.map((m) => m.text).join() === 'Hallo,Hi,Danke' && second[1].author === 'Team', 'the reply is shown, activities are not')
  ok(conversations.length === 1, 'an open conversation continues')

  conversations[0].status = 'resolved'
  await send('Neue Frage')
  ok(conversations.length === 2, 'a closed conversation leads to a new one')
  ok((await (await call({}, randomUUID())).json()).length === 0, 'another device sees nothing')

  const statuses = await Promise.all(Array.from({ length: 60 }, () => call().then((r) => r.status)))
  ok(statuses.includes(429), 'too many calls are rejected')
} finally {
  server.kill()
  chatwoot.close()
}
