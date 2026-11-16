import { q, one } from '../db.js'

// Small named settings in platform_settings, cached for a few seconds because some are read on every request.
const cache = new Map<string, { at: number; v: unknown }>()
const TTL = 5000

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const c = cache.get(key)
  if (c && Date.now() - c.at < TTL) return c.v as T
  const row = await one<{ value: T }>('SELECT value FROM platform_settings WHERE key = $1', [key])
  const v = row ? ({ ...(fallback as object), ...(row.value as object) } as T) : fallback
  cache.set(key, { at: Date.now(), v })
  return v
}

export async function putSetting<T>(key: string, value: T) {
  await q('INSERT INTO platform_settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value', [key, JSON.stringify(value)])
  cache.delete(key)
}
