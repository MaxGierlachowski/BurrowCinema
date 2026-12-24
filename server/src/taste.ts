import type { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { db } from './db.ts'
import type { User } from './draws.ts'

// Swipen in the apps: every answer of a user and the text the model wrote about their taste. The model itself is
// called by the app, the server only remembers.
const ANSWERS = ['like', 'nope', 'good', 'bad', 'seen', 'later']
const KEY = /^(movie|tv):\d+$/

type Row = { key: string; title: string; year: number | null; poster: string | null; genres: string; answer: string; at: number }
type NewSwipe = { title: string; year?: number; poster?: string; genres?: number[]; answer: string }

const upsertSwipe = db.prepare(`
  INSERT INTO taste_swipes (user_id, title_key, title, year, poster, genres, answer, swiped_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT (user_id, title_key) DO UPDATE SET answer = excluded.answer, swiped_at = excluded.swiped_at`)
const selectSwipes = db.prepare(`
  SELECT title_key AS key, title, year, poster, genres, answer, swiped_at AS at
  FROM taste_swipes WHERE user_id = ? ORDER BY swiped_at DESC`)
const deleteSwipe = db.prepare('DELETE FROM taste_swipes WHERE user_id = ? AND title_key = ?')
const deleteSwipes = db.prepare('DELETE FROM taste_swipes WHERE user_id = ?')
const upsertText = db.prepare(`
  INSERT INTO taste_texts (user_id, text, swipes) VALUES (?, ?, ?)
  ON CONFLICT (user_id) DO UPDATE SET text = excluded.text, swipes = excluded.swipes`)
const selectText = db.prepare('SELECT text, swipes FROM taste_texts WHERE user_id = ?')
const deleteText = db.prepare('DELETE FROM taste_texts WHERE user_id = ?')

function getTaste(user: User) {
  const swipes = (selectSwipes.all(user.id) as Row[]).map((row) => ({
    ...row,
    year: row.year ?? undefined,
    poster: row.poster ?? undefined,
    genres: JSON.parse(row.genres) as number[],
  }))
  const saved = selectText.get(user.id) as { text: string; swipes: number } | undefined
  return { swipes, text: saved?.text ?? '', textSwipes: saved?.swipes ?? 0 }
}

function saveSwipe(user: User, key: string, swipe: NewSwipe) {
  if (!KEY.test(key) || !ANSWERS.includes(swipe.answer) || !swipe.title) throw new HTTPException(400, { message: 'Ungültige Antwort' })
  const genres = JSON.stringify((swipe.genres ?? []).map(Number).filter(Number.isInteger))
  upsertSwipe.run(user.id, key, String(swipe.title), swipe.year ?? null, swipe.poster ?? null, genres, swipe.answer, Date.now())
}

export function mountTaste(app: Hono<{ Variables: { user: User } }>) {
  app.get('/api/taste', (c) => c.json(getTaste(c.get('user'))))
  app.put('/api/taste/swipes/:key', async (c) => {
    saveSwipe(c.get('user'), c.req.param('key'), await c.req.json<NewSwipe>())
    return c.body(null, 204)
  })
  app.delete('/api/taste/swipes/:key', (c) => {
    deleteSwipe.run(c.get('user').id, c.req.param('key'))
    return c.body(null, 204)
  })
  app.put('/api/taste/text', async (c) => {
    const { text, textSwipes } = await c.req.json<{ text: string; textSwipes: number }>()
    upsertText.run(c.get('user').id, String(text ?? '').slice(0, 4000), Number(textSwipes) || 0)
    return c.body(null, 204)
  })
  app.delete('/api/taste', (c) => {
    deleteSwipes.run(c.get('user').id)
    deleteText.run(c.get('user').id)
    return c.body(null, 204)
  })
}
