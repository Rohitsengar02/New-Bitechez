import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { q, one } from '../db.js'
import { allow } from '../redis.js'
import { parse, bad, forbidden, notFound, unauthorized, tooMany, conflict } from '../lib/http.js'
import { hashPassword, verifyPassword, normMobile, sha256 } from '../lib/security.js'
import { createSession, endSession, endAllSessions, loadSession, tokenOf } from '../lib/auth.js'
import { audit } from '../lib/platform.js'
import { connectWa, refreshWa, waQr, disconnectWa, enqueueWa, getWa } from '../lib/wa.js'
import { openwaConfigured } from '../lib/openwa.js'
import { sheetIdFrom } from '../lib/gsheet.js'
import { FIELD_WA, fieldConfig, saveFieldConfig, sendVisitWhatsApp, kickSheet, syncSheet, VISIT_SELECT, DEFAULT_TEMPLATE, type VisitRow } from '../lib/field.js'

// BiteChez Field API (/api/field). Used by the Field Android app (team members and Field admins) and by the
// super-admin panel, which calls the same routes with its admin token.

type Agent = { id: string; name: string; email: string; mobile: string | null; role: 'agent' | 'admin'; status: string; admin_id: string | null }
type Who = { agentId: string | null; name: string; isAdmin: boolean; canEdit: boolean; panel: boolean; agent?: Agent }

const RANK = { viewer: 0, support: 1, manager: 2, owner: 3 } as const

async function who(req: FastifyRequest): Promise<Who> {
  const t = tokenOf(req)
  if (!t) throw unauthorized()
  const s = await loadSession(t)
  if (!s) throw unauthorized()
  if (s.kind === 'field') {
    const a = await one<Agent>('SELECT id, name, email, mobile, role, status, admin_id FROM field_agents WHERE id = $1', [s.subjectId])
    if (!a) throw unauthorized()
    if (a.status === 'blocked') throw forbidden('Your login has been blocked. Contact your BiteChez admin.', 'blocked')
    if (a.status === 'pending') throw forbidden('Your account is waiting for admin approval.', 'pending')
    void q('UPDATE field_agents SET last_seen = now() WHERE id = $1', [a.id]).catch(() => {})
    return { agentId: a.id, name: a.name, isAdmin: a.role === 'admin', canEdit: a.role === 'admin', panel: false, agent: a }
  }
  if (s.kind === 'admin') {
    const a = await one<{ id: string; name: string; role: keyof typeof RANK; status: string }>('SELECT id, name, role, status FROM admins WHERE id = $1', [s.subjectId])
    if (!a || a.status !== 'active') throw unauthorized()
    return { agentId: null, name: a.name, isAdmin: true, canEdit: RANK[a.role] >= RANK.manager, panel: true }
  }
  throw unauthorized()
}
const admin = async (req: FastifyRequest, edit = false) => {
  const w = await who(req)
  if (!w.isAdmin) throw forbidden('Only a Field admin can do this')
  if (edit && !w.canEdit) throw forbidden('This needs the manager admin role')
  return w
}
const agentOnly = async (req: FastifyRequest) => {
  const w = await who(req)
  if (!w.agentId) throw forbidden('Sign in to the BiteChez Field app to add visits')
  return w
}
const log = (w: Who, req: FastifyRequest, action: string, target?: string, detail?: Record<string, unknown>) =>
  audit(null, { actorType: w.panel ? 'admin' : 'system', actorName: w.panel ? w.name : `Field: ${w.name}`, action: `field.${action}`, target, detail, ip: req.ip }).catch(() => {})

const publicAgent = (a: Agent) => ({ id: a.id, name: a.name, email: a.email, mobile: a.mobile, role: a.role, status: a.status })

const str = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null))
const mobile = (label: string) =>
  z.string().trim().max(20).optional().nullable().transform((v, ctx) => {
    if (!v) return null
    const m = normMobile(v)
    if (!m) ctx.addIssue({ code: 'custom', message: `${label} must be a valid 10-digit mobile number` })
    return m
  })

