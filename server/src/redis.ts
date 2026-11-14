import { Redis } from 'ioredis'
import { config } from './config.js'

// Valkey (the open-source Redis fork) or Redis: same protocol.
export const redis = new Redis(config.redisUrl, {
  maxRetriesPerRequest: 3,
  enableReadyCheck: true,
  lazyConnect: false
})
redis.on('error', (e) => console.error('[cache] error', e.message))

/** Read-through cache. A cache outage never breaks a request: we fall back to the loader. */
export async function cached<T>(key: string, ttlSec: number, load: () => Promise<T>): Promise<T> {
  try {
    const hit = await redis.get(key)
    if (hit !== null) return JSON.parse(hit) as T
  } catch {
    /* cache down: load directly */
  }
  const v = await load()
  try {
    await redis.set(key, JSON.stringify(v), 'EX', ttlSec)
  } catch {
    /* ignore */
  }
  return v
}

export async function bust(...keys: string[]) {
  try {
    if (keys.length) await redis.del(...keys)
  } catch {
    /* ignore */
  }
}

/** Fixed-window rate limit. Returns true when the call is allowed. */
export async function allow(key: string, limit: number, windowSec: number): Promise<boolean> {
  try {
    const k = `rl:${key}`
    const n = await redis.incr(k)
    if (n === 1) await redis.expire(k, windowSec)
    return n <= limit
  } catch {
    return true
  }
}

export const keys = {
  plans: 'c:plans',
  settings: 'c:settings',
  session: (id: string) => `c:sess:${id}`,
  restaurant: (id: string) => `c:rest:${id}`,
  waUsed: (owner: string, ym: string) => `wa:used:${owner}:${ym}`,
  otp: (purpose: string, mobile: string) => `otp:${purpose}:${mobile}`,
  otpToken: (t: string) => `otpt:${t}`
}
