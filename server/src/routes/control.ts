import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { q, one } from '../db.js'
import { redis, keys } from '../redis.js'
import { parse, bad, notFound, forbidden, HttpError } from '../lib/http.js'
import { requireAdmin, endAllSessions, type AdminCtx } from '../lib/auth.js'
import { audit } from '../lib/platform.js'
import { getSetting, putSetting } from '../lib/kv.js'
import { enqueueWa, getWa, PLATFORM } from '../lib/wa.js'
import { downloadLinks } from './support.js'

// Maintenance mode, the Security Center and the emergency kill switch.
// Maintenance never stops a counter that is already billing: it blocks new sign-ins, guest QR
// ordering and the website, and shows a banner to signed-in counters, which keep billing offline-first.

export type Maintenance = {
  global: boolean; website: boolean; pos: boolean; mobile: boolean
  restaurants: string[]; outlets: string[]
  title: string; message: string; reason: string
  startsAt: string | null; endsAt: string | null
  emergency: boolean; allowAdmins: boolean; updatedBy?: string; updatedAt?: string
}
export const maintenanceDefaults: Maintenance = {
  global: false, website: false, pos: false, mobile: false, restaurants: [], outlets: [],
  title: "We'll be back soon!", message: 'BiteChez POS is undergoing scheduled maintenance. We are working to improve your experience.', reason: 'Scheduled maintenance',
  startsAt: null, endsAt: null, emergency: false, allowAdmins: true
}
export type Security = {
  maxFailed: number; lockMinutes: number
  announcement: { on: boolean; level: 'info' | 'warning' | 'critical'; text: string }
  kill: { on: boolean; reason: string; at: string | null; by: string | null }
}
export const securityDefaults: Security = { maxFailed: 5, lockMinutes: 15, announcement: { on: false, level: 'warning', text: '' }, kill: { on: false, reason: '', at: null, by: null } }

const now = () => Date.now()
/** The maintenance window is live: switched on and inside its start/end times (an emergency ignores the times). */
export function windowLive(m: Maintenance) {
  if (m.emergency) return true
  if (m.startsAt && new Date(m.startsAt).getTime() > now()) return false
  if (m.endsAt && new Date(m.endsAt).getTime() <= now()) return false
  return true
}
export async function maintenanceFor(restaurantId?: string | null, outletId?: string | null) {
  const m = await getSetting('maintenance', maintenanceDefaults)
  const live = windowLive(m)
  const any = m.global || m.website || m.pos || m.mobile || m.restaurants.length > 0 || m.outlets.length > 0 || m.emergency
  const mine = (!!restaurantId && m.restaurants.includes(restaurantId)) || (!!outletId && m.outlets.includes(outletId))
  const scope = {
    website: live && (m.global || m.emergency || m.website),
    pos: live && (m.global || m.emergency || m.pos || mine),
    mobile: live && (m.global || m.emergency || m.mobile || mine),
    qr: live && (m.global || m.emergency || mine)
  }
  return {
    active: scope.website || scope.pos || scope.mobile || scope.qr,
    scope,
    upcoming: any && !live && m.startsAt && new Date(m.startsAt).getTime() > now() ? m.startsAt : null,
    title: m.title, message: m.message, reason: m.reason, endsAt: m.endsAt, startsAt: m.startsAt, emergency: m.emergency
  }
}

