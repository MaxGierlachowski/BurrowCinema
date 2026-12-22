import { t } from './i18n'
import { getPlatform, uuid } from './platform'
import { load, save } from './storage'

// Support chat with the Burrow Cinema team (server/src/support.ts). It works without a Jellyfin login: a random id,
// created with the first message, is all the server knows about this device.
export type SupportMessage = { id: number; text: string; fromTeam: boolean; author: string | null; at: number }

/** The chat in the browser, for the QR code on the TV. */
export const SUPPORT_PAGE = 'https://maxgierlachowski.github.io/burrow-cinema/#/support'
export const ISSUES_PAGE = 'https://github.com/MaxGierlachowski/burrow-cinema/issues'

const DEVICE_KEY = 'bc.support.device'
const SEEN_KEY = 'bc.support.seen'

export const supportAvailable = () => Boolean(getPlatform().supportServer)

async function api(device: string, init: RequestInit = {}): Promise<SupportMessage[]> {
  const res = await fetch(`${getPlatform().supportServer}/api/support/messages`, {
    ...init,
    headers: { 'Content-Type': 'application/json', 'X-Support-Device': device },
  })
  if (!res.ok) throw new Error(t`Fehler ${res.status}`)
  return res.json()
}

const lastReply = (messages: SupportMessage[]) => messages.findLast((m) => m.fromTeam)

/** The chat is on screen: its replies need no notification any more. */
function markSeen(messages: SupportMessage[]) {
  save(SEEN_KEY, lastReply(messages)?.id ?? 0)
  return messages
}

export async function getMessages() {
  const device = load<string | null>(DEVICE_KEY, null)
  return device ? markSeen(await api(device)) : []
}

/** `app` names the app and its version, so the team knows where the message comes from. */
export async function sendMessage(text: string, app: string) {
  const device = load<string | null>(DEVICE_KEY, null) ?? uuid()
  save(DEVICE_KEY, device)
  return markSeen(await api(device, { method: 'POST', body: JSON.stringify({ text, app }) }))
}

/** For the background check: the newest reply that was neither on screen nor returned here before. */
export async function takeNewReply() {
  const device = load<string | null>(DEVICE_KEY, null)
  if (!device || !supportAvailable()) return
  const reply = lastReply(await api(device))
  if (!reply || reply.id <= load(SEEN_KEY, 0)) return
  save(SEEN_KEY, reply.id)
  return reply
}
