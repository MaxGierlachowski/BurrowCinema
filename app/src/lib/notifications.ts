import type * as ExpoNotifications from 'expo-notifications'
import { router, type Href } from 'expo-router'
import { useEffect } from 'react'
import { Platform } from 'react-native'
import type { DrawSummary } from '@shared/draws'
import { load, save } from '@shared/storage'
import { takeNewReply } from '@shared/support'
import { isTV } from '@/lib/tv'
import { t } from '@shared/i18n'

const CHANNEL = 'draws'
const SUPPORT_CHANNEL = 'support'
const ASKED_KEY = 'bc.notifications.asked'
const seenKey = (userId: string) => `bc.draws.seen.${userId}`
const startId = (id: string) => `draw-start-${id}`
const endId = (id: string) => `draw-end-${id}`

let loaded: Promise<typeof ExpoNotifications> | undefined

/**
 * Loaded on first use, only on phones: Apple TV has no expo-notifications native module and loading it there
 * would crash the app. TVs never use notifications (see useDrawNotifications in the root layout).
 */
function notifications() {
  loaded ??= import('expo-notifications').then((module) => {
    // Also show notifications while the app is open.
    module.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
    })
    return module
  })
  return loaded
}

/** Android 13+ only shows the permission prompt once a channel exists. */
export async function ensureChannel() {
  if (Platform.OS !== 'android') return
  const { setNotificationChannelAsync, AndroidImportance } = await notifications()
  await setNotificationChannelAsync(CHANNEL, {
    name: t('Auslosungen'),
    description: t('Einladungen, Start und Ende von Auslosungen'),
    importance: AndroidImportance.HIGH,
  })
  await setNotificationChannelAsync(SUPPORT_CHANNEL, { name: t('Support Antworten'), importance: AndroidImportance.HIGH })
}

export const getPermission = async () => (await notifications()).getPermissionsAsync()

export async function requestPermission() {
  await ensureChannel()
  save(ASKED_KEY, true)
  return (await notifications()).requestPermissionsAsync()
}

/** Asks once, the first time the Auslosung tab is opened. Returns whether notifications are allowed. */
export async function askOnce() {
  await ensureChannel()
  const current = await getPermission()
  if (current.granted || load(ASKED_KEY, false) || !current.canAskAgain) return current.granted
  return (await requestPermission()).granted
}

const urlData = (id: string) => ({ url: `/draws/${id}` })

async function scheduleAt(identifier: string, date: number, title: string, body: string, id: string) {
  const { scheduleNotificationAsync, SchedulableTriggerInputTypes } = await notifications()
  await scheduleNotificationAsync({
    identifier,
    content: { title, body, data: urlData(id) },
    trigger: { type: SchedulableTriggerInputTypes.DATE, date, channelId: CHANNEL },
  })
}

/**
 * Local reminders for start and end of every draw the user takes part in. Identifiers are stable per draw,
 * so calling this again replaces them; reminders of draws that are gone or ended are cancelled.
 */
export async function scheduleDrawReminders(draws: DrawSummary[]) {
  if (!(await getPermission()).granted) return
  const now = Date.now()
  const wanted = new Set<string>()
  for (const draw of draws) {
    if (draw.status === 'scheduled' && draw.startsAt > now) {
      wanted.add(startId(draw.id))
      await scheduleAt(startId(draw.id), draw.startsAt, t`Auslosung startet: ${draw.title}`, t('Jetzt swipen und mitentscheiden'), draw.id)
    }
    if (draw.status !== 'ended' && draw.endsAt > now) {
      wanted.add(endId(draw.id))
      await scheduleAt(endId(draw.id), draw.endsAt, draw.title, t('Auslosung beendet: Ergebnis ansehen'), draw.id)
    }
  }
  const { getAllScheduledNotificationsAsync, cancelScheduledNotificationAsync } = await notifications()
  const scheduled = await getAllScheduledNotificationsAsync()
  await Promise.all(
    scheduled
      .filter((n) => /^draw-(start|end)-/.test(n.identifier) && !wanted.has(n.identifier))
      .map((n) => cancelScheduledNotificationAsync(n.identifier)),
  )
}

/** Draws the user was invited to and has not seen yet. On the very first check everything counts as seen. */
export function takeNewInvitations(userId: string, draws: DrawSummary[]) {
  const seen = load<string[] | null>(seenKey(userId), null)
  save(seenKey(userId), draws.map((d) => d.id))
  if (!seen) return []
  return draws.filter((d) => !d.isOwner && d.status !== 'ended' && !seen.includes(d.id))
}

export async function notifyInvitation(draw: DrawSummary) {
  const { scheduleNotificationAsync } = await notifications()
  await scheduleNotificationAsync({
    identifier: `draw-invite-${draw.id}`,
    content: { title: t`Neue Auslosung von ${draw.owner.name}: ${draw.title}`, body: t('Jetzt swipen und mitentscheiden'), data: urlData(draw.id) },
    trigger: { channelId: CHANNEL },
  })
}

/** Background check: the newest reply in the support chat, once. */
export async function notifySupportReply() {
  const reply = await takeNewReply().catch(() => undefined)
  if (!reply) return
  const { scheduleNotificationAsync } = await notifications()
  await scheduleNotificationAsync({
    identifier: 'support-reply',
    content: { title: t('Antwort vom Support'), body: reply.text, data: { url: '/support' } },
    trigger: { channelId: SUPPORT_CHANNEL },
  })
}

/** On sign out: reminders belong to this user, the next person on this device should not get them. TVs have none. */
export async function cancelAllReminders() {
  if (isTV) return
  await (await notifications()).cancelAllScheduledNotificationsAsync().catch(() => undefined)
}

/** Called whenever the app fetched the draw list: the user sees the list, so nothing in it is a new invitation. */
export function onDrawsFetched(userId: string, draws: DrawSummary[]) {
  takeNewInvitations(userId, draws)
  scheduleDrawReminders(draws).catch(() => undefined)
}

/** Opens the draw a tapped notification belongs to, also when the tap launched the app. */
export function useNotificationTaps(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    let subscription: ExpoNotifications.EventSubscription | undefined
    let active = true
    notifications().then((module) => {
      if (!active) return
      const open = (response: ExpoNotifications.NotificationResponse | null) => {
        const url = response?.notification.request.content.data?.url
        if (typeof url !== 'string') return
        module.clearLastNotificationResponse()
        router.push(url as Href)
      }
      open(module.getLastNotificationResponse())
      subscription = module.addNotificationResponseReceivedListener(open)
    })
    return () => {
      active = false
      subscription?.remove()
    }
  }, [enabled])
}
