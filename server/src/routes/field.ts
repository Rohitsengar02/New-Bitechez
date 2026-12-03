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
import { FIELD_WA, fieldConfig, saveFieldConfig, sendVisitWhatsApp, kickSheet, syncSheet, VISIT_SELECT, DEFAULT_TEMPLATE, saveWaImage, waImage, waImageMedia, type VisitRow } from '../lib/field.js'
import { recordPing, liveAll, liveOf, trailOf, routeKm, thin, todayIST, metres, ONLINE_MS, type LivePos } from '../lib/fieldLive.js'
import { redis } from '../redis.js'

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
const Ping = Location.extend({ speed: z.number().min(0).max(200).optional().nullable(), battery: z.number().min(0).max(100).optional().nullable() })

const COLS: Record<string, string> = {
  restoName: 'resto_name', businessType: 'business_type', ownerName: 'owner_name', ownerMobile: 'owner_mobile', contactName: 'contact_name', contactMobile: 'contact_mobile',
  contactRole: 'contact_role', extraNumbers: 'extra_numbers', email: 'email', city: 'city', address: 'address', outlets: 'outlets', billingSoftware: 'billing_software',
  hasSubscription: 'has_subscription', subscriptionPlan: 'subscription_plan', subscriptionCost: 'subscription_cost', subscriptionRenewal: 'subscription_renewal',
  interest: 'interest', status: 'status', followUpAt: 'follow_up_at', notes: 'notes'
}

/** Marks the member as seen, at most once every five minutes (live positions stay in the cache, not the database). */
async function touchSeen(agentId: string) {
  try {
    if ((await redis.set(`field:seen:${agentId}`, '1', 'EX', 300, 'NX')) !== 'OK') return
  } catch {
    /* cache down: write anyway */
  }
  await q('UPDATE field_agents SET last_seen = now() WHERE id = $1', [agentId])
}

