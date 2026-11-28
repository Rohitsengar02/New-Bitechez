import type { FastifyInstance, FastifyRequest } from 'fastify'
import { MODULES, withModules, type Module } from '../lib/modules.js'
import { z } from 'zod'
import { q, one, tx } from '../db.js'
import { allow } from '../redis.js'
import { parse, bad, notFound, forbidden, tooMany, unauthorized, conflict, HttpError } from '../lib/http.js'
import { hashPassword, verifyPassword } from '../lib/security.js'
import { createSession, endSession, endAllSessions, requireAdmin, tokenOf, type AdminCtx } from '../lib/auth.js'
import { type Plan, allPlans, bustPlans, settings, bustSettings, bustRestaurant, waQuota, waUsed, audit, ym } from '../lib/platform.js'
import { connectWa, refreshWa, waQr, disconnectWa, enqueueWa, getWa, PLATFORM } from '../lib/wa.js'
import { openwaConfigured } from '../lib/openwa.js'
import { activatePayment } from './billing.js'
import { yearPrice } from './subs.js'
import { cashfreeAccount, cfBaseFor } from '../lib/subpay.js'
import { encrypt, mask } from '../lib/gateways.js'
import { config } from '../config.js'
import { loginEvent } from './control.js'

// Net sales (before tax) of paid POS orders, read straight from the synced order records.
const ORDERS = `
  SELECT s.outlet_id, o.restaurant_id, (s.data->>'paidAt')::bigint AS paid_ms,
    (SELECT COALESCE(sum((l->>'unitPrice')::numeric * (l->>'qty')::numeric), 0) FROM jsonb_array_elements(COALESCE(s.data->'lines','[]'::jsonb)) l)
      * (1 - COALESCE(NULLIF(s.data->>'discountPct','')::numeric, 0) / 100) AS net
  FROM sync_docs s JOIN outlets o ON o.id = s.outlet_id
  WHERE s.store = 'pos' AND s.coll = 'orders' AND NOT s.deleted AND s.data->>'status' = 'paid' AND s.data ? 'paidAt'`

const sinceMs = (days: number) => Date.now() - days * 86400_000

const log = (a: AdminCtx, req: FastifyRequest, action: string, restaurantId: string | null, target?: string, detail?: Record<string, unknown>) =>
  audit(null, { actorType: 'admin', actorId: a.id, actorName: a.name, restaurantId, action, target, detail, ip: req.ip })

const Uuid = z.object({ id: z.string().uuid() })
const Page = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(200).default(25) })

const LimitsSchema = z.object({
  outlets: z.number().int().min(1).nullable(),
  counters: z.number().int().min(1).nullable(),
  staff: z.number().int().min(1).nullable(),
  waMessages: z.number().int().min(0),
  qrOrdering: z.boolean(), aggregators: z.boolean(), inventory: z.boolean(), crm: z.boolean(), kds: z.boolean(), ai: z.boolean(),
  /** POS features this plan includes (lib/modules.ts). Missing = worked out from the switches above. */
  modules: z.array(z.enum(MODULES)).optional()
}).transform((l) => {
  // Keep the old switches in step with the ticked features, so every older check agrees with them.
  if (!l.modules) return l
  const has = (m: Module) => l.modules!.includes(m)
  return { ...l, qrOrdering: has('qr'), aggregators: has('online'), inventory: has('inventory'), crm: has('crm'), ai: has('ai'), waMessages: has('whatsapp') ? l.waMessages : 0 }
})
const PlanSchema = z.object({
  name: z.string().trim().min(2).max(40),
  blurb: z.string().max(160).default(''),
  tag: z.string().max(30).nullable().default(null),
  price_monthly: z.number().int().min(0),
  price_yearly: z.number().int().min(0),
  features: z.array(z.string().max(120)).max(20).default([]),
  limits: LimitsSchema,
  is_public: z.boolean().default(true),
  sort: z.number().int().default(0)
})

