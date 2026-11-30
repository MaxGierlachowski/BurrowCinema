import { useSyncExternalStore } from 'react'
import type { BaseItem } from '@shared/jellyfin'

/**
 * The title the TV start screen shows big at the top: the hero item, or the card that has the focus.
 * Changes wait until the focus rests, so moving fast through a row does not swap the backdrop for every card.
 */
let featured: BaseItem | undefined
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

export function feature(item: BaseItem, delay = 200) {
  clearTimeout(timer)
  timer = setTimeout(() => {
    if (featured?.Id === item.Id) return
    featured = item
    listeners.forEach((listener) => listener())
  }, delay)
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useFeatured() {
  return useSyncExternalStore(subscribe, () => featured)
}
