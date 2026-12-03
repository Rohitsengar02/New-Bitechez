import { redis } from '../redis.js'

// Live positions and today's route for each Field member. They live in the cache (Valkey), never in the
// database: a route is kept until the end of the next day and then disappears by itself.

export type LivePos = { lat: number; lng: number; acc: number | null; at: number; speed?: number | null; battery?: number | null }
export type TrailPoint = { lat: number; lng: number; acc: number | null; at: number }

const LIVE = 'field:live'
const trailKey = (agentId: string, day: string) => `field:trail:${day}:${agentId}`
const KEEP_SEC = 40 * 3600

/** Today's date in India (YYYY-MM-DD). */
export const todayIST = (t = Date.now()) => new Date(t + 5.5 * 3600_000).toISOString().slice(0, 10)

export const metres = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const R = 6371000, r = Math.PI / 180
  const x = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(x))
}

/** Saves the newest position, and adds it to today's route when the person moved (or every two minutes). */
export async function recordPing(agentId: string, p: Omit<LivePos, 'at'> & { at?: number }) {
  const now = Date.now()
  const pos: LivePos = { lat: p.lat, lng: p.lng, acc: p.acc ?? null, at: now, speed: p.speed ?? null, battery: p.battery ?? null }
  let prev: (LivePos & { tAt?: number; tLat?: number; tLng?: number }) | null = null
  try {
    const raw = await redis.hget(LIVE, agentId)
    prev = raw ? JSON.parse(raw) : null
  } catch {
    /* cache down */
  }
  const lastT = prev?.tAt ? { lat: prev.tLat!, lng: prev.tLng!, at: prev.tAt } : null
  const moved = !lastT || metres(lastT, pos) > 25
  const stale = !lastT || now - lastT.at > 120_000
  const good = (pos.acc ?? 0) < 150
  const add = good && (moved || stale)
  // A position from a visit or the day start has no battery reading: keep the last one.
  if (pos.battery == null && prev?.battery != null) pos.battery = prev.battery
  const stored = { ...pos, tAt: add ? now : lastT?.at, tLat: add ? pos.lat : lastT?.lat, tLng: add ? pos.lng : lastT?.lng }
  try {
    const m = redis.multi().hset(LIVE, agentId, JSON.stringify(stored))
    if (add) {
      const k = trailKey(agentId, todayIST(now))
      m.rpush(k, `${pos.lat.toFixed(6)},${pos.lng.toFixed(6)},${pos.acc == null ? '' : Math.round(pos.acc)},${Math.round(now / 1000)}`).expire(k, KEEP_SEC)
    }
    await m.exec()
  } catch {
    /* cache down: the next ping tries again */
  }
  return { added: add }
}

/** Newest position of every member seen in the last 24 hours. */
export async function liveAll(): Promise<Map<string, LivePos>> {
  const out = new Map<string, LivePos>()
  try {
    const all = await redis.hgetall(LIVE)
    const old: string[] = []
    for (const [id, raw] of Object.entries(all)) {
      const p = JSON.parse(raw) as LivePos
      if (Date.now() - p.at > 24 * 3600_000) old.push(id)
      else out.set(id, { lat: p.lat, lng: p.lng, acc: p.acc, at: p.at, speed: p.speed ?? null, battery: p.battery ?? null })
    }
    if (old.length) await redis.hdel(LIVE, ...old)
  } catch {
    /* cache down */
  }
  return out
}

export async function liveOf(agentId: string): Promise<LivePos | null> {
  try {
    const raw = await redis.hget(LIVE, agentId)
    if (!raw) return null
    const p = JSON.parse(raw) as LivePos
    return Date.now() - p.at > 24 * 3600_000 ? null : { lat: p.lat, lng: p.lng, acc: p.acc, at: p.at, speed: p.speed ?? null, battery: p.battery ?? null }
  } catch {
    return null
  }
}

/** A member's route on one day (only today and yesterday are kept). */
export async function trailOf(agentId: string, day = todayIST()): Promise<TrailPoint[]> {
  try {
    const rows = await redis.lrange(trailKey(agentId, day), 0, -1)
    return rows.map((r) => {
      const [lat, lng, acc, at] = r.split(',')
      return { lat: Number(lat), lng: Number(lng), acc: acc ? Number(acc) : null, at: Number(at) * 1000 }
    })
  } catch {
    return []
  }
}

/** Distance along a route in km. Jumps that would need more than 150 km/h (bad GPS fixes) are skipped. */
export function routeKm(pts: TrailPoint[]) {
  let m = 0
  let last: TrailPoint | null = null
  let skipped = 0
  for (const p of pts) {
    if (last) {
      const d = metres(last, p)
      const sec = Math.max(1, (p.at - last.at) / 1000)
      // One wild fix is ignored; when the next ones agree, the person really is there (a gap in data): carry on from there.
      if (d / sec > 42 && skipped < 1) {
        skipped++
        continue
      }
      if (d / sec <= 42) m += d
      skipped = 0
    }
    last = p
  }
  return Math.round(m / 100) / 10
}

/** Fewer points for drawing (keeps the shape): at most `max` points. */
export function thin(pts: TrailPoint[], max = 400) {
  if (pts.length <= max) return pts
  const step = pts.length / max
  const out: TrailPoint[] = []
  for (let i = 0; i < max; i++) out.push(pts[Math.floor(i * step)])
  out.push(pts[pts.length - 1])
  return out
}

export const ONLINE_MS = 10 * 60_000
