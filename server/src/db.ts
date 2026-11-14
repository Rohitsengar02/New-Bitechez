import pg from 'pg'
import { readdirSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { config } from './config.js'

// bigint (count, sum) as JS numbers: our counts and rupee totals fit comfortably.
pg.types.setTypeParser(20, (v) => Number(v))
pg.types.setTypeParser(1700, (v) => Number(v))

export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  ssl: config.databaseSsl ? { rejectUnauthorized: false } : undefined,
  max: 20,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000
})

pool.on('error', (e) => console.error('[db] idle client error', e.message))

export type Q = Pick<pg.PoolClient, 'query'>

export async function q<T extends pg.QueryResultRow = Record<string, any>>(text: string, params: unknown[] = [], c: Q = pool): Promise<T[]> {
  const r = await c.query<T>(text, params)
  return r.rows
}

export async function one<T extends pg.QueryResultRow = Record<string, any>>(text: string, params: unknown[] = [], c: Q = pool): Promise<T | undefined> {
  return (await q<T>(text, params, c))[0]
}

export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect()
  try {
    await c.query('BEGIN')
    const out = await fn(c)
    await c.query('COMMIT')
    return out
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {})
    throw e
  } finally {
    c.release()
  }
}

/** Applies every SQL file in migrations/ once, in name order, under an advisory lock so two servers never race. */
export async function migrate() {
  const dir = join(dirname(fileURLToPath(import.meta.url)), 'migrations')
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
  const c = await pool.connect()
  try {
    await c.query('SELECT pg_advisory_lock(727274)')
    await c.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())')
    const done = new Set((await c.query<{ name: string }>('SELECT name FROM schema_migrations')).rows.map((r) => r.name))
    for (const f of files) {
      if (done.has(f)) continue
      const sql = readFileSync(join(dir, f), 'utf8')
      await c.query('BEGIN')
      try {
        await c.query(sql)
        await c.query('INSERT INTO schema_migrations (name) VALUES ($1)', [f])
        await c.query('COMMIT')
        console.log(`[db] applied ${f}`)
      } catch (e) {
        await c.query('ROLLBACK')
        throw new Error(`Migration ${f} failed: ${(e as Error).message}`)
      }
    }
  } finally {
    await c.query('SELECT pg_advisory_unlock(727274)').catch(() => {})
    c.release()
  }
}
