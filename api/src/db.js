const Database = require('better-sqlite3')
const path     = require('path')

/*
 * better-sqlite3 is synchronous — no callbacks, no promises.
 * For a management API with low traffic this is perfect.
 * Every query is a prepared statement (prevents SQL injection).
 */
const db = new Database(process.env.DB_PATH || './kage.db')

db.pragma('journal_mode = WAL')  /* write-ahead log: faster concurrent reads */
db.pragma('foreign_keys = ON')

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id                 INTEGER PRIMARY KEY AUTOINCREMENT,
    email              TEXT    UNIQUE NOT NULL,
    password           TEXT    NOT NULL,
    plan               TEXT    NOT NULL DEFAULT 'free',
    stripe_customer_id TEXT,
    created_at         TEXT    DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS api_keys (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id      INTEGER NOT NULL,
    key          TEXT    UNIQUE NOT NULL,
    name         TEXT    NOT NULL DEFAULT 'My Key',
    rate_limit   INTEGER NOT NULL DEFAULT 100,
    active       INTEGER NOT NULL DEFAULT 1,
    created_at   TEXT    DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id)
  );
`)

/* safe migrations — silent if column already exists */
try { db.exec(`ALTER TABLE users ADD COLUMN plan TEXT NOT NULL DEFAULT 'free'`) } catch {}
try { db.exec(`ALTER TABLE users ADD COLUMN stripe_customer_id TEXT`) } catch {}

module.exports = db
