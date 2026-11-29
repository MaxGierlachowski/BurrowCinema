import { randomUUID } from 'node:crypto'
import { HTTPException } from 'hono/http-exception'
import { db, transaction } from './db.ts'

/** Auslosung: shared by the HTTP API (app and web) and the MCP tools, so both follow the same rules. */

export type User = { id: string; name: string }
export type ItemInput = { key: string; source: string; id: string; type: string; title: string; year?: number; rating?: number; poster?: string }
export type NewDraw = {
  title: string
  itemType: string
  sourceLabel: string
  startsAt: number
  endsAt: number
  invitees: User[]
  items: ItemInput[]
}

type Draw = {
  id: string
  title: string
  owner_id: string
  owner_name: string
  item_type: string
  source_label: string
  starts_at: number
  ends_at: number
  ended_at: number | null
  created_at: number
}

export function status(draw: Draw, now = Date.now()) {
  if (draw.ended_at || now >= draw.ends_at) return 'ended'
  return now < draw.starts_at ? 'scheduled' : 'running'
}

function loadDraw(id: string, user: User) {
  const draw = db.prepare('SELECT * FROM draws WHERE id = ?').get(id) as Draw | undefined
  const member = db.prepare('SELECT 1 FROM participants WHERE draw_id = ? AND user_id = ?').get(id, user.id)
  if (!draw || !member) throw new HTTPException(404, { message: 'Auslosung nicht gefunden' })
  return draw
}

function requireRunning(draw: Draw) {
  if (status(draw) !== 'running') throw new HTTPException(409, { message: 'Die Auslosung läuft gerade nicht' })
}

function requireOwner(draw: Draw, user: User) {
  if (draw.owner_id !== user.id) throw new HTTPException(403, { message: 'Nur der Ersteller darf das' })
}

function summary(draw: Draw, user: User) {
  const participants = db
    .prepare(
      `SELECT p.user_id AS id, p.user_name AS name, COUNT(s.item_key) AS swiped
       FROM participants p LEFT JOIN swipes s ON s.draw_id = p.draw_id AND s.user_id = p.user_id
       WHERE p.draw_id = ? GROUP BY p.user_id ORDER BY p.user_name`,
    )
    .all(draw.id)
  const { count } = db.prepare('SELECT COUNT(*) AS count FROM items WHERE draw_id = ?').get(draw.id) as { count: number }
  const posters = db
    .prepare('SELECT poster FROM items WHERE draw_id = ? AND poster IS NOT NULL ORDER BY rating DESC LIMIT 3')
    .all(draw.id)
    .map((row) => row.poster)
  return {
    id: draw.id,
    title: draw.title,
    owner: { id: draw.owner_id, name: draw.owner_name },
    isOwner: draw.owner_id === user.id,
    itemType: draw.item_type,
    sourceLabel: draw.source_label,
    startsAt: draw.starts_at,
    endsAt: draw.ended_at ?? draw.ends_at,
    status: status(draw),
    itemCount: count,
    posters,
    participants,
  }
}

export function listDraws(user: User) {
  const draws = db
    .prepare('SELECT d.* FROM draws d JOIN participants p ON p.draw_id = d.id WHERE p.user_id = ? ORDER BY d.starts_at DESC')
    .all(user.id) as Draw[]
  return draws.map((draw) => summary(draw, user))
}