const VisitFields = z.object({
  restoName: z.string().trim().min(2, 'Enter the restaurant name').max(120),
  businessType: str(40),
  ownerName: str(80),
  ownerMobile: mobile('Owner mobile'),
  contactName: str(80),
  contactMobile: mobile('Contact mobile'),
  contactRole: str(40),
  extraNumbers: z.array(z.string().max(20)).max(8).default([]).transform((a) => a.map((n) => normMobile(n)).filter((n): n is string => !!n)),
  email: z.string().trim().max(120).email('Enter a valid email').optional().nullable().or(z.literal('')).transform((v) => v || null),
  city: str(60),
  address: str(300),
  outlets: z.number().int().min(1).max(999).optional().nullable(),
  billingSoftware: str(60),
  hasSubscription: z.boolean().optional().nullable(),
  subscriptionPlan: str(80),
  subscriptionCost: z.number().int().min(0).max(10_000_000).optional().nullable(),
  subscriptionRenewal: str(40),
  interest: z.enum(['hot', 'warm', 'cold']).optional().nullable(),
  status: z.enum(['new', 'follow_up', 'demo', 'won', 'lost']).optional(),
  followUpAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')).transform((v) => v || null),
  notes: str(2000)
})
const Location = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), accuracy: z.number().min(0).max(100_000).optional().nullable(), at: z.number().optional() })

const COLS: Record<string, string> = {
  restoName: 'resto_name', businessType: 'business_type', ownerName: 'owner_name', ownerMobile: 'owner_mobile', contactName: 'contact_name', contactMobile: 'contact_mobile',
  contactRole: 'contact_role', extraNumbers: 'extra_numbers', email: 'email', city: 'city', address: 'address', outlets: 'outlets', billingSoftware: 'billing_software',
  hasSubscription: 'has_subscription', subscriptionPlan: 'subscription_plan', subscriptionCost: 'subscription_cost', subscriptionRenewal: 'subscription_renewal',
  interest: 'interest', status: 'status', followUpAt: 'follow_up_at', notes: 'notes'
}

/** Distance in metres between two points. */
const metres = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const R = 6371000, r = Math.PI / 180
  const x = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(x))
}

const visitOut = (v: VisitRow) => ({
  id: v.id, clientId: v.client_id, agentId: v.agent_id, agentName: v.agent_name, agentMobile: v.agent_mobile,
  restoName: v.resto_name, businessType: v.business_type, ownerName: v.owner_name, ownerMobile: v.owner_mobile, contactName: v.contact_name, contactMobile: v.contact_mobile,
  contactRole: v.contact_role, extraNumbers: v.extra_numbers, email: v.email, city: v.city, address: v.address, outlets: v.outlets, billingSoftware: v.billing_software,
  hasSubscription: v.has_subscription, subscriptionPlan: v.subscription_plan, subscriptionCost: v.subscription_cost, subscriptionRenewal: v.subscription_renewal,
  interest: v.interest, status: v.status, followUpAt: v.follow_up_at, notes: v.notes,
  lat: v.lat, lng: v.lng, accuracy: v.accuracy, waRequested: v.wa_requested, visitedAt: v.visited_at, updatedAt: v.updated_at
})