const pinOut = (p: LivePos) => ({ lat: p.lat, lng: p.lng, acc: p.acc, at: new Date(p.at).toISOString(), speed: p.speed ?? null, battery: p.battery ?? null, online: Date.now() - p.at < ONLINE_MS })
const IST_TODAY = "(now() AT TIME ZONE 'Asia/Kolkata')::date"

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
    const cfg = await fieldConfig()
    return { token: s.token, expiresAt: s.expiresAt, agent: publicAgent(a), settings: { dailyTarget: cfg.team.dailyTarget } }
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
    const cfg = await fieldConfig()
    return { agent: publicAgent(a), whatsapp: a.role === 'admin' ? (await getWa(FIELD_WA))?.status ?? 'not_connected' : undefined, settings: { dailyTarget: cfg.team.dailyTarget } }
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
    const b = parse(Ping, req.body)
    if (!(await allow(`fping:${w.agentId}`, 30, 60))) return { ok: true, skipped: true }
    // Live position and today's route go to the cache only: no database write per ping.
    const r = await recordPing(w.agentId!, { lat: b.lat, lng: b.lng, acc: b.accuracy ?? null, speed: b.speed ?? null, battery: b.battery ?? null })
    await touchSeen(w.agentId!)
    return { ok: true, ...r }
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
    let team: { active: number; pending: number; live: number } | null = null
    if (w.isAdmin && !mine) {
      const t = (await one<{ active: number; pending: number }>("SELECT count(*) FILTER (WHERE status = 'active')::int AS active, count(*) FILTER (WHERE status = 'pending')::int AS pending FROM field_agents"))!
      const live = [...(await liveAll()).values()].filter((p) => Date.now() - p.at < 15 * 60_000).length
      team = { ...t, live }
    }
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
    let team: unknown[] = []
    if (!mine) {
      const live = await liveAll()
      const rows = await q<{ id: string; name: string; mobile: string | null; role: string; today: number }>(
        `SELECT a.id, a.name, a.mobile, a.role, (SELECT count(*)::int FROM field_visits v WHERE v.agent_id = a.id AND (v.visited_at AT TIME ZONE 'Asia/Kolkata')::date = ${IST_TODAY}) AS today
         FROM field_agents a WHERE a.status = 'active' AND a.id = ANY($1::uuid[])`,
        [[...live.keys()]]
      )
      team = rows.map((a) => ({ ...a, ...pinOut(live.get(a.id)!) })).sort((x, y) => (y.at > x.at ? 1 : -1))
    }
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
      if (loc && Date.now() - (loc.at ?? Date.now()) < 10 * 60_000) await recordPing(w.agentId!, { lat: loc.lat, lng: loc.lng, acc: loc.accuracy ?? null })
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
    const rows = await q<Record<string, unknown> & { id: string }>(
      `SELECT a.id, a.name, a.email, a.mobile, a.role, a.status, a.created_at AS "createdAt", a.last_seen AS "lastSeen", (a.admin_id IS NOT NULL) AS "superAdmin",
         (SELECT count(*)::int FROM field_visits v WHERE v.agent_id = a.id) AS visits,
         (SELECT count(*)::int FROM field_visits v WHERE v.agent_id = a.id AND (v.visited_at AT TIME ZONE 'Asia/Kolkata')::date = ${IST_TODAY}) AS today,
         (SELECT count(*)::int FROM field_visits v WHERE v.agent_id = a.id AND v.status = 'won') AS won,
         d.started_at AS "dayStartedAt", d.ended_at AS "dayEndedAt"
       FROM field_agents a LEFT JOIN field_days d ON d.agent_id = a.id AND d.day = ${IST_TODAY}
       ORDER BY (a.status = 'pending') DESC, a.last_seen DESC NULLS LAST, a.created_at DESC`
    )
    const live = await liveAll()
    const out = await Promise.all(rows.map(async (r) => {
      const p = live.get(r.id)
      return { ...r, lat: p?.lat ?? null, lng: p?.lng ?? null, acc: p?.acc ?? null, locAt: p ? new Date(p.at).toISOString() : null, online: !!p && Date.now() - p.at < ONLINE_MS, battery: p?.battery ?? null, kmToday: p ? routeKm(await trailOf(r.id)) : 0 }
    }))
    return { rows: out }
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
    // Routes are kept for today and yesterday only.
    const pts = await trailOf(id, d)
    const points = thin(pts, 1500).map((p) => ({ lat: p.lat, lng: p.lng, acc: p.acc, at: new Date(p.at).toISOString() }))
    const visits = await q(`SELECT id, resto_name AS "restoName", lat, lng, status, visited_at AS "visitedAt" FROM field_visits WHERE agent_id = $1 AND (visited_at AT TIME ZONE 'Asia/Kolkata')::date = $2::date ORDER BY visited_at`, [id, d])
    return { date: d, points, visits, km: routeKm(pts), kept: d >= todayIST(Date.now() - 86400_000) }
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
      withImage: z.boolean().default(false),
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
    const media = b.withImage ? waImageMedia((await fieldConfig()).wa) : null
    if (b.withImage && !media) throw bad('Upload the WhatsApp picture in Settings first')
    let queued = 0
    for (const r of rows) {
      const body = b.message.replace(/\{owner\}/g, r.owner?.trim() || 'Sir/Madam').replace(/\{restaurant\}/g, r.resto)
      const res = await enqueueWa({ owner: FIELD_WA, restaurantId: null, to: r.phone, body, kind: 'field_campaign', ref: `fb:${tag}:${r.phone}`, media }).catch(() => null)
      if (res && !res.duplicate) queued++
    }
    await log(w, req, 'broadcast', tag, { recipients: rows.length, queued })
    return { recipients: rows.length, queued }
  })

  // ---------------------------------------------------------------- live team and routes (cache only)
  /** Everyone's position and today's route (admins), or your own (team members). Polled every few seconds by the maps. */
  app.get('/api/field/live', async (req) => {
    const w = await who(req)
    const { routes, scope } = parse(z.object({ routes: z.coerce.number().int().min(0).max(1).default(1), scope: z.enum(['mine', 'all']).default('all') }), req.query)
    const mine = !w.isAdmin || scope === 'mine'
    if (mine && !w.agentId) throw forbidden()
    const live = await liveAll()
    const agents = await q<{ id: string; name: string; mobile: string | null; role: string; today: number; started: Date | null; ended: Date | null }>(
      `SELECT a.id, a.name, a.mobile, a.role,
         (SELECT count(*)::int FROM field_visits v WHERE v.agent_id = a.id AND (v.visited_at AT TIME ZONE 'Asia/Kolkata')::date = ${IST_TODAY}) AS today,
         d.started_at AS started, d.ended_at AS ended
       FROM field_agents a LEFT JOIN field_days d ON d.agent_id = a.id AND d.day = ${IST_TODAY}
       WHERE a.status = 'active' AND ${mine ? 'a.id = $1' : '(a.id = ANY($1::uuid[]) OR d.agent_id IS NOT NULL)'}`,
      [mine ? w.agentId : [...live.keys()]]
    )
    const members = await Promise.all(agents.map(async (a) => {
      const pts = await trailOf(a.id)
      const p = live.get(a.id)
      return {
        id: a.id, name: a.name, mobile: a.mobile, role: a.role, today: a.today, dayStartedAt: a.started, dayEndedAt: a.ended,
        pos: p ? pinOut(p) : null, km: routeKm(pts), firstAt: pts[0] ? new Date(pts[0].at).toISOString() : null,
        route: routes ? thin(pts, 300).map((x) => [Math.round(x.lat * 1e5) / 1e5, Math.round(x.lng * 1e5) / 1e5]) : undefined
      }
    }))
    const visits = await q(
      `SELECT v.id, v.agent_id AS "agentId", v.resto_name AS "restoName", v.owner_name AS "ownerName", v.status, v.interest, v.lat, v.lng, v.visited_at AS "visitedAt", a.name AS "agentName"
       FROM field_visits v JOIN field_agents a ON a.id = v.agent_id
       WHERE v.lat IS NOT NULL AND (v.visited_at AT TIME ZONE 'Asia/Kolkata')::date = ${IST_TODAY} ${mine ? 'AND v.agent_id = $1' : ''} ORDER BY v.visited_at`,
      mine ? [w.agentId] : []
    )
    members.sort((x, y) => Number(!!y.pos?.online) - Number(!!x.pos?.online) || y.today - x.today)
    return { at: new Date().toISOString(), members, visits }
  })

  // ---------------------------------------------------------------- working day (start and end)
  app.get('/api/field/day', async (req) => {
    const w = await agentOnly(req)
    const d = await one(`SELECT started_at AS "startedAt", ended_at AS "endedAt", km FROM field_days WHERE agent_id = $1 AND day = ${IST_TODAY}`, [w.agentId])
    const pts = await trailOf(w.agentId!)
    return { day: todayIST(), startedAt: d?.startedAt ?? null, endedAt: d?.endedAt ?? null, km: routeKm(pts), points: pts.length, firstAt: pts[0] ? new Date(pts[0].at).toISOString() : null }
  })
  app.post('/api/field/day', async (req) => {
    const w = await agentOnly(req)
    const b = parse(z.object({ action: z.enum(['start', 'end']), location: Location.optional().nullable() }), req.body)
    const l = b.location
    if (b.action === 'start') {
      await q(
        `INSERT INTO field_days (agent_id, day, start_lat, start_lng) VALUES ($1, ${IST_TODAY}, $2, $3)
         ON CONFLICT (agent_id, day) DO UPDATE SET ended_at = NULL`,
        [w.agentId, l?.lat ?? null, l?.lng ?? null]
      )
      if (l) await recordPing(w.agentId!, { lat: l.lat, lng: l.lng, acc: l.accuracy ?? null })
    } else {
      const km = routeKm(await trailOf(w.agentId!))
      const r = await one(`UPDATE field_days SET ended_at = now(), end_lat = $2, end_lng = $3, km = $4 WHERE agent_id = $1 AND day = ${IST_TODAY} RETURNING day`, [w.agentId, l?.lat ?? null, l?.lng ?? null, km])
      if (!r) throw bad('Start your day first')
    }
    const d = await one(`SELECT started_at AS "startedAt", ended_at AS "endedAt", km FROM field_days WHERE agent_id = $1 AND day = ${IST_TODAY}`, [w.agentId])
    return { day: todayIST(), ...d, km: routeKm(await trailOf(w.agentId!)) }
  })

  /** Attendance for one day: who started, when, and how far they went. */
  app.get('/api/field/attendance', async (req) => {
    await admin(req)
    const { date } = parse(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }), req.query)
    const d = date ?? todayIST()
    const rows = await q<{ id: string; name: string; startedAt: Date | null; endedAt: Date | null; km: number | null; visits: number }>(
      `SELECT a.id, a.name, f.started_at AS "startedAt", f.ended_at AS "endedAt", f.km,
         (SELECT count(*)::int FROM field_visits v WHERE v.agent_id = a.id AND (v.visited_at AT TIME ZONE 'Asia/Kolkata')::date = $1::date) AS visits
       FROM field_agents a LEFT JOIN field_days f ON f.agent_id = a.id AND f.day = $1::date
       WHERE a.status = 'active' ORDER BY f.started_at NULLS LAST, a.name`,
      [d]
    )
    const today = d === todayIST()
    return { date: d, rows: await Promise.all(rows.map(async (r) => ({ ...r, km: today && !r.endedAt ? routeKm(await trailOf(r.id)) : r.km }))) }
  })

  // ---------------------------------------------------------------- leaderboard, pipeline, nearby
  app.get('/api/field/leaderboard', async (req) => {
    const w = await who(req)
    const { period } = parse(z.object({ period: z.enum(['today', 'week', 'month']).default('week') }), req.query)
    const since = period === 'today' ? IST_TODAY : period === 'week' ? `${IST_TODAY} - 6` : `date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata')::date`
    const rows = await q<{ id: string; name: string; visits: number; hot: number; demo: number; won: number }>(
      `SELECT a.id, a.name, count(v.id)::int AS visits, count(v.id) FILTER (WHERE v.interest = 'hot')::int AS hot,
         count(v.id) FILTER (WHERE v.status = 'demo')::int AS demo, count(v.id) FILTER (WHERE v.status = 'won')::int AS won
       FROM field_agents a LEFT JOIN field_visits v ON v.agent_id = a.id AND (v.visited_at AT TIME ZONE 'Asia/Kolkata')::date >= ${since}
       WHERE a.status = 'active' AND (a.role = 'agent' OR EXISTS (SELECT 1 FROM field_visits x WHERE x.agent_id = a.id))
       GROUP BY a.id ORDER BY won DESC, visits DESC, hot DESC, a.name LIMIT 100`
    )
    const out = rows.map((r, i) => ({ ...r, rank: i + 1, score: r.visits + r.hot * 2 + r.demo * 3 + r.won * 10, me: r.id === w.agentId }))
    out.sort((a, b) => b.score - a.score || b.visits - a.visits)
    out.forEach((r, i) => (r.rank = i + 1))
    return { period, rows: out }
  })

  app.get('/api/field/pipeline', async (req) => {
    const w = await who(req)
    const mine = !w.isAdmin || (req.query as { scope?: string }).scope === 'mine'
    const rows = await q<{ status: string; n: number; hot: number }>(
      `SELECT status, count(*)::int AS n, count(*) FILTER (WHERE interest = 'hot')::int AS hot FROM field_visits ${mine ? 'WHERE agent_id = $1' : ''} GROUP BY status`,
      mine ? [w.agentId] : []
    )
    return { stages: Object.fromEntries(['new', 'follow_up', 'demo', 'won', 'lost'].map((k) => [k, rows.find((r) => r.status === k) ?? { status: k, n: 0, hot: 0 }])) }
  })

  /** Visits close to a point, nearest first (your own, or everyone's for an admin). */
  app.get('/api/field/nearby', async (req) => {
    const w = await who(req)
    const b = parse(z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180), radius: z.coerce.number().int().min(100).max(20_000).default(2000) }), req.query)
    const dLat = b.radius / 111_000, dLng = b.radius / (111_000 * Math.max(0.2, Math.cos((b.lat * Math.PI) / 180)))
    const mine = !w.isAdmin
    const rows = await q<{ id: string; restoName: string; ownerName: string | null; ownerMobile: string | null; status: string; interest: string | null; lat: number; lng: number; visitedAt: Date; agentName: string; followUpAt: string | null }>(
      `SELECT v.id, v.resto_name AS "restoName", v.owner_name AS "ownerName", v.owner_mobile AS "ownerMobile", v.status, v.interest, v.lat, v.lng, v.visited_at AS "visitedAt", v.follow_up_at::text AS "followUpAt", a.name AS "agentName"
       FROM field_visits v JOIN field_agents a ON a.id = v.agent_id
       WHERE v.lat BETWEEN $1 AND $2 AND v.lng BETWEEN $3 AND $4 ${mine ? 'AND v.agent_id = $5' : ''} LIMIT 500`,
      mine ? [b.lat - dLat, b.lat + dLat, b.lng - dLng, b.lng + dLng, w.agentId] : [b.lat - dLat, b.lat + dLat, b.lng - dLng, b.lng + dLng]
    )
    const out = rows.map((r) => ({ ...r, metres: Math.round(metres(b, r)) })).filter((r) => r.metres <= b.radius).sort((x, y) => x.metres - y.metres).slice(0, 40)
    return { rows: out }
  })

  // ---------------------------------------------------------------- home-screen widgets (Android)
  /** One small bundle with everything the ten widgets show. The widgets call it about every half hour. */
  app.get('/api/field/widget', async (req) => {
    const w = await agentOnly(req)
    const cfg = await fieldConfig()
    const id = w.agentId!
    const s = (await one<Record<string, number>>(
      `SELECT count(*) FILTER (WHERE (visited_at AT TIME ZONE 'Asia/Kolkata')::date = ${IST_TODAY})::int AS today,
         count(*) FILTER (WHERE (visited_at AT TIME ZONE 'Asia/Kolkata')::date > ${IST_TODAY} - 7)::int AS week,
         count(*) FILTER (WHERE (visited_at AT TIME ZONE 'Asia/Kolkata') >= date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata'))::int AS month,
         count(*) FILTER (WHERE interest = 'hot' AND status NOT IN ('won','lost'))::int AS hot,
         count(*) FILTER (WHERE status = 'won')::int AS won,
         count(*) FILTER (WHERE status = 'new')::int AS "new",
         count(*) FILTER (WHERE status = 'follow_up')::int AS "followUp",
         count(*) FILTER (WHERE status = 'demo')::int AS demo,
         count(*) FILTER (WHERE follow_up_at IS NOT NULL AND follow_up_at <= ${IST_TODAY} AND status NOT IN ('won','lost'))::int AS due
       FROM field_visits WHERE agent_id = $1`,
      [id]
    ))!
    const days = await q<{ day: string; n: number }>(
      `SELECT to_char(d, 'YYYY-MM-DD') AS day, (SELECT count(*)::int FROM field_visits WHERE agent_id = $1 AND (visited_at AT TIME ZONE 'Asia/Kolkata')::date = d) AS n
       FROM generate_series(${IST_TODAY} - 6, ${IST_TODAY}, interval '1 day') d`,
      [id]
    )
    // Days in a row with at least one visit (today counts once it has one; until then the streak runs to yesterday).
    const vdays = new Set((await q<{ d: string }>(`SELECT DISTINCT to_char((visited_at AT TIME ZONE 'Asia/Kolkata')::date, 'YYYY-MM-DD') AS d FROM field_visits WHERE agent_id = $1 AND visited_at > now() - interval '120 days'`, [id])).map((r) => r.d))
    let streak = 0
    for (let i = vdays.has(todayIST()) ? 0 : 1; i < 120 && vdays.has(todayIST(Date.now() - i * 86400_000)); i++) streak++
    const followUps = await q(
      `SELECT id, resto_name AS "restoName", owner_name AS "ownerName", COALESCE(owner_mobile, contact_mobile) AS mobile, follow_up_at::text AS "followUpAt", interest
       FROM field_visits WHERE agent_id = $1 AND follow_up_at IS NOT NULL AND status NOT IN ('won','lost') ORDER BY follow_up_at, visited_at DESC LIMIT 4`,
      [id]
    )
    const recent = await q(`SELECT id, resto_name AS "restoName", status, interest, city, visited_at AS "visitedAt" FROM field_visits WHERE agent_id = $1 ORDER BY visited_at DESC LIMIT 4`, [id])
    const todayVisits = await q<{ lat: number; lng: number; status: string }>(
      `SELECT lat, lng, status FROM field_visits WHERE agent_id = $1 AND lat IS NOT NULL AND (visited_at AT TIME ZONE 'Asia/Kolkata')::date = ${IST_TODAY}`,
      [id]
    )
    const pts = await trailOf(id)
    const pos = await liveOf(id)
    const day = await one<{ startedAt: Date | null; endedAt: Date | null }>(`SELECT started_at AS "startedAt", ended_at AS "endedAt" FROM field_days WHERE agent_id = $1 AND day = ${IST_TODAY}`, [id])
    let team: { live: number; active: number; today: number; top: { name: string; today: number }[] } | null = null
    if (w.isAdmin) {
      const live = [...(await liveAll()).values()].filter((p) => Date.now() - p.at < ONLINE_MS).length
      const t = (await one<{ active: number; today: number }>(`SELECT (SELECT count(*)::int FROM field_agents WHERE status = 'active') AS active, (SELECT count(*)::int FROM field_visits WHERE (visited_at AT TIME ZONE 'Asia/Kolkata')::date = ${IST_TODAY}) AS today`))!
      const top = await q<{ name: string; today: number }>(
        `SELECT a.name, count(v.id)::int AS today FROM field_agents a JOIN field_visits v ON v.agent_id = a.id AND (v.visited_at AT TIME ZONE 'Asia/Kolkata')::date = ${IST_TODAY} GROUP BY a.id ORDER BY today DESC LIMIT 3`
      )
      team = { live, ...t, top }
    }
    return {
      name: w.name, role: w.isAdmin ? 'admin' : 'agent', target: cfg.team.dailyTarget, ...s, days, streak, followUps, recent,
      route: { km: routeKm(pts), points: thin(pts, 120).map((p) => [Math.round(p.lat * 1e5) / 1e5, Math.round(p.lng * 1e5) / 1e5]), visits: todayVisits.map((v) => [v.lat, v.lng, v.status]), firstAt: pts[0] ? new Date(pts[0].at).toISOString() : null },
      pos: pos ? pinOut(pos) : null, day: { startedAt: day?.startedAt ?? null, endedAt: day?.endedAt ?? null }, team, updatedAt: new Date().toISOString()
    }
  })

  // ---------------------------------------------------------------- the WhatsApp picture
  app.put('/api/field/wa/image', { bodyLimit: 3 * 1024 * 1024 }, async (req) => {
    const w = await admin(req, true)
    const b = parse(z.object({ data: z.string().min(10).max(2_100_000) }), req.body)
    let cfg
    try {
      cfg = await saveWaImage(b.data)
    } catch (e) {
      throw bad((e as Error).message)
    }
    await log(w, req, 'wa.image', undefined, { set: true })
    return { wa: cfg.wa, imageUrl: waImageMedia(cfg.wa)?.url ?? null }
  })
  app.delete('/api/field/wa/image', async (req) => {
    const w = await admin(req, true)
    const cfg = await saveWaImage(null)
    await log(w, req, 'wa.image', undefined, { set: false })
    return { wa: cfg.wa }
  })
  // Public, so WhatsApp (through OpenWA) can download it. The name is the picture's own hash.
  app.get('/api/field/wa/image/:file', async (req, reply) => {
    const { file } = parse(z.object({ file: z.string().regex(/^[a-f0-9]{16}\.(jpg|png|webp)$/) }), req.params)
    const cfg = await fieldConfig()
    if (cfg.wa.imageHash !== file.split('.')[0]) throw notFound('Picture not found')
    const img = await waImage()
    if (!img) throw notFound('Picture not found')
    return reply.header('Content-Type', img.mime).header('Cache-Control', 'public, max-age=31536000, immutable').header('X-Content-Type-Options', 'nosniff').send(img.data)
  })

  // ---------------------------------------------------------------- settings (WhatsApp text, team rules, Google Sheet)
  app.get('/api/field/config', async (req) => {
    await admin(req)
    const cfg = await fieldConfig()
    return { ...cfg, defaultTemplate: DEFAULT_TEMPLATE, imageUrl: waImageMedia(cfg.wa)?.url ?? null }
  })

  app.put('/api/field/config', async (req) => {
    const w = await admin(req, true)
    const b = parse(z.object({
      wa: z.object({
        enabled: z.boolean(), toOwner: z.boolean(), toContact: z.boolean(), toExtra: z.boolean(), notifyEnabled: z.boolean(), withImage: z.boolean(),
        template: z.string().trim().min(5).max(3000),
        notifyNumbers: z.array(z.string().max(20)).max(10).transform((a) => a.map((n) => normMobile(n)).filter((n): n is string => !!n))
      }).partial().optional(),
      team: z.object({ approveSignups: z.boolean(), dailyTarget: z.number().int().min(1).max(100) }).partial().optional(),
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
