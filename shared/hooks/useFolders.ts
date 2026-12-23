import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { getDrawServer } from '../draws'
import {
  addSharedItem,
  deleteSharedFolder,
  listSharedFolders,
  loadFolders,
  removeSharedItem,
  renameSharedFolder,
  saveFolders,
  shareFolder,
  type Folder,
  type FolderItem,
  type FolderMember,
} from '../folders'
import { getPlatform, uuid } from '../platform'
import { useSession } from './useAuth'
import { t } from '../i18n'

const KEY = ['folders']
const SHARED_KEY = ['folders', 'shared']

type Change = (folders: Folder[]) => Folder[]

const editOne = (id: string, change: (folder: Folder) => Folder): Change => (folders) =>
  folders.map((f) => (f.id === id ? change(f) : f))

const toggle = (item: FolderItem) => (f: Folder) => ({
  ...f,
  items: f.items.some((i) => i.key === item.key) ? f.items.filter((i) => i.key !== item.key) : [...f.items, item],
})

/**
 * Personal folders (Jellyfin display preferences) and shared ones (Burrow Cinema server) as one list. Every change
 * shows right away and goes to whichever of the two holds the folder.
 */
export function useFolders() {
  const session = useSession()
  const queryClient = useQueryClient()
  const personal = useQuery({ queryKey: KEY, queryFn: () => loadFolders(session) })
  const shared = useQuery({
    queryKey: SHARED_KEY,
    queryFn: () => listSharedFolders(session),
    enabled: !!getDrawServer(),
    staleTime: 30_000,
  })

  const personalMutation = useMutation({
    mutationFn: (folders: Folder[]) => saveFolders(session, folders),
    onMutate: (folders) => queryClient.setQueryData(KEY, folders),
    onError: () => {
      getPlatform().notify.error(t('Ordner konnten nicht mit Jellyfin synchronisiert werden'))
      // Drop the optimistic state and reload what Jellyfin has.
      void queryClient.invalidateQueries({ queryKey: KEY, exact: true })
    },
    scope: { id: 'folders' },
  })

  const sharedMutation = useMutation({
    mutationFn: (call: () => Promise<unknown>) => call(),
    onError: (error) => getPlatform().notify.error(t`Geteilter Ordner: ${error.message}`),
    onSettled: () => queryClient.invalidateQueries({ queryKey: SHARED_KEY }),
    scope: { id: 'shared-folders' },
  })

  const sharedList = () => queryClient.getQueryData<Folder[]>(SHARED_KEY) ?? []
  const isShared = (id: string) => sharedList().some((f) => f.id === id)

  const updatePersonal = (change: Change) => personalMutation.mutate(change(queryClient.getQueryData<Folder[]>(KEY) ?? []))
  const updateShared = (change: Change, call: () => Promise<unknown>) => {
    queryClient.setQueryData<Folder[]>(SHARED_KEY, (folders = []) => change(folders))
    sharedMutation.mutate(call)
  }

  const folders = useMemo(() => {
    const sharedFolders = shared.data ?? []
    // Right after sharing, the old personal copy may still be in Jellyfin.
    const own = (personal.data ?? []).filter((f) => !sharedFolders.some((s) => s.id === f.id))
    return [...own, ...sharedFolders].sort((a, b) => a.createdAt - b.createdAt)
  }, [personal.data, shared.data])

  const create = (name: string, items: FolderItem[] = []) =>
    updatePersonal((list) => [...list, { id: uuid(), name, items, createdAt: Date.now() }])

  const toggleItem = (id: string, item: FolderItem) => {
    if (!isShared(id)) return updatePersonal(editOne(id, toggle(item)))
    const present = sharedList().find((f) => f.id === id)?.items.some((i) => i.key === item.key)
    updateShared(editOne(id, toggle(item)), () =>
      present ? removeSharedItem(session, id, item.key) : addSharedItem(session, id, item),
    )
  }

  return {
    folders,
    isLoading: personal.isLoading || shared.isLoading,
    isError: personal.isError,
    error: personal.error,
    refetch: () => Promise.all([personal.refetch(), shared.refetch()]),
    create,
    rename: (id: string, name: string) =>
      isShared(id)
        ? updateShared(editOne(id, (f) => ({ ...f, name })), () => renameSharedFolder(session, id, name))
        : updatePersonal(editOne(id, (f) => ({ ...f, name }))),
    /** Deletes a personal folder; a shared one is deleted for everyone by its owner and left by anyone else. */
    remove: (id: string) =>
      isShared(id)
        ? updateShared((list) => list.filter((f) => f.id !== id), () => deleteSharedFolder(session, id))
        : updatePersonal((list) => list.filter((f) => f.id !== id)),
    restore: (folder: Folder) =>
      folder.shared
        ? updateShared((list) => [...list, folder], () => shareFolder(session, folder, folder.shared!.members))
        : updatePersonal((list) => [...list, folder]),
    toggleItem,
    /** Puts a title into the folder with one of these names (created when there is none) or takes it out again. */
    setInFolder: async (names: string[], item: FolderItem, present: boolean) => {
      const own = await queryClient.ensureQueryData({ queryKey: KEY, queryFn: () => loadFolders(session) })
      const folder = [...own, ...sharedList()].find((f) => names.includes(f.name))
      if (!folder) return present ? create(names[0], [item]) : undefined
      if (folder.items.some((i) => i.key === item.key) !== present) toggleItem(folder.id, item)
    },
    /** Shares a folder or changes who it is shared with. A personal folder moves to the server for that. */
    share: async (folder: Folder, members: FolderMember[]) => {
      const saved = await shareFolder(session, folder, members)
      queryClient.setQueryData<Folder[]>(SHARED_KEY, (list = []) => [...list.filter((f) => f.id !== folder.id), saved])
      if (!folder.shared) updatePersonal((list) => list.filter((f) => f.id !== folder.id))
    },
  }
}
