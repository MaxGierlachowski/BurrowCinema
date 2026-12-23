import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const dir = process.env.DATA_DIR ?? './data'
mkdirSync(dir, { recursive: true })

export const db = new DatabaseSync(join(dir, 'burrowcinema.db'))

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS draws (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    owner_id TEXT NOT NULL,
    owner_name TEXT NOT NULL,
    item_type TEXT NOT NULL,
    source_label TEXT NOT NULL,
    starts_at INTEGER NOT NULL,
    ends_at INTEGER NOT NULL,
    ended_at INTEGER,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS participants (
    draw_id TEXT NOT NULL REFERENCES draws(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL,
    user_name TEXT NOT NULL,
    PRIMARY KEY (draw_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS items (
    draw_id TEXT NOT NULL REFERENCES draws(id) ON DELETE CASCADE,
    item_key TEXT NOT NULL,
    source TEXT NOT NULL,
    item_id TEXT NOT NULL,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    year INTEGER,
    rating REAL,
    poster TEXT,
    PRIMARY KEY (draw_id, item_key)
  );

  CREATE TABLE IF NOT EXISTS swipes (
    draw_id TEXT NOT NULL REFERENCES draws(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL,
    item_key TEXT NOT NULL,
    liked INTEGER NOT NULL,
    swiped_at INTEGER NOT NULL,
    PRIMARY KEY (draw_id, user_id, item_key)
  );

  CREATE INDEX IF NOT EXISTS participants_by_user ON participants (user_id);

  -- Shared folders. Personal folders stay in the Jellyfin display preferences of their user.
  CREATE TABLE IF NOT EXISTS folders (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    owner_id TEXT NOT NULL,
    owner_name TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS folder_members (
    folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL,
    user_name TEXT NOT NULL,
    PRIMARY KEY (folder_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS folder_items (
    folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
    item_key TEXT NOT NULL,
    source TEXT NOT NULL,
    item_id TEXT NOT NULL,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    year INTEGER,
    rating REAL,
    poster TEXT,
    added_at INTEGER NOT NULL,
    PRIMARY KEY (folder_id, item_key)
  );

  CREATE INDEX IF NOT EXISTS folder_members_by_user ON folder_members (user_id);

  -- Swipen: what a user said about each suggested title (key such as movie:603), and the model's text about their taste.
  CREATE TABLE IF NOT EXISTS taste_swipes (
    user_id TEXT NOT NULL,
    title_key TEXT NOT NULL,
    title TEXT NOT NULL,
    year INTEGER,
    poster TEXT,
    genres TEXT NOT NULL,
    answer TEXT NOT NULL,
    swiped_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, title_key)
  );

  CREATE TABLE IF NOT EXISTS taste_texts (
    user_id TEXT PRIMARY KEY,
    text TEXT NOT NULL,
    swipes INTEGER NOT NULL
  );

  -- MCP over OAuth: registered clients (e.g. Claude) and issued tokens. Tokens are stored as SHA-256 hashes only;
  -- the Jellyfin token of the login is kept so the tools can act as that user.
  CREATE TABLE IF NOT EXISTS oauth_clients (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    redirect_uris TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS oauth_tokens (
    hash TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    client_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    user_name TEXT NOT NULL,
    jellyfin_token TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS oauth_tokens_by_expiry ON oauth_tokens (expires_at);
`)

export function transaction(run: () => void) {
  db.exec('BEGIN')
  try {
    run()
    db.exec('COMMIT')
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
}
