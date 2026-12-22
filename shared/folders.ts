import type { ArrItem } from './arr'
import { api } from './draws'
import { getCustomPref, posterUrl, setCustomPref, type BaseItem, type Session } from './jellyfin'
import { load, save } from './storage'
import { t } from './i18n'

export type MediaSource = 'jellyfin' | 'radarr' | 'sonarr'

export type FolderItem = {
  key: string
  source: MediaSource
  id: string
  type: 'movie' | 'series'
  title: string
  year?: number
  rating?: number
  poster?: string
}

export type FolderMember = { id: string; name: string }

/** Personal folders live in Jellyfin; shared ones on the Burrow Cinema server, with owner and members. */
export type Folder = {
  id: string
  name: string
  items: FolderItem[]
  createdAt: number
  shared?: { owner: FolderMember; members: FolderMember[] }
}

const PREF_KEY = 'folders'
const cacheKey = (s: Session) => `bc.folders.${s.userId}`

export function fromJellyfin(s: Session, item: BaseItem): FolderItem {
  return {
    key: `jellyfin:${item.Id}`,
    source: 'jellyfin',
    id: item.Id,
    type: item.Type === 'Series' ? 'series' : 'movie',
    title: item.Name,
    year: item.ProductionYear,
    rating: item.CommunityRating,
    poster: posterUrl(s, item),
  }
}

export function fromArr(item: ArrItem): FolderItem {
  return {
    key: `${item.source}:${item.id}`,
    source: item.source,
    id: item.id,
    type: item.source === 'radarr' ? 'movie' : 'series',
    title: item.title,
    year: item.year,
    rating: item.rating,
    poster: item.poster,
  }
}

export function itemLink(item: FolderItem) {
  return item.source === 'jellyfin' ? `/item/${item.id}` : `/external/${item.source}/${item.id}`
}

export async function loadFolders(s: Session): Promise<Folder[]> {
  const cached = load<Folder[] | null>(cacheKey(s), null)
  try {
    const remote = await getCustomPref(s, PREF_KEY)
    const folders = remote ? (JSON.parse(remote) as Folder[]) : (cached ?? [])
    save(cacheKey(s), folders)
    return folders
  } catch (error) {
    // Without a local copy there is nothing to show, so let the screen offer a retry.
    if (!cached) throw error
    return cached
  }
}

export async function saveFolders(s: Session, folders: Folder[]) {
  save(cacheKey(s), folders)
  await setCustomPref(s, PREF_KEY, JSON.stringify(folders))
}

export const isFolderOwner = (folder: Folder, userId: string) => !folder.shared || folder.shared.owner.id === userId

/** "Geteilt mit Diana" for the owner, "Von Max geteilt" for everyone else. */
export function sharingLabel(folder: Folder, userId: string) {
  if (!folder.shared) return undefined
  const { owner, members } = folder.shared
  if (owner.id !== userId) return t`Von ${owner.name} geteilt`
  const others = members.filter((m) => m.id !== userId).map((m) => m.name)
  return others.length ? t`Geteilt mit ${others.join(', ')}` : undefined
}

const json = (method: string, body: unknown) => ({ method, body: JSON.stringify(body) })
const itemPath = (id: string, key: string) => `/folders/${id}/items/${encodeURIComponent(key)}`

export const listSharedFolders = (s: Session) => api<Folder[]>(s, '/folders')
export const shareFolder = (s: Session, folder: Folder, members: FolderMember[]) =>
  api<Folder>(s, `/folders/${folder.id}`, json('PUT', { ...folder, members }))
export const renameSharedFolder = (s: Session, id: string, name: string) => api(s, `/folders/${id}/name`, json('PUT', { name }))
export const addSharedItem = (s: Session, id: string, item: FolderItem) => api(s, itemPath(id, item.key), json('PUT', item))
export const removeSharedItem = (s: Session, id: string, key: string) => api(s, itemPath(id, key), { method: 'DELETE' })
export const deleteSharedFolder = (s: Session, id: string) => api(s, `/folders/${id}`, { method: 'DELETE' })
