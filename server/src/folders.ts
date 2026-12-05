import { HTTPException } from 'hono/http-exception'
import { db, transaction } from './db.ts'
import type { ItemInput, User } from './draws.ts'

/**
 * Shared folders: a personal folder (kept in Jellyfin) moves here when its owner shares it. Every member may add,
 * remove and rename; only the owner chooses the members and deletes it, the others can leave.
 */

export type SharedFolder = { id: string; name: string; createdAt: number; items: ItemInput[] }

type Row = { id: string; name: string; owner_id: string; owner_name: string; created_at: number }

function loadFolder(id: string, user: User) {
  const folder = db.prepare('SELECT * FROM folders WHERE id = ?').get(id) as Row | undefined
  const member = db.prepare('SELECT 1 FROM folder_members WHERE folder_id = ? AND user_id = ?').get(id, user.id)
  if (!folder || !member) throw new HTTPException(404, { message: 'Ordner nicht gefunden' })
  return folder
}

function requireOwner(folder: Row, user: User) {
  if (folder.owner_id !== user.id) throw new HTTPException(403, { message: 'Das darf nur, wer den Ordner geteilt hat' })
}

function view(folder: Row) {
  const members = db.prepare('SELECT user_id AS id, user_name AS name FROM folder_members WHERE folder_id = ? ORDER BY user_name').all(folder.id) as User[]
  const items = db
    .prepare('SELECT item_key AS key, source, item_id AS id, type, title, year, rating, poster FROM folder_items WHERE folder_id = ? ORDER BY added_at')
    .all(folder.id)
    .map((row) => Object.fromEntries(Object.entries(row).filter(([, value]) => value !== null))) as ItemInput[]
  return {
    id: folder.id,
    name: folder.name,
    createdAt: folder.created_at,
    items,
    shared: { owner: { id: folder.owner_id, name: folder.owner_name }, members },
  }
}

export function listFolders(user: User) {
  const rows = db
    .prepare('SELECT f.* FROM folders f JOIN folder_members m ON m.folder_id = f.id WHERE m.user_id = ? ORDER BY f.created_at')
    .all(user.id) as Row[]
  return rows.map(view)
}

function setMembers(id: string, owner: User, members: User[]) {
  db.prepare('DELETE FROM folder_members WHERE folder_id = ?').run(id)
  const add = db.prepare('INSERT OR IGNORE INTO folder_members VALUES (?, ?, ?)')
  for (const m of [owner, ...members]) add.run(id, m.id, m.name)
}

function insertItem(id: string, item: ItemInput, addedAt: number) {
  db.prepare('INSERT OR IGNORE INTO folder_items VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
    id, item.key, item.source, item.id, item.type, item.title, item.year ?? null, item.rating ?? null, item.poster ?? null, addedAt,
  )
}

/** Shares a folder with the given people: creates it from the personal one, or changes who is in it. */
export function shareFolder(user: User, input: SharedFolder & { members: User[] }) {
  if (!input.name?.trim()) throw new HTTPException(400, { message: 'Name fehlt' })
  const members = (input.members ?? []).filter((m) => m.id !== user.id)
  const existing = db.prepare('SELECT * FROM folders WHERE id = ?').get(input.id) as Row | undefined
  if (existing) requireOwner(existing, user)
  transaction(() => {
    if (!existing) {
      db.prepare('INSERT INTO folders VALUES (?, ?, ?, ?, ?)').run(input.id, input.name.trim(), user.id, user.name, input.createdAt ?? Date.now())
      // Keep the order of the personal folder: newest last.
      const start = Date.now() - (input.items ?? []).length
      ;(input.items ?? []).forEach((item, index) => insertItem(input.id, item, start + index))
    }
    setMembers(input.id, user, members)
  })
  return view(loadFolder(input.id, user))
}

export function renameFolder(id: string, user: User, name: string) {
  if (!name?.trim()) throw new HTTPException(400, { message: 'Name fehlt' })
  db.prepare('UPDATE folders SET name = ? WHERE id = ?').run(name.trim(), loadFolder(id, user).id)
}

export function addItem(id: string, user: User, item: ItemInput) {
  insertItem(loadFolder(id, user).id, item, Date.now())
}

export function removeItem(id: string, user: User, key: string) {
  db.prepare('DELETE FROM folder_items WHERE folder_id = ? AND item_key = ?').run(loadFolder(id, user).id, key)
}

/** The owner deletes the folder for everyone, anyone else only leaves it. */
export function deleteFolder(id: string, user: User) {
  const folder = loadFolder(id, user)
  if (folder.owner_id === user.id) db.prepare('DELETE FROM folders WHERE id = ?').run(folder.id)
  else db.prepare('DELETE FROM folder_members WHERE folder_id = ? AND user_id = ?').run(folder.id, user.id)
}
