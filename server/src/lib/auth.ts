import type { FastifyRequest } from 'fastify'
import { q, one } from '../db.js'
import { redis, keys } from '../redis.js'
import { config } from '../config.js'
import { newToken, sha256 } from './security.js'
import { unauthorized, forbidden } from './http.js'

export type Session = { id: string; kind: 'user' | 'admin' | 'field'; subjectId: string; expiresAt: number }
export type UserCtx = { id: string; name: string; email: string; mobile: string; role: 'owner' | 'manager'; restaurantId: string; status: string }
export type AdminCtx = { id: string; name: string; email: string; role: 'owner' | 'manager' | 'support' | 'viewer'; status: string }

export async function createSession(kind: 'user' | 'admin' | 'field', subjectId: string, req: FastifyRequest) {
  const token = newToken()
  const id = sha256(token)
  const ms = kind === 'admin' ? config.adminSessionHours * 3600_000 : config.sessionDays * 86400_000
  const expiresAt = new Date(Date.now() + ms)
  await q('INSERT INTO sessions (id, kind, subject_id, ip, user_agent, expires_at) VALUES ($1,$2,$3,$4,$5,$6)', [id, kind, subjectId, req.ip, String(req.headers['user-agent'] ?? '').slice(0, 300), expiresAt])
  return { token, expiresAt: expiresAt.getTime() }
}

export async function loadSession(token: string): Promise<Session | null> {
  const id = sha256(token)
  try {
    const hit = await redis.get(keys.session(id))
    if (hit === 'none') return null
    if (hit) {
      const s = JSON.parse(hit) as Session
      return s.expiresAt > Date.now() ? s : null
    }
  } catch {
    /* fall through to the database */
  }
  const row = await one<{ id: string; kind: Session['kind']; subject_id: string; expires_at: Date }>('SELECT id, kind, subject_id, expires_at FROM sessions WHERE id = $1', [id])
  const s = row && row.expires_at.getTime() > Date.now() ? { id: row.id, kind: row.kind, subjectId: row.subject_id, expiresAt: row.expires_at.getTime() } : null
  try {
    await redis.set(keys.session(id), s ? JSON.stringify(s) : 'none', 'EX', 300)
  } catch {
    /* ignore */
  }
  if (s) void q('UPDATE sessions SET last_seen = now() WHERE id = $1', [id]).catch(() => {})
  return s
}

export async function endSession(token: string) {
  const id = sha256(token)
  await q('DELETE FROM sessions WHERE id = $1', [id])
  await redis.del(keys.session(id)).catch(() => {})
}

/** Signs out every device of a user or admin (after a password reset, disable or suspension). */
export async function endAllSessions(subjectId: string) {
  const rows = await q<{ id: string }>('DELETE FROM sessions WHERE subject_id = $1 RETURNING id', [subjectId])
  if (rows.length) await redis.del(...rows.map((r) => keys.session(r.id))).catch(() => {})
}

const bearer = (req: FastifyRequest) => {
  const h = req.headers.authorization ?? ''
  return h.startsWith('Bearer ') ? h.slice(7).trim() : ''
}

export async function requireUser(req: FastifyRequest): Promise<UserCtx> {
  const t = bearer(req)
  if (!t) throw unauthorized()
  const s = await loadSession(t)
  if (!s || s.kind !== 'user') throw unauthorized()
  const u = await one<{ id: string; name: string; email: string; mobile: string; role: 'owner' | 'manager'; restaurant_id: string; status: string }>(
    'SELECT id, name, email, mobile, role, restaurant_id, status FROM users WHERE id = $1',
    [s.subjectId]
  )
  if (!u) throw unauthorized()
  if (u.status !== 'active') throw forbidden('This login has been disabled. Contact BiteChez support.', 'user_disabled')
  return { id: u.id, name: u.name, email: u.email, mobile: u.mobile, role: u.role, restaurantId: u.restaurant_id, status: u.status }
}

export async function requireAdmin(req: FastifyRequest, minRole: AdminCtx['role'] = 'viewer'): Promise<AdminCtx> {
  const t = bearer(req)
  if (!t) throw unauthorized()
  const s = await loadSession(t)
  if (!s || s.kind !== 'admin') throw unauthorized()
  const a = await one<AdminCtx>('SELECT id, name, email, role, status FROM admins WHERE id = $1', [s.subjectId])
  if (!a || a.status !== 'active') throw unauthorized()
  const rank = { viewer: 0, support: 1, manager: 2, owner: 3 }
  if (rank[a.role] < rank[minRole]) throw forbidden(`This needs the ${minRole} admin role`)
  return a
}

export const tokenOf = bearer