/** Throws when maintenance blocks new sign-ins for this restaurant. Used by the login routes. */
export async function assertCanSignIn(restaurantId: string, outletId?: string | null) {
  const m = await maintenanceFor(restaurantId, outletId)
  if (m.scope.pos) throw new HttpError(503, 'maintenance', `${m.title} ${m.message}${m.endsAt ? ` Expected back by ${new Date(m.endsAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' })}.` : ''}`)
}

// ------------------------------------------------------------------ login protection
export async function loginEvent(e: { kind: 'user' | 'admin'; who: string; subjectId?: string | null; restaurantId?: string | null; ok: boolean; reason?: string; req: FastifyRequest }) {
  await q('INSERT INTO login_events (kind, who, subject_id, restaurant_id, ip, user_agent, ok, reason) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', [
    e.kind, e.who.slice(0, 160), e.subjectId ?? null, e.restaurantId ?? null, e.req.ip, String(e.req.headers['user-agent'] ?? '').slice(0, 300), e.ok, e.reason ?? null
  ]).catch(() => {})
}
export async function assertNotLocked(u: { id: string; locked_until?: Date | null; must_reset_password?: boolean }) {
  if (u.locked_until && u.locked_until.getTime() > now()) {
    const mins = Math.ceil((u.locked_until.getTime() - now()) / 60000)
    throw new HttpError(423, 'locked', `Too many wrong passwords. This login is locked for ${mins} more minute${mins === 1 ? '' : 's'}, or reset the password with an OTP.`)
  }
}
export async function failedLogin(userId: string) {
  const s = await getSetting('security', securityDefaults)
  const r = await one<{ failed_logins: number }>('UPDATE users SET failed_logins = failed_logins + 1 WHERE id = $1 RETURNING failed_logins', [userId])
  if (r && r.failed_logins >= s.maxFailed) await q(`UPDATE users SET failed_logins = 0, locked_until = now() + ($2 || ' minutes')::interval WHERE id = $1`, [userId, String(s.lockMinutes)])
}
export async function okLogin(userId: string) {
  await q('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = $1', [userId])
}

// ------------------------------------------------------------------ request guard
let ipCache = { at: 0, list: [] as { ip: string; expires_at: Date | null }[] }
async function blockedIps() {
  if (now() - ipCache.at < 10_000) return ipCache.list
  ipCache = { at: now(), list: await q<{ ip: string; expires_at: Date | null }>('SELECT ip, expires_at FROM blocked_ips') }
  return ipCache.list
}
const ipMatch = (ip: string, rule: string) => (rule.endsWith('*') ? ip.startsWith(rule.slice(0, -1)) : ip === rule)

/** Runs before every API call: blocked IPs, the kill switch and maintenance for sign-ins and guest pages. */
export async function guard(req: FastifyRequest, reply: FastifyReply) {
  const url = req.url
  if (!url.startsWith('/api/') || url.startsWith('/api/health') || url.startsWith('/api/public/status')) return
  const isAdmin = url.startsWith('/api/admin/')
  if (!isAdmin) {
    const list = await blockedIps()
    if (list.some((b) => (!b.expires_at || b.expires_at.getTime() > now()) && ipMatch(req.ip, b.ip))) return reply.code(403).send({ error: 'ip_blocked', message: 'Access from this network is blocked. Contact BiteChez support.' })
  }
  const s = await getSetting('security', securityDefaults)
  if (s.kill.on && !isAdmin) return reply.code(503).send({ error: 'kill_switch', message: s.kill.reason || 'BiteChez is temporarily offline for an emergency. Billing on your counter keeps working offline.' })
  if (isAdmin) return
  const m = await maintenanceFor()
  const signIn = /^\/api\/auth\/(login|login-otp|register|otp\/send)/.test(url)
  if (signIn && m.scope.pos) return reply.code(503).send({ error: 'maintenance', message: `${m.title} ${m.message}` })
  if (url.startsWith('/api/qr/') && m.scope.qr) return reply.code(503).send({ error: 'maintenance', message: `${m.title} ${m.message}` })
}

// ------------------------------------------------------------------ routes
const log = (a: AdminCtx, req: FastifyRequest, action: string, target?: string, detail?: Record<string, unknown>) =>
  audit(null, { actorType: 'admin', actorId: a.id, actorName: a.name, action, target, detail, ip: req.ip })

const MaintBody = z.object({
  global: z.boolean(), website: z.boolean(), pos: z.boolean(), mobile: z.boolean(),
  restaurants: z.array(z.string().uuid()).max(500), outlets: z.array(z.string().uuid()).max(2000),
  title: z.string().trim().min(2).max(120), message: z.string().trim().max(600), reason: z.string().trim().max(200),
  startsAt: z.string().datetime().nullable(), endsAt: z.string().datetime().nullable(), emergency: z.boolean(), allowAdmins: z.boolean()
})

async function dropSessions(where: string, args: unknown[]) {
  const rows = await q<{ id: string }>(`DELETE FROM sessions WHERE ${where} RETURNING id`, args)
  if (rows.length) await redis.del(...rows.map((r) => keys.session(r.id))).catch(() => {})
  return rows.length
}

export default async function controlRoutes(app: FastifyInstance) {
  /** Public: what the website, the POS and guest pages should show. */
  app.get('/api/public/status', async (req) => {
    const f = parse(z.object({ restaurant: z.string().uuid().optional(), outlet: z.string().uuid().optional() }), req.query)
    const [m, s, downloads] = await Promise.all([maintenanceFor(f.restaurant, f.outlet), getSetting('security', securityDefaults), downloadLinks()])
    return { maintenance: m, announcement: s.announcement.on ? s.announcement : null, kill: s.kill.on ? { reason: s.kill.reason } : null, downloads }
  })

  // ---------------------------------------------------------- maintenance
  app.get('/api/admin/maintenance', async (req) => {
    await requireAdmin(req, 'support')
    const m = await getSetting('maintenance', maintenanceDefaults)
    const names = m.restaurants.length ? await q<{ id: string; name: string }>('SELECT id, name FROM restaurants WHERE id = ANY($1)', [m.restaurants]) : []
    const onames = m.outlets.length ? await q<{ id: string; name: string; restaurant: string }>('SELECT o.id, o.name, r.name AS restaurant FROM outlets o JOIN restaurants r ON r.id = o.restaurant_id WHERE o.id = ANY($1)', [m.outlets]) : []
    return { settings: m, live: windowLive(m), status: await maintenanceFor(), restaurants: names, outlets: onames }
  })
  app.put('/api/admin/maintenance', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const b = parse(MaintBody, req.body)
    if (b.startsAt && b.endsAt && new Date(b.endsAt) <= new Date(b.startsAt)) throw bad('The end time must be after the start time')
    await putSetting('maintenance', { ...b, updatedBy: a.name, updatedAt: new Date().toISOString() })
    await log(a, req, 'maintenance.update', undefined, { global: b.global, website: b.website, pos: b.pos, mobile: b.mobile, emergency: b.emergency, restaurants: b.restaurants.length, outlets: b.outlets.length, startsAt: b.startsAt, endsAt: b.endsAt })
    return { ok: true, status: await maintenanceFor() }
  })
  /** Sends the maintenance notice to restaurant owners on WhatsApp (from the BiteChez number). */
  app.post('/api/admin/maintenance/notify', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const m = await getSetting('maintenance', maintenanceDefaults)
    if ((await getWa(PLATFORM))?.status !== 'ready') throw bad('Link the BiteChez WhatsApp number first (WhatsApp page).')
    const scoped = m.restaurants.length && !m.global && !m.pos && !m.emergency
    const owners = await q<{ mobile: string; name: string; rname: string; rid: string }>(
      `SELECT DISTINCT ON (u.restaurant_id) u.mobile, u.name, r.name AS rname, r.id AS rid FROM users u JOIN restaurants r ON r.id = u.restaurant_id
       WHERE u.role = 'owner' AND u.status = 'active' AND r.status IN ('trial','active','past_due') ${scoped ? 'AND r.id = ANY($1)' : ''} ORDER BY u.restaurant_id, u.created_at`,
      scoped ? [m.restaurants] : []
    )
    const when = (d: string | null) => (d ? new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) : '')
    const stamp = Date.now()
    let sent = 0
    for (const o of owners.slice(0, 5000)) {
      const body = `Hi ${o.name.split(' ')[0]}, a note from BiteChez for ${o.rname}.\n\n*${m.title}*\n${m.message}${m.reason ? `\nReason: ${m.reason}` : ''}${m.startsAt ? `\nStarts: ${when(m.startsAt)}` : ''}${m.endsAt ? `\nExpected completion: ${when(m.endsAt)}` : ''}\n\nBilling on your counter keeps working offline and syncs when we are back.`
      await enqueueWa({ owner: PLATFORM, restaurantId: null, to: o.mobile, body, kind: 'maintenance', ref: `mnt:${stamp}:${o.rid}`, sendAfter: new Date(Date.now() + sent * 1500) }).then(() => sent++).catch(() => {})
    }
    await log(a, req, 'maintenance.notify', undefined, { sent })
    return { sent }
  })

  // ---------------------------------------------------------- security center
  app.get('/api/admin/security', async (req) => {
    await requireAdmin(req, 'support')
    const s = await getSetting('security', securityDefaults)
    const [sessions, devices, ips, events, locked, suspicious, stats] = await Promise.all([
      q(`SELECT s.id, s.kind, s.ip, s.user_agent, s.created_at, s.last_seen, COALESCE(u.name, a.name) AS name, COALESCE(u.email, a.email) AS email, r.name AS restaurant, u.role
         FROM sessions s LEFT JOIN users u ON s.kind = 'user' AND u.id = s.subject_id LEFT JOIN admins a ON s.kind = 'admin' AND a.id = s.subject_id
         LEFT JOIN restaurants r ON r.id = u.restaurant_id WHERE s.expires_at > now() ORDER BY s.last_seen DESC LIMIT 200`),
      q(`SELECT d.id, d.name, d.platform, d.app_version, d.ip, d.status, d.first_seen, d.last_seen, r.name AS restaurant, o.name AS outlet
         FROM devices d LEFT JOIN restaurants r ON r.id = d.restaurant_id LEFT JOIN outlets o ON o.id = d.outlet_id ORDER BY d.last_seen DESC LIMIT 200`),
      q('SELECT ip, note, created_by, created_at, expires_at FROM blocked_ips ORDER BY created_at DESC'),
      q('SELECT kind, who, ip, ok, reason, at FROM login_events ORDER BY id DESC LIMIT 100'),
      q(`SELECT u.id, u.name, u.email, u.locked_until, r.name AS restaurant FROM users u JOIN restaurants r ON r.id = u.restaurant_id WHERE u.locked_until > now() OR u.must_reset_password ORDER BY u.locked_until DESC NULLS LAST LIMIT 50`),
      q(`SELECT * FROM (
           SELECT 'Many failed logins' AS kind, who, ip, count(*)::int AS n, max(at) AS at FROM login_events WHERE NOT ok AND at > now() - interval '24 hours' GROUP BY who, ip HAVING count(*) >= 5
           UNION ALL
           SELECT 'Signed in from many networks' AS kind, who, string_agg(DISTINCT ip, ', ') AS ip, count(DISTINCT ip)::int AS n, max(at) AS at FROM login_events WHERE ok AND at > now() - interval '1 hour' GROUP BY who HAVING count(DISTINCT ip) >= 3
           UNION ALL
           SELECT 'New network' AS kind, e.who, e.ip, 1 AS n, e.at FROM login_events e WHERE e.ok AND e.at > now() - interval '24 hours' AND e.subject_id IS NOT NULL
             AND EXISTS (SELECT 1 FROM login_events p WHERE p.subject_id = e.subject_id AND p.ok AND p.at < e.at - interval '1 minute')
             AND NOT EXISTS (SELECT 1 FROM login_events p WHERE p.subject_id = e.subject_id AND p.ok AND p.ip = e.ip AND p.at < e.at - interval '1 minute' AND p.at > now() - interval '30 days')
         ) x ORDER BY at DESC LIMIT 50`),
      one(`SELECT (SELECT count(*)::int FROM sessions WHERE expires_at > now() AND kind = 'user') AS users, (SELECT count(*)::int FROM sessions WHERE expires_at > now() AND kind = 'admin') AS admins,
             (SELECT count(*)::int FROM login_events WHERE NOT ok AND at > now() - interval '24 hours') AS failed24, (SELECT count(*)::int FROM devices WHERE last_seen > now() - interval '1 day') AS devices`)
    ])
    const keysRows = await q(`SELECT 'channel' AS kind, c.platform AS name, r.name AS restaurant, c.outlet_id AS ref, c.updated_at FROM channel_links c JOIN outlets o ON o.id = c.outlet_id JOIN restaurants r ON r.id = o.restaurant_id
      UNION ALL SELECT 'gateway' AS kind, g.provider AS name, r.name AS restaurant, g.restaurant_id::text AS ref, g.updated_at FROM restaurant_gateways g JOIN restaurants r ON r.id = g.restaurant_id ORDER BY 5 DESC NULLS LAST LIMIT 100`).catch(() => [])
    return { settings: s, sessions, devices, ips, events, locked, suspicious, stats, keys: keysRows }
  })

  app.put('/api/admin/security/settings', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const b = parse(z.object({ maxFailed: z.number().int().min(3).max(20), lockMinutes: z.number().int().min(1).max(1440), announcement: z.object({ on: z.boolean(), level: z.enum(['info', 'warning', 'critical']), text: z.string().trim().max(300) }) }), req.body)
    const cur = await getSetting('security', securityDefaults)
    await putSetting('security', { ...cur, ...b })
    await log(a, req, 'security.settings', undefined, { maxFailed: b.maxFailed, lockMinutes: b.lockMinutes, announcement: b.announcement.on })
    return { ok: true }
  })

  app.post('/api/admin/security/logout', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const b = parse(z.object({ scope: z.enum(['session', 'all-users', 'restaurant', 'user', 'all-admins']), id: z.string().max(80).optional() }), req.body)
    let n = 0
    if (b.scope === 'session' && b.id) n = await dropSessions('id = $1', [b.id])
    else if (b.scope === 'all-users') n = await dropSessions("kind = 'user'", [])
    else if (b.scope === 'restaurant' && b.id) n = await dropSessions("kind = 'user' AND subject_id IN (SELECT id FROM users WHERE restaurant_id = $1::uuid)", [b.id])
    else if (b.scope === 'user' && b.id) (await endAllSessions(b.id), (n = 1))
    else if (b.scope === 'all-admins') n = await dropSessions("kind = 'admin' AND subject_id <> $1", [a.id])
    else throw bad('Pick who to sign out')
    await log(a, req, 'security.logout', b.scope, { id: b.id, sessions: n })
    return { ended: n }
  })

  app.post('/api/admin/security/devices/:id', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const { id } = parse(z.object({ id: z.string().max(80) }), req.params)
    const { status } = parse(z.object({ status: z.enum(['active', 'blocked']) }), req.body)
    const d = await one<{ name: string }>('UPDATE devices SET status = $2 WHERE id = $1 RETURNING name', [id, status])
    if (!d) throw notFound('Device not found')
    await log(a, req, status === 'blocked' ? 'device.block' : 'device.unblock', d.name || id)
    return { ok: true }
  })

  app.post('/api/admin/security/ips', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const b = parse(z.object({ ip: z.string().trim().regex(/^[0-9a-fA-F:.]+\*?$/, 'Enter an IP like 203.0.113.7, or a range like 203.0.113.*'), note: z.string().max(200).default(''), hours: z.number().int().min(0).max(24 * 365).default(0) }), req.body)
    if (b.ip === req.ip) throw bad('That is your own IP address')
    await q('INSERT INTO blocked_ips (ip, note, created_by, expires_at) VALUES ($1,$2,$3,$4) ON CONFLICT (ip) DO UPDATE SET note = EXCLUDED.note, expires_at = EXCLUDED.expires_at', [b.ip, b.note, a.name, b.hours ? new Date(Date.now() + b.hours * 3600_000) : null])
    ipCache.at = 0
    await log(a, req, 'security.ip_block', b.ip, { hours: b.hours })
    return { ok: true }
  })
  app.delete('/api/admin/security/ips/:ip', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const { ip } = parse(z.object({ ip: z.string().max(60) }), req.params)
    await q('DELETE FROM blocked_ips WHERE ip = $1', [ip])
    ipCache.at = 0
    await log(a, req, 'security.ip_unblock', ip)
    return { ok: true }
  })

  app.post('/api/admin/security/users/:id', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const { action } = parse(z.object({ action: z.enum(['force-reset', 'unlock', 'clear-reset']) }), req.body)
    const u = await one<{ name: string; restaurant_id: string }>('SELECT name, restaurant_id FROM users WHERE id = $1', [id])
    if (!u) throw notFound('Login not found')
    if (action === 'force-reset') (await q('UPDATE users SET must_reset_password = true WHERE id = $1', [id]), await endAllSessions(id))
    else if (action === 'unlock') await q('UPDATE users SET locked_until = NULL, failed_logins = 0 WHERE id = $1', [id])
    else await q('UPDATE users SET must_reset_password = false WHERE id = $1', [id])
    await audit(null, { actorType: 'admin', actorId: a.id, actorName: a.name, restaurantId: u.restaurant_id, action: `security.${action}`, target: u.name, ip: req.ip })
    return { ok: true }
  })
  app.post('/api/admin/security/force-reset-all', async (req) => {
    const a = await requireAdmin(req, 'owner')
    const { confirm } = parse(z.object({ confirm: z.literal('RESET') }), req.body)
    void confirm
    const r = await q("UPDATE users SET must_reset_password = true WHERE status = 'active' RETURNING id")
    await dropSessions("kind = 'user'", [])
    await log(a, req, 'security.force_reset_all', undefined, { users: r.length })
    return { users: r.length }
  })

  /** Revokes an integration key: a delivery-app webhook or a restaurant's payment gateway keys. */
  app.post('/api/admin/security/keys/revoke', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const b = parse(z.object({ kind: z.enum(['channel', 'gateway']), ref: z.string().uuid(), name: z.string().max(40) }), req.body)
    if (b.kind === 'channel') await q('DELETE FROM channel_links WHERE outlet_id = $1 AND platform = $2', [b.ref, b.name])
    else await q('DELETE FROM restaurant_gateways WHERE restaurant_id = $1 AND provider = $2', [b.ref, b.name])
    await log(a, req, 'security.key_revoke', `${b.kind}:${b.name}`, { ref: b.ref })
    return { ok: true }
  })
  app.post('/api/admin/security/keys/rotate', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const b = parse(z.object({ ref: z.string().uuid(), name: z.string().max(40) }), req.body)
    const r = await one("UPDATE channel_links SET hook_secret = encode(gen_random_bytes(18), 'hex'), updated_at = now() WHERE outlet_id = $1 AND platform = $2 RETURNING platform", [b.ref, b.name])
    if (!r) throw notFound('Integration not found')
    await log(a, req, 'security.key_rotate', `channel:${b.name}`, { ref: b.ref })
    return { ok: true }
  })

  /** Emergency kill switch: stops every restaurant API call until switched off. Admin pages keep working. */
  app.post('/api/admin/security/kill', async (req) => {
    const a = await requireAdmin(req, 'owner')
    const b = parse(z.object({ on: z.boolean(), reason: z.string().trim().max(300).default(''), confirm: z.string() }), req.body)
    if (b.on && b.confirm !== 'KILL') throw bad('Type KILL to confirm')
    if (!b.on && b.confirm !== 'RESTORE') throw bad('Type RESTORE to confirm')
    if (b.on && b.reason.length < 5) throw forbidden('Write the reason first')
    const cur = await getSetting('security', securityDefaults)
    await putSetting('security', { ...cur, kill: { on: b.on, reason: b.reason, at: new Date().toISOString(), by: a.name } })
    await log(a, req, b.on ? 'security.kill_on' : 'security.kill_off', undefined, { reason: b.reason })
    return { ok: true }
  })
}