export default async function fieldRoutes(app: FastifyInstance) {
  // ---------------------------------------------------------------- accounts
  app.post('/api/field/auth/signup', async (req, reply) => {
    const b = parse(z.object({
      name: z.string().trim().min(2, 'Enter your name').max(80),
      email: z.string().trim().toLowerCase().email('Enter a valid email').max(120),
      mobile: z.string().max(20),
      password: z.string().min(8, 'Password needs at least 8 characters').max(200)
    }), req.body)
    if (!(await allow(`fsignup:ip:${req.ip}`, 10, 3600))) throw tooMany()
    const m = normMobile(b.mobile)
    if (!m) throw bad('Enter a valid 10-digit mobile number')
    if (await one('SELECT 1 FROM field_agents WHERE lower(email) = $1 OR mobile = $2', [b.email, m])) throw conflict('An account with this email or mobile already exists. Sign in instead.')
    const cfg = await fieldConfig()
    const status = cfg.team.approveSignups ? 'pending' : 'active'
    const a = (await one<Agent>('INSERT INTO field_agents (name, email, mobile, password_hash, status) VALUES ($1,$2,$3,$4,$5) RETURNING id, name, email, mobile, role, status, admin_id', [b.name, b.email, m, await hashPassword(b.password), status]))!
    const s = await createSession('field', a.id, req)
    reply.code(201)
    return { token: s.token, expiresAt: s.expiresAt, agent: publicAgent(a) }
  })

  app.post('/api/field/auth/login', async (req) => {
    const b = parse(z.object({ login: z.string().trim().min(3).max(120), password: z.string().min(1).max(200) }), req.body)
    const key = b.login.toLowerCase()
    if (!(await allow(`flogin:${sha256(key)}`, 10, 900)) || !(await allow(`flogin:ip:${req.ip}`, 40, 900))) throw tooMany()
    const m = normMobile(key)
    let a = await one<Agent & { password_hash: string | null }>('SELECT * FROM field_agents WHERE lower(email) = $1 OR ($2::text IS NOT NULL AND mobile = $2) LIMIT 1', [key, key.includes('@') ? null : m])
    let ok = !!a?.password_hash && (await verifyPassword(b.password, a.password_hash))
    if (!ok && key.includes('@')) {
      // A BiteChez super admin signs in with the admin panel email and password and gets every Field admin feature.
      const sa = await one<{ id: string; name: string; email: string; password_hash: string; status: string }>('SELECT id, name, email, password_hash, status FROM admins WHERE lower(email) = $1', [key])
      if (sa && sa.status === 'active' && (await verifyPassword(b.password, sa.password_hash))) {
        a = a
          ? (await one("UPDATE field_agents SET role = 'admin', status = 'active', admin_id = $2 WHERE id = $1 RETURNING *", [a.id, sa.id]))!
          : (await one("INSERT INTO field_agents (name, email, role, status, admin_id) VALUES ($1,$2,'admin','active',$3) RETURNING *", [sa.name, sa.email.toLowerCase(), sa.id]))!
        ok = true
      }
    }
    if (!a || !ok) throw unauthorized('Wrong email, mobile or password')
    if (a.status === 'blocked') throw forbidden('Your login has been blocked. Contact your BiteChez admin.', 'blocked')
    const s = await createSession('field', a.id, req)
    await q('UPDATE field_agents SET last_seen = now() WHERE id = $1', [a.id])
    return { token: s.token, expiresAt: s.expiresAt, agent: publicAgent(a) }
  })

  app.post('/api/field/auth/logout', async (req) => {
    const t = tokenOf(req)
    if (t) await endSession(t)
    return { ok: true }
  })

  /** The signed-in member. A pending account gets its status back (not an error) so the app can show the waiting screen. */
  app.get('/api/field/me', async (req) => {
    const t = tokenOf(req)
    const s = t ? await loadSession(t) : null
    if (!s || s.kind !== 'field') throw unauthorized()
    const a = await one<Agent>('SELECT id, name, email, mobile, role, status, admin_id FROM field_agents WHERE id = $1', [s.subjectId])
    if (!a) throw unauthorized()
    return { agent: publicAgent(a), whatsapp: a.role === 'admin' ? (await getWa(FIELD_WA))?.status ?? 'not_connected' : undefined }
  })

  app.post('/api/field/me/password', async (req) => {
    const w = await agentOnly(req)
    const b = parse(z.object({ current: z.string().max(200).optional(), next: z.string().min(8, 'Password needs at least 8 characters').max(200) }), req.body)
    const row = await one<{ password_hash: string | null }>('SELECT password_hash FROM field_agents WHERE id = $1', [w.agentId])
    if (row?.password_hash && !(await verifyPassword(b.current ?? '', row.password_hash))) throw bad('Current password is wrong')
    await q('UPDATE field_agents SET password_hash = $2 WHERE id = $1', [w.agentId, await hashPassword(b.next)])
    return { ok: true }
  })

  // ---------------------------------------------------------------- live location
  app.post('/api/field/ping', async (req) => {
    const w = await agentOnly(req)
    const b = parse(Location, req.body)
    const prev = await one<{ last_lat: number | null; last_lng: number | null; last_loc_at: Date | null }>('SELECT last_lat, last_lng, last_loc_at FROM field_agents WHERE id = $1', [w.agentId])
    await q('UPDATE field_agents SET last_lat = $2, last_lng = $3, last_acc = $4, last_loc_at = now(), last_seen = now() WHERE id = $1', [w.agentId, b.lat, b.lng, b.accuracy ?? null])
    const moved = prev?.last_lat == null || metres({ lat: prev.last_lat, lng: prev.last_lng! }, b) > 25
    const stale = !prev?.last_loc_at || Date.now() - prev.last_loc_at.getTime() > 120_000
    // Keep the trail light: a point when the person moved, or every two minutes while standing still.
    if ((moved || stale) && (b.accuracy ?? 0) < 500) await q('INSERT INTO field_locations (agent_id, lat, lng, acc) VALUES ($1,$2,$3,$4)', [w.agentId, b.lat, b.lng, b.accuracy ?? null])
    return { ok: true }
  })

  // ---------------------------------------------------------------- visits
  app.get('/api/field/stats', async (req) => {
    const w = await who(req)
    const mine = !w.isAdmin || (req.query as { scope?: string }).scope === 'mine'
    const f = mine && w.agentId ? 'agent_id = $1' : 'true'
    const vals = mine && w.agentId ? [w.agentId] : []
    const ist = "(now() AT TIME ZONE 'Asia/Kolkata')"
    const s = await one(
      `SELECT count(*) FILTER (WHERE (visited_at AT TIME ZONE 'Asia/Kolkata')::date = ${ist}::date)::int AS today,
         count(*) FILTER (WHERE visited_at > now() - interval '7 days')::int AS week,
         count(*) FILTER (WHERE (visited_at AT TIME ZONE 'Asia/Kolkata') >= date_trunc('month', ${ist}))::int AS month,
         count(*)::int AS total,
         count(*) FILTER (WHERE interest = 'hot' AND status NOT IN ('won','lost'))::int AS hot,
         count(*) FILTER (WHERE status = 'won')::int AS won,
         count(*) FILTER (WHERE follow_up_at IS NOT NULL AND follow_up_at <= ${ist}::date AND status NOT IN ('won','lost'))::int AS due
       FROM field_visits WHERE ${f}`,
      vals
    )
    const days = await q(
      `SELECT to_char(d, 'YYYY-MM-DD') AS day, (SELECT count(*)::int FROM field_visits WHERE ${f} AND (visited_at AT TIME ZONE 'Asia/Kolkata')::date = d) AS n
       FROM generate_series(${ist}::date - 6, ${ist}::date, interval '1 day') d`,
      vals
    )
    const team = w.isAdmin && !mine ? await one('SELECT count(*) FILTER (WHERE status = \'active\')::int AS active, count(*) FILTER (WHERE status = \'pending\')::int AS pending, count(*) FILTER (WHERE last_loc_at > now() - interval \'15 minutes\')::int AS live FROM field_agents') : null
    return { ...s, days, team }
  })

  app.get('/api/field/visits', async (req) => {
    const w = await who(req)
    const f = parse(z.object({
      scope: z.enum(['mine', 'all']).default('all'),
      q: z.string().max(100).optional(),
      status: z.string().max(20).optional(),
      interest: z.string().max(10).optional(),
      agent: z.string().uuid().optional(),
      due: z.coerce.boolean().optional(),
      from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(2000).default(30)
    }), req.query)
    const where: string[] = []
    const vals: unknown[] = []
    const add = (sql: string, v: unknown) => (vals.push(v), where.push(sql.replace('?', `$${vals.length}`)))
    if (!w.isAdmin || f.scope === 'mine') {
      if (!w.agentId) throw forbidden()
      add('v.agent_id = ?', w.agentId)
    } else if (f.agent) add('v.agent_id = ?', f.agent)
    if (f.q) add("(v.resto_name ILIKE ? OR v.owner_name ILIKE $X OR v.owner_mobile LIKE $X OR v.contact_mobile LIKE $X OR v.city ILIKE $X OR v.billing_software ILIKE $X)".replace(/\$X/g, `$${vals.length + 1}`), `%${f.q.replace(/[%_]/g, '')}%`)
    if (f.status) add('v.status = ?', f.status)
    if (f.interest) add('v.interest = ?', f.interest)
    if (f.due) where.push("v.follow_up_at IS NOT NULL AND v.follow_up_at <= (now() AT TIME ZONE 'Asia/Kolkata')::date AND v.status NOT IN ('won','lost')")
    if (f.from) add("(v.visited_at AT TIME ZONE 'Asia/Kolkata')::date >= ?::date", f.from)
    if (f.to) add("(v.visited_at AT TIME ZONE 'Asia/Kolkata')::date <= ?::date", f.to)
    if (!w.isAdmin && f.pageSize > 200) f.pageSize = 200
    const wh = where.length ? `WHERE ${where.join(' AND ')}` : ''
    const total = (await one<{ n: number }>(`SELECT count(*)::int AS n FROM field_visits v ${wh}`, vals))!.n
    const rows = await q<VisitRow>(`${VISIT_SELECT} ${wh} ORDER BY ${f.due ? 'v.follow_up_at,' : ''} v.visited_at DESC LIMIT ${f.pageSize} OFFSET ${(f.page - 1) * f.pageSize}`, vals)
    return { total, page: f.page, pageSize: f.pageSize, rows: rows.map(visitOut) }
  })

  /** Points for the map: visits (own, or everyone's for an admin) and, for admins, the team's last known places. */
  app.get('/api/field/map', async (req) => {
    const w = await who(req)
    const { days, scope } = parse(z.object({ days: z.coerce.number().int().min(1).max(3650).default(90), scope: z.enum(['mine', 'all']).default('all') }), req.query)
    const mine = !w.isAdmin || scope === 'mine'
    const visits = await q(
      `SELECT v.id, v.resto_name AS "restoName", v.owner_name AS "ownerName", v.city, v.status, v.interest, v.lat, v.lng, v.visited_at AS "visitedAt", a.name AS "agentName"
       FROM field_visits v JOIN field_agents a ON a.id = v.agent_id
       WHERE v.lat IS NOT NULL AND v.visited_at > now() - ($1 || ' days')::interval ${mine ? 'AND v.agent_id = $2' : ''} ORDER BY v.visited_at DESC LIMIT 3000`,
      mine ? [String(days), w.agentId] : [String(days)]
    )
    const team = mine ? [] : await q(
      `SELECT a.id, a.name, a.mobile, a.role, a.last_lat AS lat, a.last_lng AS lng, a.last_acc AS acc, a.last_loc_at AS "at",
         (SELECT count(*)::int FROM field_visits v WHERE v.agent_id = a.id AND (v.visited_at AT TIME ZONE 'Asia/Kolkata')::date = (now() AT TIME ZONE 'Asia/Kolkata')::date) AS today
       FROM field_agents a WHERE a.status = 'active' AND a.last_lat IS NOT NULL ORDER BY a.last_loc_at DESC`
    )
    return { visits, team }
  })

  app.get('/api/field/visits/:id', async (req) => {
    const w = await who(req)
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const v = await one<VisitRow>(`${VISIT_SELECT} WHERE v.id = $1`, [id])
    if (!v || (!w.isAdmin && v.agent_id !== w.agentId)) throw notFound('Visit not found')
    const msgs = await q("SELECT to_phone, status, error, created_at, sent_at FROM wa_messages WHERE owner_key = $1 AND ref LIKE $2 ORDER BY id DESC LIMIT 20", [FIELD_WA, `fv:${id}:%`])
    return { visit: visitOut(v), whatsapp: msgs }
  })

  /** Earlier visits to the same owner or contact number (shown before saving a duplicate). */
  app.get('/api/field/lookup', async (req) => {
    await agentOnly(req)
    const { mobile: m } = parse(z.object({ mobile: z.string().max(20) }), req.query)
    const n = normMobile(m)
    if (!n) return { matches: [] }
    const rows = await q(`SELECT v.id, v.resto_name AS "restoName", v.status, v.visited_at AS "visitedAt", a.name AS "agentName" FROM field_visits v JOIN field_agents a ON a.id = v.agent_id
       WHERE v.owner_mobile = $1 OR v.contact_mobile = $1 OR $1 = ANY(v.extra_numbers) ORDER BY v.visited_at DESC LIMIT 5`, [n])
    return { matches: rows }
  })

  app.post('/api/field/visits', async (req, reply) => {
    const w = await agentOnly(req)
    const b = parse(VisitFields.extend({
      clientId: z.string().min(6).max(64),
      location: Location.optional().nullable(),
      visitedAt: z.number().optional(),
      sendWhatsApp: z.boolean().default(true)
    }), req.body)
    if (!b.ownerMobile && !b.contactMobile) throw bad('Enter the owner mobile or a contact mobile')
    if (!(await allow(`fvisit:${w.agentId}`, 120, 3600))) throw tooMany('Too many visits saved in an hour. Please wait a bit.')
    const loc = b.location
    // A visit saved offline keeps the time it was made (within the last 7 days).
    const at = b.visitedAt && b.visitedAt < Date.now() + 60_000 && b.visitedAt > Date.now() - 7 * 86400_000 ? new Date(b.visitedAt) : new Date()
    const row = await one<{ id: string; inserted: boolean }>(
      `INSERT INTO field_visits (client_id, agent_id, resto_name, business_type, owner_name, owner_mobile, contact_name, contact_mobile, contact_role, extra_numbers, email, city, address, outlets,
         billing_software, has_subscription, subscription_plan, subscription_cost, subscription_renewal, interest, status, follow_up_at, notes, lat, lng, accuracy, located_at, wa_requested, visited_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29)
       ON CONFLICT (agent_id, client_id) DO UPDATE SET updated_at = field_visits.updated_at RETURNING id, (xmax = 0) AS inserted`,
      [b.clientId, w.agentId, b.restoName, b.businessType, b.ownerName, b.ownerMobile, b.contactName, b.contactMobile, b.contactRole, b.extraNumbers, b.email, b.city, b.address, b.outlets ?? null,
        b.billingSoftware, b.hasSubscription ?? null, b.subscriptionPlan, b.subscriptionCost ?? null, b.subscriptionRenewal, b.interest ?? null, b.status ?? 'new', b.followUpAt, b.notes,
        loc?.lat ?? null, loc?.lng ?? null, loc?.accuracy ?? null, loc ? new Date(loc.at ?? Date.now()) : null, b.sendWhatsApp, at]
    )
    const v = (await one<VisitRow>(`${VISIT_SELECT} WHERE v.id = $1`, [row!.id]))!
    let whatsapp: Awaited<ReturnType<typeof sendVisitWhatsApp>> = []
    if (row!.inserted) {
      if (loc) await q('UPDATE field_agents SET last_lat = $2, last_lng = $3, last_acc = $4, last_loc_at = now() WHERE id = $1', [w.agentId, loc.lat, loc.lng, loc.accuracy ?? null])
      if (b.sendWhatsApp) whatsapp = await sendVisitWhatsApp(v)
      kickSheet()
    }
    reply.code(row!.inserted ? 201 : 200)
    return { visit: visitOut(v), duplicate: !row!.inserted, whatsapp }
  })

  app.patch('/api/field/visits/:id', async (req) => {
    const w = await who(req)
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const b = parse(VisitFields.partial(), req.body) as Record<string, unknown>
    const cur = await one<{ agent_id: string }>('SELECT agent_id FROM field_visits WHERE id = $1', [id])
    if (!cur || (!w.isAdmin && cur.agent_id !== w.agentId)) throw notFound('Visit not found')
    if (w.panel && !w.canEdit) throw forbidden('This needs the manager admin role')
    const raw = req.body as Record<string, unknown>
    const sets: string[] = []
    const vals: unknown[] = [id]
    for (const [k, col] of Object.entries(COLS)) {
      if (!(k in raw)) continue
      vals.push(b[k] ?? null)
      sets.push(`${col} = $${vals.length}`)
    }
    if (!sets.length) throw bad('Nothing to change')
    await q(`UPDATE field_visits SET ${sets.join(', ')}, sheet_dirty = true, updated_at = now() WHERE id = $1`, vals)
    kickSheet()
    const v = (await one<VisitRow>(`${VISIT_SELECT} WHERE v.id = $1`, [id]))!
    return { visit: visitOut(v) }
  })

  app.delete('/api/field/visits/:id', async (req) => {
    const w = await admin(req, true)
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const v = await one<{ resto_name: string }>('DELETE FROM field_visits WHERE id = $1 RETURNING resto_name', [id])
    if (!v) throw notFound('Visit not found')
    await log(w, req, 'visit.delete', id, { restaurant: v.resto_name })
    return { ok: true }
  })

  app.post('/api/field/visits/:id/whatsapp', async (req) => {
    const w = await who(req)
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const v = await one<VisitRow>(`${VISIT_SELECT} WHERE v.id = $1`, [id])
    if (!v || (!w.isAdmin && v.agent_id !== w.agentId)) throw notFound('Visit not found')
    if (!(await allow(`fwa:${id}`, 3, 3600))) throw tooMany('This visit was messaged recently. Try again later.')
    const r = await sendVisitWhatsApp(v, { resend: true })
    if (!r.length) throw bad('This visit has no valid mobile number to message')
    await q('UPDATE field_visits SET wa_requested = true, sheet_dirty = true, updated_at = now() WHERE id = $1', [id])
    kickSheet()
    return { whatsapp: r }
  })

  // ---------------------------------------------------------------- team (admins)
  app.get('/api/field/team', async (req) => {
    await admin(req)
    const rows = await q(
      `SELECT a.id, a.name, a.email, a.mobile, a.role, a.status, a.created_at AS "createdAt", a.last_seen AS "lastSeen",
         a.last_lat AS lat, a.last_lng AS lng, a.last_acc AS acc, a.last_loc_at AS "locAt", (a.admin_id IS NOT NULL) AS "superAdmin",
         (SELECT count(*)::int FROM field_visits v WHERE v.agent_id = a.id) AS visits,
         (SELECT count(*)::int FROM field_visits v WHERE v.agent_id = a.id AND (v.visited_at AT TIME ZONE 'Asia/Kolkata')::date = (now() AT TIME ZONE 'Asia/Kolkata')::date) AS today,
         (SELECT count(*)::int FROM field_visits v WHERE v.agent_id = a.id AND v.status = 'won') AS won
       FROM field_agents a ORDER BY (a.status = 'pending') DESC, a.last_seen DESC NULLS LAST, a.created_at DESC`
    )
    return { rows }
  })

  app.patch('/api/field/team/:id', async (req) => {
    const w = await admin(req, true)
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const b = parse(z.object({ status: z.enum(['active', 'blocked']).optional(), role: z.enum(['agent', 'admin']).optional() }), req.body)
    if (id === w.agentId) throw bad('You cannot change your own access')
    const a = await one<{ name: string }>('UPDATE field_agents SET status = COALESCE($2, status), role = COALESCE($3, role) WHERE id = $1 RETURNING name', [id, b.status ?? null, b.role ?? null])
    if (!a) throw notFound('Team member not found')
    if (b.status === 'blocked') await endAllSessions(id)
    await log(w, req, 'team.update', id, { name: a.name, ...b })
    return { ok: true }
  })

  /** Where a member went on one day (India date). */
  app.get('/api/field/team/:id/trail', async (req) => {
    await admin(req)
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const { date } = parse(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }), req.query)
    const d = date ?? new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10)
    const points = await q(`SELECT lat, lng, acc, at FROM field_locations WHERE agent_id = $1 AND (at AT TIME ZONE 'Asia/Kolkata')::date = $2::date ORDER BY at LIMIT 5000`, [id, d])
    const visits = await q(`SELECT id, resto_name AS "restoName", lat, lng, status, visited_at AS "visitedAt" FROM field_visits WHERE agent_id = $1 AND (visited_at AT TIME ZONE 'Asia/Kolkata')::date = $2::date ORDER BY visited_at`, [id, d])
    return { date: d, points, visits }
  })

  // ---------------------------------------------------------------- WhatsApp (the Field number)
  app.get('/api/field/wa', async (req) => {
    await admin(req)
    const row = await refreshWa(FIELD_WA).catch(() => getWa(FIELD_WA))
    const c = await one(
      `SELECT count(*) FILTER (WHERE status = 'sent' AND created_at >= date_trunc('month', now()))::int AS sent_month,
         count(*) FILTER (WHERE status = 'failed' AND created_at >= date_trunc('month', now()))::int AS failed_month,
         count(*) FILTER (WHERE status IN ('queued','sending'))::int AS queued FROM wa_messages WHERE owner_key = $1`,
      [FIELD_WA]
    )
    const messages = await q('SELECT id, to_phone, left(body, 200) AS body, kind, status, error, created_at, sent_at FROM wa_messages WHERE owner_key = $1 ORDER BY id DESC LIMIT 40', [FIELD_WA])
    return { configured: openwaConfigured(), status: row?.status ?? 'not_connected', phone: row?.phone ?? null, name: row?.push_name ?? null, connectedAt: row?.connected_at ?? null, ...c, messages }
  })
  app.post('/api/field/wa/connect', async (req) => {
    const w = await admin(req, true)
    const row = await connectWa(FIELD_WA, null)
    await log(w, req, 'wa.connect')
    return { status: row.status, phone: row.phone }
  })
  app.get('/api/field/wa/qr', async (req) => {
    await admin(req, true)
    const r = await waQr(FIELD_WA)
    const row = r.status === 'ready' ? await refreshWa(FIELD_WA) : undefined
    return { ...r, phone: row?.phone ?? null }
  })
  app.post('/api/field/wa/disconnect', async (req) => {
    const w = await admin(req, true)
    await disconnectWa(FIELD_WA)
    await log(w, req, 'wa.disconnect')
    return { ok: true }
  })
  app.post('/api/field/wa/test', async (req) => {
    const w = await admin(req, true)
    const b = parse(z.object({ to: z.string().max(20), text: z.string().trim().min(1).max(1000) }), req.body)
    const r = await enqueueWa({ owner: FIELD_WA, restaurantId: null, to: b.to, body: b.text, kind: 'test' })
    await log(w, req, 'wa.test', b.to)
    return r
  })

  /** Marketing message to many leads at once (owner numbers, one message per number). */
  app.post('/api/field/broadcast', async (req) => {
    const w = await admin(req, true)
    const b = parse(z.object({
      message: z.string().trim().min(5).max(3000),
      statuses: z.array(z.enum(['new', 'follow_up', 'demo', 'won', 'lost'])).max(5).default([]),
      interests: z.array(z.enum(['hot', 'warm', 'cold'])).max(3).default([]),
      agentId: z.string().uuid().optional().nullable(),
      days: z.number().int().min(1).max(3650).default(365),
      dryRun: z.boolean().default(false)
    }), req.body)
    const rows = await q<{ phone: string; owner: string | null; resto: string }>(
      `SELECT DISTINCT ON (phone) phone, owner, resto FROM (
         SELECT COALESCE(v.owner_mobile, v.contact_mobile) AS phone, COALESCE(v.owner_name, v.contact_name) AS owner, v.resto_name AS resto, v.visited_at
         FROM field_visits v
         WHERE v.visited_at > now() - ($1 || ' days')::interval
           AND (cardinality($2::text[]) = 0 OR v.status = ANY($2)) AND (cardinality($3::text[]) = 0 OR v.interest = ANY($3)) AND ($4::uuid IS NULL OR v.agent_id = $4)
       ) x WHERE phone IS NOT NULL ORDER BY phone, visited_at DESC LIMIT 1000`,
      [String(b.days), b.statuses, b.interests, b.agentId ?? null]
    )
    if (b.dryRun) return { recipients: rows.length }
    if (!(await allow('fbroadcast', 5, 3600))) throw tooMany('Five broadcasts an hour at most. Please wait.')
    const tag = sha256(b.message + Date.now()).slice(0, 10)
    let queued = 0
    for (const r of rows) {
      const body = b.message.replace(/\{owner\}/g, r.owner?.trim() || 'Sir/Madam').replace(/\{restaurant\}/g, r.resto)
      const res = await enqueueWa({ owner: FIELD_WA, restaurantId: null, to: r.phone, body, kind: 'field_campaign', ref: `fb:${tag}:${r.phone}` }).catch(() => null)
      if (res && !res.duplicate) queued++
    }
    await log(w, req, 'broadcast', tag, { recipients: rows.length, queued })
    return { recipients: rows.length, queued }
  })

  // ---------------------------------------------------------------- settings (WhatsApp text, team rules, Google Sheet)
  app.get('/api/field/config', async (req) => {
    await admin(req)
    return { ...(await fieldConfig()), defaultTemplate: DEFAULT_TEMPLATE }
  })

  app.put('/api/field/config', async (req) => {
    const w = await admin(req, true)
    const b = parse(z.object({
      wa: z.object({
        enabled: z.boolean(), toOwner: z.boolean(), toContact: z.boolean(), toExtra: z.boolean(), notifyEnabled: z.boolean(),
        template: z.string().trim().min(5).max(3000),
        notifyNumbers: z.array(z.string().max(20)).max(10).transform((a) => a.map((n) => normMobile(n)).filter((n): n is string => !!n))
      }).partial().optional(),
      team: z.object({ approveSignups: z.boolean() }).partial().optional(),
      sheet: z.object({ enabled: z.boolean(), spreadsheet: z.string().max(300), tab: z.string().trim().min(1).max(60) }).partial().optional(),
      serviceAccountJson: z.string().max(20_000).nullable().optional()
    }), req.body)
    const sheet: Record<string, unknown> = { ...(b.sheet ?? {}) }
    if (b.sheet?.spreadsheet !== undefined) {
      const id = b.sheet.spreadsheet ? sheetIdFrom(b.sheet.spreadsheet) : ''
      if (id === null) throw bad('Paste the Google Sheet link (it has /spreadsheets/d/ in it)')
      sheet.spreadsheetId = id
      delete sheet.spreadsheet
    }
    let cfg
    try {
      cfg = await saveFieldConfig({ wa: b.wa, team: b.team, sheet }, b.serviceAccountJson)
    } catch (e) {
      throw bad((e as Error).message)
    }
    await log(w, req, 'config', undefined, { wa: !!b.wa, sheet: !!b.sheet, key: b.serviceAccountJson === undefined ? undefined : b.serviceAccountJson ? 'set' : 'removed' })
    let sync: { synced: number; error?: string } | undefined
    if (cfg.sheet.enabled && (b.sheet || b.serviceAccountJson)) sync = await syncSheet({ all: true })
    return { ...(await fieldConfig()), defaultTemplate: DEFAULT_TEMPLATE, sync }
  })

  app.post('/api/field/sheet/sync', async (req) => {
    const w = await admin(req, true)
    const { all } = parse(z.object({ all: z.boolean().default(false) }), req.body ?? {})
    const r = await syncSheet({ all })
    await log(w, req, 'sheet.sync', undefined, { all, ...r })
    return { ...r, config: await fieldConfig() }
  })
}