export function createDraw(user: User, input: NewDraw) {
  if (!input.title?.trim()) throw new HTTPException(400, { message: 'Titel fehlt' })
  if (!(input.endsAt > input.startsAt)) throw new HTTPException(400, { message: 'Das Ende muss nach dem Start liegen' })
  if (!input.items?.length) throw new HTTPException(400, { message: 'Keine Titel ausgewählt' })

  const id = randomUUID()
  const people = [user, ...(input.invitees ?? []).filter((p) => p.id !== user.id)]
  transaction(() => {
    db.prepare('INSERT INTO draws VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)').run(
      id, input.title.trim(), user.id, user.name, input.itemType, input.sourceLabel, input.startsAt, input.endsAt, Date.now(),
    )
    const addPerson = db.prepare('INSERT OR IGNORE INTO participants VALUES (?, ?, ?)')
    for (const p of people) addPerson.run(id, p.id, p.name)
    const addItem = db.prepare('INSERT OR IGNORE INTO items VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    for (const i of input.items) addItem.run(id, i.key, i.source, i.id, i.type, i.title, i.year ?? null, i.rating ?? null, i.poster ?? null)
  })
  return summary(loadDraw(id, user), user)
}

export function getDraw(id: string, user: User) {
  const draw = loadDraw(id, user)
  const items = db
    .prepare('SELECT item_key AS key, source, item_id AS id, type, title, year, rating, poster FROM items WHERE draw_id = ?')
    .all(draw.id)
  const mine = db.prepare('SELECT item_key, liked FROM swipes WHERE draw_id = ? AND user_id = ?').all(draw.id, user.id)
  // Votes stay hidden while the draw is running so nobody gets influenced.
  const results =
    status(draw) === 'ended'
      ? (db
          .prepare('SELECT item_key AS key, SUM(liked) AS likes, COUNT(*) AS votes FROM swipes WHERE draw_id = ? GROUP BY item_key')
          .all(draw.id) as { key: string; likes: number; votes: number }[])
      : null
  return {
    ...summary(draw, user),
    items: items as ItemInput[],
    mySwipes: Object.fromEntries(mine.map((s) => [s.item_key, s.liked === 1])) as Record<string, boolean>,
    results,
  }
}

export function swipe(id: string, user: User, key: string, like: boolean | null) {
  const draw = loadDraw(id, user)
  requireRunning(draw)
  if (like === null) db.prepare('DELETE FROM swipes WHERE draw_id = ? AND user_id = ? AND item_key = ?').run(draw.id, user.id, key)
  else db.prepare('INSERT OR REPLACE INTO swipes VALUES (?, ?, ?, ?, ?)').run(draw.id, user.id, key, like ? 1 : 0, Date.now())
}

/** A scheduled draw starts right away. */
export function startDraw(id: string, user: User) {
  const draw = loadDraw(id, user)
  requireOwner(draw, user)
  if (status(draw) !== 'scheduled') throw new HTTPException(409, { message: 'Die Auslosung läuft schon oder ist vorbei' })
  db.prepare('UPDATE draws SET starts_at = ? WHERE id = ?').run(Date.now(), draw.id)
  return summary(loadDraw(id, user), user)
}

export function endDraw(id: string, user: User) {
  const draw = loadDraw(id, user)
  requireOwner(draw, user)
  if (status(draw) !== 'ended') db.prepare('UPDATE draws SET ended_at = ? WHERE id = ?').run(Date.now(), draw.id)
}

export function deleteDraw(id: string, user: User) {
  const draw = loadDraw(id, user)
  requireOwner(draw, user)
  db.prepare('DELETE FROM draws WHERE id = ?').run(draw.id)
}

/** Likes and votes per title over all finished draws of the user. */
export function drawStats(user: User) {
  return db
    .prepare(
      `SELECT i.item_key AS key, MAX(i.source) AS source, MAX(i.item_id) AS id, MAX(i.type) AS type, MAX(i.title) AS title,
              MAX(i.year) AS year, MAX(i.rating) AS rating, MAX(i.poster) AS poster,
              SUM(s.liked) AS likes, COUNT(s.liked) AS votes, COUNT(DISTINCT i.draw_id) AS draws
       FROM items i
       JOIN participants p ON p.draw_id = i.draw_id AND p.user_id = ?
       JOIN draws d ON d.id = i.draw_id AND (d.ended_at IS NOT NULL OR d.ends_at <= ?)
       LEFT JOIN swipes s ON s.draw_id = i.draw_id AND s.item_key = i.item_key
       GROUP BY i.item_key HAVING votes > 0`,
    )
    .all(user.id, Date.now()) as { key: string; id: string; source: string; type: string; title: string; year: number | null; likes: number; votes: number; draws: number }[]
}

/** A Jellyfin poster address the devices can load, taken from earlier draws; for titles added through MCP. */
export function knownJellyfinBase() {
  const row = db.prepare("SELECT poster FROM items WHERE source = 'jellyfin' AND poster LIKE '%/Items/%' LIMIT 1").get() as { poster: string } | undefined
  return row ? row.poster.slice(0, row.poster.indexOf('/Items/')) : undefined
}
