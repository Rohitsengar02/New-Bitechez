import Database from 'better-sqlite3-multiple-ciphers'
import { app, safeStorage } from 'electron'
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { hostname } from 'node:os'

// Local, encrypted, crash-safe store for the terminal.
// - AES-256 (SQLCipher) with a random key, itself encrypted by the OS keychain via safeStorage
// - WAL mode so a power cut mid-bill never corrupts the file
// - kv: app state snapshots, outbox: changes waiting for cloud sync, audit: hash-chained log

type DB = InstanceType<typeof Database>
let db: DB | null = null
const device = hostname()

function loadKey(dir: string): string {
  const file = join(dir, 'bitechez.key')
  if (existsSync(file)) {
    const raw = readFileSync(file)
    return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : raw.toString('utf8')
  }
  const key = randomBytes(32).toString('hex')
  writeFileSync(file, safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(key) : Buffer.from(key, 'utf8'), { mode: 0o600 })
  return key
}

export function openDb(): DB {
  if (db) return db
  const dir = app.getPath('userData')
  db = new Database(join(dir, 'bitechez.db'))
  db.pragma(`cipher='sqlcipher'`)
  db.pragma(`legacy=4`)
  db.pragma(`key='${loadKey(dir)}'`)
  db.pragma('journal_mode = WAL')
  db.pragma('synchronous = NORMAL')
  db.exec(`
    CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, payload TEXT NOT NULL, created_at INTEGER NOT NULL, synced_at INTEGER, retries INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, staff TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL, device TEXT NOT NULL, prev_hash TEXT NOT NULL, hash TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS outbox_pending ON outbox(synced_at) WHERE synced_at IS NULL;
  `)
  return db
}

export const kvGet = (key: string): string | null => (openDb().prepare('SELECT value FROM kv WHERE key = ?').get(key) as { value: string } | undefined)?.value ?? null

export function kvSet(key: string, value: string) {
  const d = openDb()
  d.transaction(() => {
    d.prepare('INSERT INTO kv(key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at').run(key, value, Date.now())
  })()
}

export const kvDel = (key: string) => openDb().prepare('DELETE FROM kv WHERE key = ?').run(key)

export function outboxAdd(kind: string, payload: unknown) {
  openDb().prepare('INSERT INTO outbox(kind, payload, created_at) VALUES (?, ?, ?)').run(kind, JSON.stringify(payload), Date.now())
}

export const outboxPending = () => (openDb().prepare('SELECT COUNT(*) AS n FROM outbox WHERE synced_at IS NULL').get() as { n: number }).n

export function auditAppend(staff: string, action: string, detail: string) {
  const d = openDb()
  const prev = (d.prepare('SELECT hash FROM audit ORDER BY id DESC LIMIT 1').get() as { hash: string } | undefined)?.hash ?? 'GENESIS'
  const ts = Date.now()
  const hash = createHash('sha256').update(`${prev}|${ts}|${staff}|${action}|${detail}|${device}`).digest('hex')
  d.prepare('INSERT INTO audit(ts, staff, action, detail, device, prev_hash, hash) VALUES (?, ?, ?, ?, ?, ?, ?)').run(ts, staff, action, detail, device, prev, hash)
  return { ts, hash }
}

/** Recomputes the chain; returns the id of the first tampered row, or null when intact. */
export function auditVerify(): number | null {
  const rows = openDb().prepare('SELECT * FROM audit ORDER BY id').all() as { id: number; ts: number; staff: string; action: string; detail: string; device: string; prev_hash: string; hash: string }[]
  let prev = 'GENESIS'
  for (const r of rows) {
    const h = createHash('sha256').update(`${prev}|${r.ts}|${r.staff}|${r.action}|${r.detail}|${r.device}`).digest('hex')
    if (r.prev_hash !== prev || r.hash !== h) return r.id
    prev = r.hash
  }
  return null
}

/**
 * Writes a consistent, still-encrypted copy of the database (same key) to `file`.
 * VACUUM INTO is safe while the app is running and leaves no WAL behind.
 */
export function backupTo(file: string) {
  const d = openDb()
  d.pragma('wal_checkpoint(TRUNCATE)')
  d.prepare('VACUUM INTO ?').run(file)
}

export const dbPath = () => join(app.getPath('userData'), 'bitechez.db')