export default async function adminRoutes(app: FastifyInstance) {
  // ---------------------------------------------------------------- auth
  app.post('/api/admin/auth/login', async (req) => {
    const b = parse(z.object({ email: z.string().email(), password: z.string().min(1).max(200) }), req.body)
    if (!(await allow(`alogin:${b.email.toLowerCase()}`, 8, 900)) || !(await allow(`alogin:ip:${req.ip}`, 30, 900))) throw tooMany()
    const a = await one('SELECT * FROM admins WHERE lower(email) = lower($1)', [b.email])
    if (!a || a.status !== 'active' || !(await verifyPassword(b.password, a.password_hash))) {
      await loginEvent({ kind: 'admin', who: b.email.toLowerCase(), subjectId: a?.id ?? null, ok: false, reason: 'wrong password', req })
      throw unauthorized('Wrong email or password')
    }
    await loginEvent({ kind: 'admin', who: b.email.toLowerCase(), subjectId: a.id, ok: true, req })
    await q('UPDATE admins SET last_login_at = now() WHERE id = $1', [a.id])
    const s = await createSession('admin', a.id, req)
    await audit(null, { actorType: 'admin', actorId: a.id, actorName: a.name, action: 'admin.login', ip: req.ip })
    return { token: s.token, expiresAt: s.expiresAt, admin: { id: a.id, name: a.name, email: a.email, role: a.role } }
  })
  app.get('/api/admin/me', async (req) => {
    const a = await requireAdmin(req)
    return { admin: a, openwa: openwaConfigured() }
  })
  app.post('/api/admin/auth/logout', async (req) => {
    const t = tokenOf(req)
    if (t) await endSession(t)
    return { ok: true }
  })
  app.post('/api/admin/auth/password', async (req) => {
    const a = await requireAdmin(req)
    const b = parse(z.object({ current: z.string(), password: z.string().min(10, 'at least 10 characters').max(200) }), req.body)
    const row = await one('SELECT password_hash FROM admins WHERE id = $1', [a.id])
    if (!(await verifyPassword(b.current, row!.password_hash))) throw unauthorized('Current password is wrong')
    await q('UPDATE admins SET password_hash = $2 WHERE id = $1', [a.id, await hashPassword(b.password)])
    await log(a, req, 'admin.password', null)
    return { ok: true }
  })

  // ---------------------------------------------------------------- overview
  app.get('/api/admin/overview', async (req) => {
    await requireAdmin(req)
    const [counts, mrr, revenue, signups, revenueDays, messagesDays, sales, top, trials, recent, wa, outlets] = await Promise.all([
      q<{ status: string; n: number }>('SELECT status, count(*)::int AS n FROM restaurants GROUP BY status'),
      one<{ mrr: number }>(
        `SELECT COALESCE(sum(CASE WHEN r.billing_cycle = 'yearly' THEN p.price_yearly / 12.0 ELSE p.price_monthly END), 0)::int AS mrr
         FROM restaurants r JOIN plans p ON p.id = r.plan_id WHERE r.status IN ('active','past_due')`
      ),
      one<{ month: number; total: number }>("SELECT COALESCE(sum(amount) FILTER (WHERE paid_at >= date_trunc('month', now())), 0)::int AS month, COALESCE(sum(amount), 0)::int AS total FROM payments WHERE status = 'paid'"),
      q<{ d: string; n: number }>("SELECT to_char(d, 'YYYY-MM-DD') AS d, (SELECT count(*)::int FROM restaurants WHERE created_at::date = d) AS n FROM generate_series(current_date - 29, current_date, '1 day') d"),
      q<{ d: string; n: number }>("SELECT to_char(d, 'YYYY-MM-DD') AS d, (SELECT COALESCE(sum(amount),0)::int FROM payments WHERE status = 'paid' AND paid_at::date = d) AS n FROM generate_series(current_date - 29, current_date, '1 day') d"),
      q<{ d: string; n: number }>("SELECT to_char(d, 'YYYY-MM-DD') AS d, (SELECT count(*)::int FROM wa_messages WHERE status = 'sent' AND sent_at::date = d) AS n FROM generate_series(current_date - 29, current_date, '1 day') d"),
      one<{ net: number; orders: number }>(`SELECT COALESCE(sum(net),0)::int AS net, count(*)::int AS orders FROM (${ORDERS}) x WHERE paid_ms >= $1`, [sinceMs(30)]),
      q(
        `SELECT r.id, r.name, r.city, r.plan_id, COALESCE(sum(x.net),0)::int AS net, count(x.*)::int AS orders
         FROM (${ORDERS}) x JOIN restaurants r ON r.id = x.restaurant_id WHERE x.paid_ms >= $1 GROUP BY r.id ORDER BY net DESC LIMIT 8`,
        [sinceMs(30)]
      ),
      q("SELECT id, name, city, plan_id, trial_ends_at FROM restaurants WHERE status = 'trial' AND trial_ends_at BETWEEN now() AND now() + interval '7 days' ORDER BY trial_ends_at LIMIT 10"),
      q('SELECT r.id, r.name, r.city, r.plan_id, r.status, r.created_at, u.name AS owner, u.mobile FROM restaurants r LEFT JOIN users u ON u.restaurant_id = r.id AND u.role = \'owner\' ORDER BY r.created_at DESC LIMIT 8'),
      one<{ connected: number; total: number; month: number }>(
        "SELECT count(*) FILTER (WHERE status = 'ready')::int AS connected, count(*)::int AS total, (SELECT count(*)::int FROM wa_messages WHERE status = 'sent' AND sent_at >= date_trunc('month', now())) AS month FROM wa_sessions WHERE owner_key <> 'platform'"
      ),
      one<{ total: number; suspended: number }>("SELECT count(*)::int AS total, count(*) FILTER (WHERE status = 'suspended')::int AS suspended FROM outlets")
    ])
    const by = Object.fromEntries(counts.map((c) => [c.status, c.n]))
    return {
      restaurants: { total: counts.reduce((a, c) => a + c.n, 0), trial: by.trial ?? 0, active: by.active ?? 0, past_due: by.past_due ?? 0, suspended: by.suspended ?? 0, cancelled: by.cancelled ?? 0 },
      outlets,
      mrr: mrr?.mrr ?? 0,
      revenue,
      sales30: sales,
      wa,
      series: { signups, revenue: revenueDays, messages: messagesDays },
      top,
      trialsEnding: trials,
      recent,
      platformWa: (await getWa(PLATFORM))?.status ?? 'not_connected'
    }
  })

  /** Subscription revenue: 12 months of payments and signups, plan mix, renewals due and trial conversion. */
  app.get('/api/admin/revenue', async (req) => {
    await requireAdmin(req)
    const [months, mix, due, conversion, methods, mrr] = await Promise.all([
      q<{ m: string; revenue: number; payments: number; signups: number }>(
        `SELECT to_char(m, 'YYYY-MM') AS m,
                (SELECT COALESCE(sum(amount),0)::int FROM payments WHERE status = 'paid' AND date_trunc('month', paid_at) = m) AS revenue,
                (SELECT count(*)::int FROM payments WHERE status = 'paid' AND date_trunc('month', paid_at) = m) AS payments,
                (SELECT count(*)::int FROM restaurants WHERE date_trunc('month', created_at) = m) AS signups
         FROM generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') m`
      ),
      q<{ plan: string; name: string; status: string; n: number }>('SELECT r.plan_id AS plan, p.name, r.status, count(*)::int AS n FROM restaurants r JOIN plans p ON p.id = r.plan_id GROUP BY 1,2,3 ORDER BY 1'),
      q(`SELECT r.id, r.name, r.city, r.plan_id, r.billing_cycle, r.current_period_end, r.status FROM restaurants r
         WHERE r.status IN ('active','past_due') AND r.current_period_end BETWEEN now() - interval '7 days' AND now() + interval '14 days' ORDER BY r.current_period_end LIMIT 20`),
      one<{ trials: number; converted: number }>(
        `SELECT count(*)::int AS trials, count(*) FILTER (WHERE EXISTS (SELECT 1 FROM payments p WHERE p.restaurant_id = r.id AND p.status = 'paid'))::int AS converted
         FROM restaurants r WHERE r.created_at > now() - interval '180 days'`
      ),
      q<{ method: string; n: number; amount: number }>("SELECT method, count(*)::int AS n, COALESCE(sum(amount),0)::int AS amount FROM payments WHERE status = 'paid' GROUP BY 1 ORDER BY 3 DESC"),
      one<{ mrr: number; paying: number }>(
        `SELECT COALESCE(sum(CASE WHEN r.billing_cycle = 'yearly' THEN p.price_yearly / 12.0 ELSE p.price_monthly END), 0)::int AS mrr, count(*) FILTER (WHERE p.price_monthly > 0)::int AS paying
         FROM restaurants r JOIN plans p ON p.id = r.plan_id WHERE r.status IN ('active','past_due')`
      )
    ])
    const sup = await one<{ sales: number; month: number }>("SELECT COALESCE(sum(total) FILTER (WHERE status <> 'cancelled'),0)::int AS sales, COALESCE(sum(total) FILTER (WHERE status <> 'cancelled' AND created_at > date_trunc('month', now())),0)::int AS month FROM store_orders")
    return { months, mix, due, conversion, methods, mrr: mrr?.mrr ?? 0, paying: mrr?.paying ?? 0, arr: (mrr?.mrr ?? 0) * 12, supplies: sup }
  })

  /** How restaurants use guest features: loyalty, Game Zone and delivery apps. */
  app.get('/api/admin/engagement', async (req) => {
    await requireAdmin(req)
    const [guests, loyalty, top, channels, links, games] = await Promise.all([
      one<{ total: number; month: number; app: number }>("SELECT count(*)::int AS total, count(*) FILTER (WHERE created_at > date_trunc('month', now()))::int AS month, count(*) FILTER (WHERE pin_hash IS NOT NULL)::int AS app FROM guests"),
      one<{ issued: number; redeemed: number; stamps: number; gifts: number; used: number; bills: number }>(
        `SELECT (SELECT COALESCE(sum(delta) FILTER (WHERE kind = 'points' AND delta > 0),0)::int FROM guest_ledger) AS issued,
                (SELECT COALESCE(-sum(delta) FILTER (WHERE kind = 'points' AND delta < 0),0)::int FROM guest_ledger) AS redeemed,
                (SELECT COALESCE(sum(delta) FILTER (WHERE kind = 'stamps' AND delta > 0),0)::int FROM guest_ledger) AS stamps,
                (SELECT count(*)::int FROM guest_rewards) AS gifts, (SELECT count(*) FILTER (WHERE used_at IS NOT NULL)::int FROM guest_rewards) AS used,
                (SELECT count(*)::int FROM guest_bills) AS bills`
      ),
      q(`SELECT r.id, r.name, r.city, count(g.*)::int AS guests, COALESCE(sum(g.visits),0)::int AS visits, COALESCE(sum(g.spend),0)::bigint AS spend
         FROM guests g JOIN restaurants r ON r.id = g.restaurant_id GROUP BY r.id ORDER BY guests DESC LIMIT 10`),
      q<{ platform: string; n: number; amount: number }>("SELECT platform, count(*)::int AS n, COALESCE(sum(total),0)::int AS amount FROM channel_orders WHERE created_at > now() - interval '30 days' AND status NOT IN ('rejected','cancelled') GROUP BY 1 ORDER BY 2 DESC"),
      q<{ platform: string; n: number; enabled: number }>('SELECT platform, count(*)::int AS n, count(*) FILTER (WHERE enabled)::int AS enabled FROM channel_links GROUP BY 1 ORDER BY 2 DESC'),
      one<{ plays: number; players: number; points: number; discount: number }>(
        "SELECT (SELECT count(*)::int FROM game_plays WHERE started_at > now() - interval '30 days') AS plays, (SELECT count(*)::int FROM game_wallets) AS players, (SELECT COALESCE(sum(lifetime),0)::int FROM game_wallets) AS points, (SELECT COALESCE(sum(amount),0)::int FROM game_redemptions) AS discount"
      )
    ])
    return { guests, loyalty, top, channels, links, games }
  })

  // ---------------------------------------------------------------- restaurants
  app.get('/api/admin/restaurants', async (req) => {
    await requireAdmin(req)
    const f = parse(Page.extend({ q: z.string().max(100).optional(), status: z.string().max(20).optional(), plan: z.string().max(40).optional(), sort: z.enum(['new', 'old', 'name', 'expiry']).default('new') }), req.query)
    const where: string[] = []
    const vals: unknown[] = []
    if (f.q) {
      vals.push(`%${f.q.toLowerCase()}%`)
      where.push(`(lower(r.name) LIKE $${vals.length} OR lower(r.city) LIKE $${vals.length} OR EXISTS (SELECT 1 FROM users u2 WHERE u2.restaurant_id = r.id AND (lower(u2.email) LIKE $${vals.length} OR u2.mobile LIKE $${vals.length} OR lower(u2.name) LIKE $${vals.length})))`)
    }
    if (f.status) {
      vals.push(f.status)
      where.push(`r.status = $${vals.length}`)
    }
    if (f.plan) {
      vals.push(f.plan)
      where.push(`r.plan_id = $${vals.length}`)
    }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : ''
    const order = { new: 'r.created_at DESC', old: 'r.created_at ASC', name: 'lower(r.name)', expiry: "COALESCE(r.current_period_end, r.trial_ends_at) ASC NULLS LAST" }[f.sort]
    const total = (await one<{ n: number }>(`SELECT count(*)::int AS n FROM restaurants r ${w}`, vals))!.n
    vals.push(f.pageSize, (f.page - 1) * f.pageSize)
    const rows = await q(
      `SELECT r.id, r.name, r.city, r.state, r.type, r.status, r.suspend_reason, r.plan_id, r.billing_cycle, r.trial_ends_at, r.current_period_end, r.wa_quota_override, r.created_at,
         u.name AS owner, u.mobile, u.email,
         (SELECT count(*)::int FROM outlets o WHERE o.restaurant_id = r.id) AS outlets,
         (SELECT status FROM wa_sessions w WHERE w.owner_key = r.id::text) AS wa_status,
         (SELECT max(s.updated_at) FROM sync_docs s JOIN outlets o ON o.id = s.outlet_id WHERE o.restaurant_id = r.id) AS last_active
       FROM restaurants r LEFT JOIN users u ON u.restaurant_id = r.id AND u.role = 'owner' ${w}
       ORDER BY ${order} LIMIT $${vals.length - 1} OFFSET $${vals.length}`,
      vals
    )
    return { total, page: f.page, pageSize: f.pageSize, rows }
  })

  app.get('/api/admin/restaurants/:id', async (req) => {
    await requireAdmin(req)
    const { id } = parse(Uuid, req.params)
    const r = await one('SELECT * FROM restaurants WHERE id = $1', [id])
    if (!r) throw notFound('Restaurant not found')
    const [users, outlets, payments, wa, auditRows, sales, usage] = await Promise.all([
      q('SELECT id, name, email, mobile, role, status, mobile_verified, last_login_at, created_at FROM users WHERE restaurant_id = $1 ORDER BY created_at', [id]),
      q(
        `SELECT o.id, o.name, o.area, o.status, o.suspend_reason, o.created_at,
           (SELECT max(updated_at) FROM sync_docs s WHERE s.outlet_id = o.id) AS last_sync,
           (SELECT count(*)::int FROM sync_docs s WHERE s.outlet_id = o.id AND s.store = 'pos' AND s.coll = 'menu' AND NOT s.deleted) AS menu_items,
           (SELECT count(*)::int FROM sync_docs s WHERE s.outlet_id = o.id AND s.store = 'pos' AND s.coll = 'orders' AND NOT s.deleted) AS orders
         FROM outlets o WHERE o.restaurant_id = $1 ORDER BY o.created_at`,
        [id]
      ),
      q('SELECT * FROM payments WHERE restaurant_id = $1 ORDER BY created_at DESC LIMIT 50', [id]),
      getWa(id),
      q('SELECT * FROM audit_log WHERE restaurant_id = $1 ORDER BY id DESC LIMIT 60', [id]),
      q(
        `SELECT to_char(d, 'YYYY-MM-DD') AS d, COALESCE((SELECT sum(net)::int FROM (${ORDERS}) x WHERE x.restaurant_id = $1 AND to_timestamp(x.paid_ms / 1000)::date = d), 0) AS n
         FROM generate_series(current_date - 29, current_date, '1 day') d`,
        [id]
      ),
      q(
        `SELECT to_char(date_trunc('month', created_at), 'YYYY-MM') AS m, count(*) FILTER (WHERE status = 'sent')::int AS sent, count(*) FILTER (WHERE status = 'failed')::int AS failed
         FROM wa_messages WHERE restaurant_id = $1 AND created_at >= date_trunc('month', now()) - interval '5 months' GROUP BY 1 ORDER BY 1`,
        [id]
      )
    ])
    return { restaurant: r, users, outlets, payments, wa: wa ?? null, quota: await waQuota(id), audit: auditRows, sales, usage }
  })

  app.patch('/api/admin/restaurants/:id', async (req) => {
    const a = await requireAdmin(req, 'support')
    const { id } = parse(Uuid, req.params)
    const b = parse(
      z.object({
        name: z.string().trim().min(2).max(120).optional(), city: z.string().max(80).optional(), state: z.string().max(80).optional(), address: z.string().max(300).optional(),
        type: z.string().max(40).optional(), plan_id: z.string().max(40).optional(), billing_cycle: z.enum(['monthly', 'yearly']).optional(),
        status: z.enum(['trial', 'active', 'past_due', 'cancelled']).optional(),
        trial_ends_at: z.string().datetime().nullable().optional(), current_period_end: z.string().datetime().nullable().optional(),
        wa_quota_override: z.number().int().min(0).max(10_000_000).nullable().optional(), notes: z.string().max(4000).optional()
      }),
      req.body
    )
    if (b.plan_id && !(await allPlans()).some((p) => p.id === b.plan_id)) throw bad('Unknown plan')
    if ((b.plan_id || b.status || b.wa_quota_override !== undefined || b.current_period_end !== undefined) && a.role === 'support') throw forbidden('Changing plans, status or quotas needs the manager role')
    const sets: string[] = []
    const vals: unknown[] = [id]
    for (const [k, v] of Object.entries(b)) {
      if (v === undefined) continue
      vals.push(v)
      sets.push(`${k} = $${vals.length}`)
    }
    if (!sets.length) return { ok: true }
    if (b.status) sets.push('suspend_reason = NULL')
    const before = await one('SELECT name, plan_id, status, trial_ends_at, current_period_end, wa_quota_override FROM restaurants WHERE id = $1', [id])
    if (!before) throw notFound('Restaurant not found')
    await q(`UPDATE restaurants SET ${sets.join(', ')}, updated_at = now() WHERE id = $1`, vals)
    await bustRestaurant(id)
    await log(a, req, 'restaurant.update', id, before.name, { before, after: b })
    return { ok: true }
  })

  app.post('/api/admin/restaurants/:id/suspend', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const { id } = parse(Uuid, req.params)
    const { reason } = parse(z.object({ reason: z.string().trim().min(3).max(300) }), req.body)
    const r = await one<{ name: string }>("UPDATE restaurants SET status = 'suspended', suspend_reason = $2, updated_at = now() WHERE id = $1 RETURNING name", [id, reason])
    if (!r) throw notFound('Restaurant not found')
    await bustRestaurant(id)
    await log(a, req, 'restaurant.suspend', id, r.name, { reason })
    return { ok: true }
  })

  app.post('/api/admin/restaurants/:id/activate', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const { id } = parse(Uuid, req.params)
    const r = await one<{ name: string; status: string }>(
      `UPDATE restaurants SET status = CASE WHEN current_period_end IS NOT NULL AND current_period_end > now() THEN 'active' WHEN trial_ends_at IS NOT NULL AND trial_ends_at > now() THEN 'trial' ELSE 'active' END,
         suspend_reason = NULL, updated_at = now() WHERE id = $1 RETURNING name, status`,
      [id]
    )
    if (!r) throw notFound('Restaurant not found')
    await bustRestaurant(id)
    await log(a, req, 'restaurant.activate', id, r.name, { status: r.status })
    return { ok: true, status: r.status }
  })

  app.post('/api/admin/restaurants/:id/extend', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const { id } = parse(Uuid, req.params)
    const b = parse(z.object({ days: z.number().int().min(1).max(3650), what: z.enum(['trial', 'period']) }), req.body)
    const col = b.what === 'trial' ? 'trial_ends_at' : 'current_period_end'
    const r = await one<{ name: string }>(
      `UPDATE restaurants SET ${col} = GREATEST(COALESCE(${col}, now()), now()) + ($2 || ' days')::interval,
         status = CASE WHEN status IN ('suspended','cancelled') THEN status WHEN $3 = 'trial' THEN 'trial' ELSE 'active' END, updated_at = now()
       WHERE id = $1 RETURNING name`,
      [id, String(b.days), b.what]
    )
    if (!r) throw notFound('Restaurant not found')
    await bustRestaurant(id)
    await log(a, req, `restaurant.extend_${b.what}`, id, r.name, { days: b.days })
    return { ok: true }
  })

  /** Permanently deletes a restaurant and all its data. Owner admins only, with the name typed to confirm. */
  app.post('/api/admin/restaurants/:id/delete', async (req) => {
    const a = await requireAdmin(req, 'owner')
    const { id } = parse(Uuid, req.params)
    const { confirm } = parse(z.object({ confirm: z.string() }), req.body)
    const r = await one<{ name: string }>('SELECT name FROM restaurants WHERE id = $1', [id])
    if (!r) throw notFound('Restaurant not found')
    if (confirm.trim() !== r.name) throw bad('Type the restaurant name exactly to confirm')
    await disconnectWa(id).catch(() => {})
    const users = await q<{ id: string }>('SELECT id FROM users WHERE restaurant_id = $1', [id])
    for (const u of users) await endAllSessions(u.id)
    await q('DELETE FROM restaurants WHERE id = $1', [id])
    await q("DELETE FROM wa_sessions WHERE owner_key = $1", [id])
    await bustRestaurant(id)
    await log(a, req, 'restaurant.delete', null, r.name, { id })
    return { ok: true }
  })

  // ---------------------------------------------------------------- outlets
  app.get('/api/admin/outlets', async (req) => {
    await requireAdmin(req)
    const f = parse(Page.extend({ q: z.string().max(100).optional(), status: z.string().max(20).optional() }), req.query)
    const where: string[] = []
    const vals: unknown[] = []
    if (f.q) {
      vals.push(`%${f.q.toLowerCase()}%`)
      where.push(`(lower(o.name) LIKE $1 OR lower(o.area) LIKE $1 OR lower(r.name) LIKE $1)`)
    }
    if (f.status) {
      vals.push(f.status)
      where.push(`o.status = $${vals.length}`)
    }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : ''
    const total = (await one<{ n: number }>(`SELECT count(*)::int AS n FROM outlets o JOIN restaurants r ON r.id = o.restaurant_id ${w}`, vals))!.n
    vals.push(sinceMs(30), f.pageSize, (f.page - 1) * f.pageSize)
    const n = vals.length
    const rows = await q(
      `SELECT o.id, o.name, o.area, o.status, o.suspend_reason, o.created_at, r.id AS restaurant_id, r.name AS restaurant, r.status AS restaurant_status, r.plan_id,
         (SELECT max(updated_at) FROM sync_docs s WHERE s.outlet_id = o.id) AS last_sync,
         (SELECT COALESCE(sum(net),0)::int FROM (${ORDERS}) x WHERE x.outlet_id = o.id AND x.paid_ms >= $${n - 2}) AS sales30
       FROM outlets o JOIN restaurants r ON r.id = o.restaurant_id ${w} ORDER BY o.created_at DESC LIMIT $${n - 1} OFFSET $${n}`,
      vals
    )
    return { total, page: f.page, pageSize: f.pageSize, rows }
  })

  app.patch('/api/admin/outlets/:id', async (req) => {
    const a = await requireAdmin(req, 'support')
    const { id } = parse(Uuid, req.params)
    const b = parse(z.object({ name: z.string().trim().min(2).max(120).optional(), area: z.string().max(120).optional(), status: z.enum(['active', 'suspended']).optional(), suspend_reason: z.string().max(300).nullable().optional() }), req.body)
    if (b.status && a.role === 'support') throw forbidden('Suspending an outlet needs the manager role')
    if (b.status === 'suspended' && !b.suspend_reason) throw bad('Give a reason for the suspension')
    const o = await one<{ name: string; restaurant_id: string }>(
      `UPDATE outlets SET name = COALESCE($2, name), area = COALESCE($3, area), status = COALESCE($4, status),
         suspend_reason = CASE WHEN COALESCE($4, status) = 'active' THEN NULL ELSE COALESCE($5, suspend_reason) END WHERE id = $1 RETURNING name, restaurant_id`,
      [id, b.name ?? null, b.area ?? null, b.status ?? null, b.suspend_reason ?? null]
    )
    if (!o) throw notFound('Outlet not found')
    await log(a, req, b.status ? `outlet.${b.status === 'active' ? 'activate' : 'suspend'}` : 'outlet.update', o.restaurant_id, o.name, b)
    return { ok: true }
  })

  // ---------------------------------------------------------------- users (restaurant logins)
  app.get('/api/admin/users', async (req) => {
    await requireAdmin(req)
    const f = parse(Page.extend({ q: z.string().max(100).optional() }), req.query)
    const vals: unknown[] = []
    let w = ''
    if (f.q) {
      vals.push(`%${f.q.toLowerCase()}%`)
      w = 'WHERE lower(u.name) LIKE $1 OR lower(u.email) LIKE $1 OR u.mobile LIKE $1 OR lower(r.name) LIKE $1'
    }
    const total = (await one<{ n: number }>(`SELECT count(*)::int AS n FROM users u JOIN restaurants r ON r.id = u.restaurant_id ${w}`, vals))!.n
    vals.push(f.pageSize, (f.page - 1) * f.pageSize)
    const rows = await q(
      `SELECT u.id, u.name, u.email, u.mobile, u.role, u.status, u.mobile_verified, u.last_login_at, u.created_at, r.id AS restaurant_id, r.name AS restaurant
       FROM users u JOIN restaurants r ON r.id = u.restaurant_id ${w} ORDER BY u.created_at DESC LIMIT $${vals.length - 1} OFFSET $${vals.length}`,
      vals
    )
    return { total, page: f.page, pageSize: f.pageSize, rows }
  })

  app.patch('/api/admin/users/:id', async (req) => {
    const a = await requireAdmin(req, 'support')
    const { id } = parse(Uuid, req.params)
    const b = parse(z.object({ status: z.enum(['active', 'disabled']).optional(), name: z.string().trim().min(2).max(80).optional(), email: z.string().email().optional(), password: z.string().min(8).max(200).optional() }), req.body)
    const u = await one<{ id: string; name: string; restaurant_id: string }>('SELECT id, name, restaurant_id FROM users WHERE id = $1', [id])
    if (!u) throw notFound('User not found')
    try {
      await q('UPDATE users SET status = COALESCE($2, status), name = COALESCE($3, name), email = COALESCE($4, email) WHERE id = $1', [id, b.status ?? null, b.name ?? null, b.email?.toLowerCase() ?? null])
    } catch (e) {
      if ((e as { code?: string }).code === '23505') throw conflict('That email is used by another account')
      throw e
    }
    if (b.password) await q('UPDATE users SET password_hash = $2 WHERE id = $1', [id, await hashPassword(b.password)])
    if (b.password || b.status === 'disabled') await endAllSessions(id)
    await log(a, req, 'user.update', u.restaurant_id, u.name, { ...b, password: b.password ? 'changed' : undefined })
    return { ok: true }
  })

  app.post('/api/admin/users/:id/logout-all', async (req) => {
    const a = await requireAdmin(req, 'support')
    const { id } = parse(Uuid, req.params)
    const u = await one<{ name: string; restaurant_id: string }>('SELECT name, restaurant_id FROM users WHERE id = $1', [id])
    if (!u) throw notFound('User not found')
    await endAllSessions(id)
    await log(a, req, 'user.logout_all', u.restaurant_id, u.name)
    return { ok: true }
  })

  // ---------------------------------------------------------------- plans and pricing
  app.get('/api/admin/plans', async (req) => {
    await requireAdmin(req)
    const counts = await q<{ plan_id: string; n: number }>("SELECT plan_id, count(*)::int AS n FROM restaurants WHERE status <> 'cancelled' GROUP BY plan_id")
    const by = Object.fromEntries(counts.map((c) => [c.plan_id, c.n]))
    return (await q('SELECT * FROM plans ORDER BY archived, sort, price_monthly')).map((p) => ({ ...withModules(p as Plan), restaurants: by[p.id] ?? 0 }))
  })

  app.post('/api/admin/plans', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const b = parse(PlanSchema.extend({ id: z.string().regex(/^[a-z][a-z0-9-]{1,30}$/, 'lowercase letters, numbers and dashes') }), req.body)
    if (await one('SELECT 1 FROM plans WHERE id = $1', [b.id])) throw conflict('A plan with this id already exists')
    await q('INSERT INTO plans (id, name, blurb, tag, price_monthly, price_yearly, features, limits, is_public, sort) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [
      b.id, b.name, b.blurb, b.tag, b.price_monthly, b.price_yearly, JSON.stringify(b.features), JSON.stringify(b.limits), b.is_public, b.sort
    ])
    await bustPlans()
    await log(a, req, 'plan.create', null, b.name, b)
    return { ok: true }
  })

  app.patch('/api/admin/plans/:id', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const { id } = parse(z.object({ id: z.string() }), req.params)
    const b = parse(PlanSchema.partial().extend({ archived: z.boolean().optional() }), req.body)
    const before = await one('SELECT * FROM plans WHERE id = $1', [id])
    if (!before) throw notFound('Plan not found')
    const m = { ...before, ...b }
    await q('UPDATE plans SET name=$2, blurb=$3, tag=$4, price_monthly=$5, price_yearly=$6, features=$7, limits=$8, is_public=$9, sort=$10, archived=$11, updated_at=now() WHERE id=$1', [
      id, m.name, m.blurb, m.tag, m.price_monthly, m.price_yearly, JSON.stringify(m.features), JSON.stringify(m.limits), m.is_public, m.sort, m.archived
    ])
    await bustPlans()
    const affected = await q<{ id: string }>('SELECT id FROM restaurants WHERE plan_id = $1', [id])
    for (const r of affected) await bustRestaurant(r.id)
    await log(a, req, 'plan.update', null, m.name, { before: { price_monthly: before.price_monthly, price_yearly: before.price_yearly, limits: before.limits }, after: b })
    return { ok: true }
  })

  // ---------------------------------------------------------------- payments
  app.get('/api/admin/payments', async (req) => {
    await requireAdmin(req)
    const f = parse(Page.extend({ status: z.string().max(20).optional(), restaurant: z.string().uuid().optional() }), req.query)
    const where: string[] = []
    const vals: unknown[] = []
    if (f.status) {
      vals.push(f.status)
      where.push(`p.status = $${vals.length}`)
    }
    if (f.restaurant) {
      vals.push(f.restaurant)
      where.push(`p.restaurant_id = $${vals.length}`)
    }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : ''
    const total = (await one<{ n: number }>(`SELECT count(*)::int AS n FROM payments p ${w}`, vals))!.n
    const sums = await one<{ paid: number; month: number }>(`SELECT COALESCE(sum(amount) FILTER (WHERE status = 'paid'),0)::int AS paid, COALESCE(sum(amount) FILTER (WHERE status = 'paid' AND paid_at >= date_trunc('month', now())),0)::int AS month FROM payments p ${w}`, vals)
    vals.push(f.pageSize, (f.page - 1) * f.pageSize)
    const rows = await q(`SELECT p.*, r.name AS restaurant FROM payments p JOIN restaurants r ON r.id = p.restaurant_id ${w} ORDER BY p.created_at DESC LIMIT $${vals.length - 1} OFFSET $${vals.length}`, vals)
    return { total, page: f.page, pageSize: f.pageSize, rows, sums }
  })

  /** Record a payment taken outside Cashfree (UPI, bank transfer, cash) and extend the plan. */
  app.post('/api/admin/payments', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const b = parse(
      z.object({ restaurantId: z.string().uuid(), planId: z.string(), cycle: z.enum(['monthly', 'yearly']).optional(), months: z.number().int().min(1).max(120).optional(), amount: z.number().int().min(0).optional(), method: z.enum(['upi', 'bank', 'cash', 'cheque', 'cashfree', 'free']), note: z.string().max(300).default('') }),
      req.body
    )
    const plan = (await allPlans()).find((p) => p.id === b.planId)
    if (!plan) throw bad('Unknown plan')
    // Admin can record any length (offline deals); the app itself only sells the terms in planTerms.
    const months = b.months ?? (b.cycle === 'monthly' ? 1 : 12)
    const gstPct = (await settings()).gstOnSubscription ?? 18
    const base = Math.round((yearPrice(plan) * months) / 12)
    const amount = b.amount ?? base + Math.round((base * gstPct) / 100)
    const r = await one<{ name: string }>('SELECT name FROM restaurants WHERE id = $1', [b.restaurantId])
    if (!r) throw notFound('Restaurant not found')
    await tx(async (c) => {
      const p = await one<{ id: string }>('INSERT INTO payments (restaurant_id, plan_id, cycle, months, amount, method, note, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id', [b.restaurantId, b.planId, months >= 12 ? 'yearly' : 'monthly', months, amount, b.method, b.note, a.name], c)
      await activatePayment(c, p!.id, { actor: `${a.name} (manual)` })
    })
    await log(a, req, 'payment.manual', b.restaurantId, r.name, { amount, plan: b.planId, months, method: b.method })
    return { ok: true }
  })

  app.post('/api/admin/payments/:id/refund', async (req) => {
    const a = await requireAdmin(req, 'owner')
    const { id } = parse(Uuid, req.params)
    const p = await one<{ restaurant_id: string; amount: number }>("UPDATE payments SET status = 'refunded' WHERE id = $1 AND status = 'paid' RETURNING restaurant_id, amount", [id])
    if (!p) throw bad('Only paid payments can be marked refunded')
    await log(a, req, 'payment.refund', p.restaurant_id, id, { amount: p.amount, note: 'Marked refunded. Refund the money from the Cashfree dashboard or your bank.' })
    return { ok: true }
  })

  // ---------------------------------------------------------------- WhatsApp
  app.get('/api/admin/wa', async (req) => {
    await requireAdmin(req)
    const rows = await q(
      `SELECT r.id, r.name, r.plan_id, r.status AS restaurant_status, r.wa_quota_override, p.limits->>'waMessages' AS plan_quota,
         w.status, w.phone, w.push_name, w.connected_at, w.updated_at,
         (SELECT count(*)::int FROM wa_messages m WHERE m.owner_key = r.id::text AND m.status = 'sent' AND m.created_at >= date_trunc('month', now())) AS sent_month,
         (SELECT count(*)::int FROM wa_messages m WHERE m.owner_key = r.id::text AND m.status = 'failed' AND m.created_at >= date_trunc('month', now())) AS failed_month,
         (SELECT count(*)::int FROM wa_messages m WHERE m.owner_key = r.id::text AND m.status IN ('queued','sending')) AS queued
       FROM restaurants r JOIN plans p ON p.id = r.plan_id LEFT JOIN wa_sessions w ON w.owner_key = r.id::text
       ORDER BY (w.status = 'ready') DESC NULLS LAST, sent_month DESC, r.name LIMIT 1000`
    )
    const platform = await refreshWa(PLATFORM).catch(() => getWa(PLATFORM))
    return { configured: openwaConfigured(), month: ym(), platform: platform ?? null, platformSentMonth: await waUsed(PLATFORM), rows }
  })

  app.get('/api/admin/wa/messages', async (req) => {
    await requireAdmin(req)
    const f = parse(Page.extend({ restaurant: z.string().max(40).optional(), status: z.string().max(20).optional(), kind: z.string().max(30).optional() }), req.query)
    const where: string[] = []
    const vals: unknown[] = []
    if (f.restaurant) {
      vals.push(f.restaurant)
      where.push(`m.owner_key = $${vals.length}`)
    }
    if (f.status) {
      vals.push(f.status)
      where.push(`m.status = $${vals.length}`)
    }
    if (f.kind) {
      vals.push(f.kind)
      where.push(`m.kind = $${vals.length}`)
    }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : ''
    const total = (await one<{ n: number }>(`SELECT count(*)::int AS n FROM wa_messages m ${w}`, vals))!.n
    vals.push(f.pageSize, (f.page - 1) * f.pageSize)
    const rows = await q(
      `SELECT m.id, m.owner_key, m.to_phone, left(m.body, 300) AS body, m.kind, m.status, m.error, m.attempts, m.created_at, m.sent_at, r.name AS restaurant
       FROM wa_messages m LEFT JOIN restaurants r ON r.id = m.restaurant_id ${w} ORDER BY m.id DESC LIMIT $${vals.length - 1} OFFSET $${vals.length}`,
      vals
    )
    return { total, page: f.page, pageSize: f.pageSize, rows }
  })

  app.post('/api/admin/wa/messages/:id/retry', async (req) => {
    const a = await requireAdmin(req, 'support')
    const { id } = parse(z.object({ id: z.coerce.number().int() }), req.params)
    const m = await one("UPDATE wa_messages SET status = 'queued', attempts = 0, send_after = now(), error = NULL WHERE id = $1 AND status = 'failed' RETURNING owner_key", [id])
    if (!m) throw bad('Only failed messages can be retried')
    await log(a, req, 'wa.retry', null, String(id))
    return { ok: true }
  })

  const ownerParam = z.object({ owner: z.string().regex(/^(platform|[0-9a-f-]{36})$/) })

  app.post('/api/admin/wa/:owner/connect', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const { owner } = parse(ownerParam, req.params)
    const row = await connectWa(owner, owner === PLATFORM ? null : owner)
    await log(a, req, 'wa.connect', owner === PLATFORM ? null : owner, owner)
    return { status: row.status, phone: row.phone }
  })
  app.get('/api/admin/wa/:owner/qr', async (req) => {
    await requireAdmin(req, 'manager')
    const { owner } = parse(ownerParam, req.params)
    const r = await waQr(owner)
    const row = r.status === 'ready' ? await refreshWa(owner) : undefined
    return { ...r, phone: row?.phone ?? null }
  })
  app.post('/api/admin/wa/:owner/disconnect', async (req) => {
    const a = await requireAdmin(req, 'manager')
    const { owner } = parse(ownerParam, req.params)
    await disconnectWa(owner)
    await log(a, req, 'wa.disconnect', owner === PLATFORM ? null : owner, owner)
    return { ok: true }
  })
  app.post('/api/admin/wa/:owner/test', async (req) => {
    const a = await requireAdmin(req, 'support')
    const { owner } = parse(ownerParam, req.params)
    const b = parse(z.object({ to: z.string(), text: z.string().min(1).max(1000) }), req.body)
    const r = await enqueueWa({ owner, restaurantId: owner === PLATFORM ? null : owner, to: b.to, body: b.text, kind: 'test' })
    await log(a, req, 'wa.test', owner === PLATFORM ? null : owner, b.to)
    return r
  })

  // ---------------------------------------------------------------- audit
  app.get('/api/admin/audit', async (req) => {
    await requireAdmin(req)
    const f = parse(Page.extend({ q: z.string().max(100).optional(), actor: z.string().max(20).optional(), restaurant: z.string().uuid().optional() }), req.query)
    const where: string[] = []
    const vals: unknown[] = []
    if (f.q) {
      vals.push(`%${f.q.toLowerCase()}%`)
      where.push(`(lower(a.action) LIKE $${vals.length} OR lower(COALESCE(a.target,'')) LIKE $${vals.length} OR lower(COALESCE(a.actor_name,'')) LIKE $${vals.length})`)
    }
    if (f.actor) {
      vals.push(f.actor)
      where.push(`a.actor_type = $${vals.length}`)
    }
    if (f.restaurant) {
      vals.push(f.restaurant)
      where.push(`a.restaurant_id = $${vals.length}`)
    }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : ''
    const total = (await one<{ n: number }>(`SELECT count(*)::int AS n FROM audit_log a ${w}`, vals))!.n
    vals.push(f.pageSize, (f.page - 1) * f.pageSize)
    const rows = await q(`SELECT a.*, r.name AS restaurant FROM audit_log a LEFT JOIN restaurants r ON r.id = a.restaurant_id ${w} ORDER BY a.id DESC LIMIT $${vals.length - 1} OFFSET $${vals.length}`, vals)
    return { total, page: f.page, pageSize: f.pageSize, rows }
  })

  // ---------------------------------------------------------------- platform settings
  app.get('/api/admin/settings', async (req) => {
    await requireAdmin(req)
    const { subscriptionCashfree: _hidden, ...rest } = await settings()
    return rest
  })

  // ---------------------------------------------------------------- BiteChez's own Cashfree account (plan subscriptions)
  const cfView = async () => {
    const a = await cashfreeAccount()
    const saved = (await settings()).subscriptionCashfree
    return { source: a.source, appId: a.appId, env: a.env, secret: a.secretKey ? mask(a.secretKey) : '', savedAt: saved?.savedAt ?? null, savedBy: saved?.savedBy ?? null, webhookUrl: `${config.publicUrl}/api/billing/webhook` }
  }
  app.get('/api/admin/payment-account', async (req) => {
    await requireAdmin(req)
    return cfView()
  })
  app.put('/api/admin/payment-account', async (req) => {
    const a = await requireAdmin(req, 'owner')
    const b = parse(z.object({ appId: z.string().trim().min(6).max(120), secretKey: z.string().trim().min(10).max(300), env: z.enum(['production', 'sandbox']) }), req.body)
    // Check the keys with Cashfree before saving: a wrong key would block every signup payment.
    const base = cfBaseFor({ env: b.env, apiUrl: config.cashfree.apiUrl })
    const r = await fetch(`${base}/orders/bc_keycheck_${Date.now()}`, { headers: { 'x-api-version': '2023-08-01', 'x-client-id': b.appId, 'x-client-secret': b.secretKey }, signal: AbortSignal.timeout(15_000) }).catch(() => null)
    if (!r) throw new HttpError(502, 'payment_gateway', 'Could not reach Cashfree to check the keys. Try again.')
    if (r.status === 401 || r.status === 403) throw bad(`Cashfree did not accept these ${b.env} keys. Check the App ID and Secret key.`)
    const value = { appId: b.appId, secretEnc: encrypt(b.secretKey), env: b.env, savedAt: new Date().toISOString(), savedBy: a.name }
    await q("INSERT INTO platform_settings (key, value) VALUES ('subscriptionCashfree',$1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [JSON.stringify(value)])
    await bustSettings()
    await log(a, req, 'payments.account', null, undefined, { appId: b.appId, env: b.env })
    return cfView()
  })
  app.delete('/api/admin/payment-account', async (req) => {
    const a = await requireAdmin(req, 'owner')
    await q("DELETE FROM platform_settings WHERE key = 'subscriptionCashfree'")
    await bustSettings()
    await log(a, req, 'payments.account.remove', null)
    return cfView()
  })
  app.put('/api/admin/settings', async (req) => {
    const a = await requireAdmin(req, 'owner')
    const b = parse(
      z.object({
        trialDays: z.number().int().min(0).max(365).optional(),
        signupEnabled: z.boolean().optional(),
        defaultPlan: z.string().max(40).optional(),
        supportPhone: z.string().max(20).optional(),
        supportEmail: z.string().max(160).optional(),
        announcement: z.object({ text: z.string().max(300), tone: z.enum(['info', 'warn', 'success']), active: z.boolean() }).optional(),
        waPacing: z.object({ minGapSec: z.number().min(1).max(120), maxGapSec: z.number().min(1).max(300), dailyCapNewNumber: z.number().int().min(1).max(100000) }).optional(),
        gstOnSubscription: z.number().min(0).max(40).optional(),
        planTerms: z.object({
          months: z.array(z.number().int().min(12).max(120)).min(1).max(8),
          discounts: z.record(z.string().regex(/^\d{1,3}$/), z.number().min(0).max(90)),
          oneMonth: z.object({ enabled: z.boolean(), price: z.number().int().min(0).max(1_000_000) }).optional()
        }).optional()
      }),
      req.body
    )
    if (b.defaultPlan && !(await allPlans()).some((p) => p.id === b.defaultPlan)) throw bad('Unknown plan')
    for (const [k, v] of Object.entries(b)) if (v !== undefined) await q('INSERT INTO platform_settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value', [k, JSON.stringify(v)])
    await bustSettings()
    await log(a, req, 'settings.update', null, undefined, b)
    return settings()
  })

  // ---------------------------------------------------------------- admin team
  app.get('/api/admin/admins', async (req) => {
    await requireAdmin(req, 'owner')
    return q('SELECT id, name, email, role, status, last_login_at, created_at FROM admins ORDER BY created_at')
  })
  app.post('/api/admin/admins', async (req) => {
    const a = await requireAdmin(req, 'owner')
    const b = parse(z.object({ name: z.string().trim().min(2).max(80), email: z.string().email(), password: z.string().min(10, 'at least 10 characters').max(200), role: z.enum(['owner', 'manager', 'support', 'viewer']) }), req.body)
    if (await one('SELECT 1 FROM admins WHERE lower(email) = lower($1)', [b.email])) throw conflict('An admin with this email exists')
    await q('INSERT INTO admins (name, email, password_hash, role) VALUES ($1,$2,$3,$4)', [b.name, b.email.toLowerCase(), await hashPassword(b.password), b.role])
    await log(a, req, 'admin.create', null, b.email, { role: b.role })
    return { ok: true }
  })
  app.patch('/api/admin/admins/:id', async (req) => {
    const a = await requireAdmin(req, 'owner')
    const { id } = parse(Uuid, req.params)
    const b = parse(z.object({ role: z.enum(['owner', 'manager', 'support', 'viewer']).optional(), status: z.enum(['active', 'disabled']).optional(), password: z.string().min(10).max(200).optional() }), req.body)
    if (id === a.id && (b.status === 'disabled' || (b.role && b.role !== 'owner'))) throw bad('You cannot disable or demote yourself')
    const row = await one<{ email: string }>('UPDATE admins SET role = COALESCE($2, role), status = COALESCE($3, status) WHERE id = $1 RETURNING email', [id, b.role ?? null, b.status ?? null])
    if (!row) throw notFound('Admin not found')
    if (b.password) await q('UPDATE admins SET password_hash = $2 WHERE id = $1', [id, await hashPassword(b.password)])
    if (b.password || b.status === 'disabled') await endAllSessions(id)
    await log(a, req, 'admin.update', null, row.email, { ...b, password: b.password ? 'changed' : undefined })
    return { ok: true }
  })
}
