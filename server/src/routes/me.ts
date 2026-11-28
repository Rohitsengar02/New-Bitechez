import { cashfreeAccount } from '../lib/subpay.js'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { q, one, tx } from '../db.js'
import { parse, forbidden, notFound, tooMany, conflict } from '../lib/http.js'
import { findTaken, identityHashes } from '../lib/identity.js'
import { requireUser, endAllSessions } from '../lib/auth.js'
import { verifyPassword, sha256 } from '../lib/security.js'
import { allow } from '../redis.js'
import { planById, restaurantGate, accessState, waQuota, settings, bustRestaurant, audit, oneMonthOffer } from '../lib/platform.js'
import { getWa, disconnectWa } from '../lib/wa.js'
import { withModules } from '../lib/modules.js'

/** Everything the POS needs after sign-in: who you are, your restaurant, outlets, plan, limits and status. */
export async function bootstrap(userId: string) {
  const u = await one('SELECT id, name, email, mobile, role, mobile_verified, restaurant_id, created_at FROM users WHERE id = $1', [userId])
  if (!u) throw notFound('User not found')
  const r = await one(
    'SELECT id, name, type, cuisines, seats, address, city, state, pincode, business, setup, status, suspend_reason, plan_id, billing_cycle, trial_ends_at, current_period_end, wa_quota_override, created_at FROM restaurants WHERE id = $1',
    [u.restaurant_id]
  )
  const outlets = await q('SELECT id, name, area, address, phone, gstin, status, suspend_reason, created_at FROM outlets WHERE restaurant_id = $1 ORDER BY created_at', [u.restaurant_id])
  const plan = await planById(r!.plan_id)
  const gate = await restaurantGate(r!.id)
  const wa = await getWa(r!.id)
  const s = await settings()
  return {
    user: { id: u.id, name: u.name, email: u.email, mobile: u.mobile, role: u.role, mobileVerified: u.mobile_verified },
    restaurant: { ...r, trial_ends_at: r!.trial_ends_at?.getTime() ?? null, current_period_end: r!.current_period_end?.getTime() ?? null, created_at: r!.created_at.getTime() },
    outlets,
    plan: plan ? withModules(plan) : null,
    access: gate ? accessState(gate) : { ok: false, reason: 'Restaurant not found' },
    oneMonth: await oneMonthOffer(r!.id),
    wa: { status: wa?.status ?? 'not_connected', phone: wa?.phone ?? null, ...(await waQuota(r!.id)) },
    platform: { announcement: s.announcement, supportPhone: s.supportPhone, supportEmail: s.supportEmail, payments: (await cashfreeAccount()).source !== 'none' }
  }
}

export default async function meRoutes(app: FastifyInstance) {
  app.get('/api/me', async (req) => bootstrap((await requireUser(req)).id))

  /**
   * Delete the restaurant account and all of its data (required by Google Play and the App Store).
   * Owner only, confirmed with the password. Paid subscription invoices are kept in a minimal record for tax law.
   */
  app.post('/api/me/delete-account', async (req) => {
    const user = await requireUser(req)
    if (user.role !== 'owner') throw forbidden('Only the owner can delete the restaurant account')
    if (!(await allow(`delacct:${user.id}`, 5, 3600))) throw tooMany()
    const b = parse(z.object({ password: z.string().min(1).max(200), confirm: z.literal('DELETE'), reason: z.string().max(500).default('') }), req.body)
    const row = await one<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [user.id])
    if (!row || !(await verifyPassword(b.password, row.password_hash))) throw forbidden('Wrong password', 'wrong_password')
    const r = await one<{ id: string; name: string; business: Record<string, string> | null }>('SELECT id, name, business FROM restaurants WHERE id = $1', [user.restaurantId])
    if (!r) throw notFound('Restaurant not found')
    const users = await q<{ id: string }>('SELECT id FROM users WHERE restaurant_id = $1', [r.id])
    await disconnectWa(r.id).catch(() => {})
    await tx(async (c) => {
      const inv = await q("SELECT id, plan_id, cycle, amount, currency, paid_at, period_start, period_end FROM payments WHERE restaurant_id = $1 AND status IN ('paid','refunded')", [r.id], c)
      // One-way hashes of the owner's details, so a new sign-up with them gets no second free trial.
      const ids = identityHashes({ mobile: user.mobile, email: user.email, gstin: r.business?.gstin, pan: r.business?.pan || (r.business?.gstin ?? '').slice(2, 12), fssai: r.business?.fssai })
      await q('INSERT INTO deleted_accounts (restaurant_id, restaurant, owner_email_sha, reason, invoices, ids_sha) VALUES ($1,$2,$3,$4,$5,$6)', [r.id, r.name, sha256(user.email.toLowerCase()), b.reason, JSON.stringify(inv), ids], c)
      await q('DELETE FROM restaurants WHERE id = $1', [r.id], c)
      await audit(c, { actorType: 'user', actorId: user.id, actorName: user.name, restaurantId: null, action: 'account.deleted', target: r.id, detail: { restaurant: r.name }, ip: req.ip })
    })
    for (const u of users) await endAllSessions(u.id)
    await bustRestaurant(r.id)
    return { ok: true }
  })

  app.patch('/api/me/restaurant', async (req) => {
    const user = await requireUser(req)
    if (user.role !== 'owner') throw forbidden('Only the owner can change restaurant details')
    const b = parse(
      z.object({
        name: z.string().trim().min(2).max(120).optional(), address: z.string().max(300).optional(), city: z.string().max(80).optional(),
        state: z.string().max(80).optional(), pincode: z.string().max(10).optional(), seats: z.coerce.number().int().min(0).max(5000).optional(),
        type: z.string().max(40).optional(), cuisines: z.array(z.string().max(40)).max(20).optional(),
        business: z.record(z.string(), z.unknown()).optional()
      }),
      req.body
    )
    if (b.business) {
      const bz = b.business as Record<string, unknown>
      const str = (k: string) => (typeof bz[k] === 'string' ? (bz[k] as string) : undefined)
      const taken = await findTaken({ gstin: str('gstin'), pan: str('pan'), fssai: str('fssai') }, undefined, user.restaurantId)
      if (taken) throw conflict(taken.message.replace(' Log in to it, or contact', ' Contact'), taken.code)
    }
    const sets: string[] = []
    const vals: unknown[] = [user.restaurantId]
    for (const [k, v] of Object.entries(b)) {
      if (v === undefined) continue
      vals.push(k === 'business' ? JSON.stringify(v) : v)
      sets.push(k === 'business' ? `business = business || $${vals.length}::jsonb` : `${k} = $${vals.length}`)
    }
    if (sets.length) await q(`UPDATE restaurants SET ${sets.join(', ')}, updated_at = now() WHERE id = $1`, vals)
    await bustRestaurant(user.restaurantId)
    await audit(null, { actorType: 'user', actorId: user.id, actorName: user.name, restaurantId: user.restaurantId, action: 'restaurant.update', detail: b, ip: req.ip })
    return bootstrap(user.id)
  })

  const OutletBody = {
    name: z.string().trim().min(2).max(120),
    area: z.string().trim().max(120),
    address: z.string().trim().max(300),
    phone: z.string().trim().max(20),
    gstin: z.string().trim().toUpperCase().regex(/^$|^\d{2}[A-Z0-9]{13}$/, 'GSTIN should be 15 characters, like 27ABCDE1234F1Z5')
  }

  app.post('/api/me/outlets', async (req) => {
    const user = await requireUser(req)
    if (user.role !== 'owner') throw forbidden('Only the owner can add outlets')
    const b = parse(
      z.object({
        name: OutletBody.name,
        area: OutletBody.area.default(''),
        address: OutletBody.address.default(''),
        phone: OutletBody.phone.default(''),
        gstin: OutletBody.gstin.default(''),
        copyFrom: z.string().uuid().optional(),
        copy: z.array(z.enum(['menu', 'tables', 'team', 'printers', 'settings'])).max(5).default([])
      }),
      req.body
    )
    const r = await restaurantGate(user.restaurantId)
    const plan = await planById(r!.plan_id)
    const n = (await one<{ n: number }>('SELECT count(*)::int AS n FROM outlets WHERE restaurant_id = $1', [user.restaurantId]))!.n
    if (plan?.limits.outlets != null && n >= plan.limits.outlets) throw forbidden(`Your ${plan.name} plan allows ${plan.limits.outlets} outlet${plan.limits.outlets === 1 ? '' : 's'}. Upgrade to add more.`, 'plan_limit')
    if (b.copyFrom && !(await one('SELECT 1 FROM outlets WHERE id = $1 AND restaurant_id = $2', [b.copyFrom, user.restaurantId]))) throw notFound('Outlet to copy from not found')
    const created = await tx(async (c) => {
      const o = await c.query<{ id: string }>('INSERT INTO outlets (restaurant_id, name, area, address, phone, gstin) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', [user.restaurantId, b.name, b.area, b.address, b.phone, b.gstin])
      const id = o.rows[0].id
      if (b.copyFrom && b.copy.length) {
        // A new outlet usually sells the same menu with the same team: start it as a copy, not from zero.
        const pos = [...(b.copy.includes('menu') ? ['menu', 'categories'] : []), ...(b.copy.includes('tables') ? ['tables', 'floors'] : []), ...(b.copy.includes('printers') ? ['printers'] : [])]
        await c.query(
          `INSERT INTO sync_docs (outlet_id, store, coll, doc_id, data, device)
           SELECT $1, store, coll, doc_id,
             CASE WHEN coll = 'tables' THEN data || '{"status":"available"}'::jsonb - 'reservedFor'
                  WHEN store = 'ops' AND coll = 'outlet' THEN data || jsonb_build_object('name', $4::text, 'address', $5::text, 'phone', $6::text, 'gstin', $7::text)
                  ELSE data END,
             'copy'
           FROM sync_docs
           WHERE outlet_id = $2 AND NOT deleted AND data IS NOT NULL
             AND ((store = 'pos' AND coll = ANY($3::text[])) OR (store = 'dir' AND coll = 'staff' AND $8) OR (store = 'ops' AND coll = 'outlet' AND $9))`,
          [id, b.copyFrom, pos, b.name, b.address, b.phone, b.gstin, b.copy.includes('team'), b.copy.includes('settings')]
        )
      }
      return id
    })
    await audit(null, { actorType: 'user', actorId: user.id, actorName: user.name, restaurantId: user.restaurantId, action: 'outlet.create', target: b.name, detail: { copyFrom: b.copyFrom ?? null, copy: b.copy }, ip: req.ip })
    return { ...(await bootstrap(user.id)), created }
  })

  app.patch('/api/me/outlets/:id', async (req) => {
    const user = await requireUser(req)
    if (user.role !== 'owner') throw forbidden('Only the owner can change outlets')
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const b = parse(z.object({ name: OutletBody.name.optional(), area: OutletBody.area.optional(), address: OutletBody.address.optional(), phone: OutletBody.phone.optional(), gstin: OutletBody.gstin.optional() }), req.body)
    const o = await one('SELECT id FROM outlets WHERE id = $1 AND restaurant_id = $2', [id, user.restaurantId])
    if (!o) throw notFound('Outlet not found')
    await q('UPDATE outlets SET name = COALESCE($2, name), area = COALESCE($3, area), address = COALESCE($4, address), phone = COALESCE($5, phone), gstin = COALESCE($6, gstin) WHERE id = $1', [id, b.name ?? null, b.area ?? null, b.address ?? null, b.phone ?? null, b.gstin ?? null])
    await audit(null, { actorType: 'user', actorId: user.id, actorName: user.name, restaurantId: user.restaurantId, action: 'outlet.update', target: id, detail: b, ip: req.ip })
    return bootstrap(user.id)
  })

  /** How each outlet is doing today (India time), for the owner's Outlets page and switcher. */
  app.get('/api/me/outlets/stats', async (req) => {
    const user = await requireUser(req)
    const ist = new Date(Date.now() + 5.5 * 3600_000)
    const dayStart = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - 5.5 * 3600_000
    const rows = await q<{ id: string; sales: string; bills: number; open_orders: number; open_value: string; menu_items: number; tables: number; staff: number; last_sync: Date | null; counters: number }>(
      `SELECT o.id,
         COALESCE((SELECT sum(x.net) FROM (
           SELECT (SELECT COALESCE(sum((l->>'unitPrice')::numeric * (l->>'qty')::numeric), 0) FROM jsonb_array_elements(COALESCE(s.data->'lines','[]'::jsonb)) l)
             * (1 - COALESCE(NULLIF(s.data->>'discountPct','')::numeric, 0) / 100) AS net
           FROM sync_docs s WHERE s.outlet_id = o.id AND s.store = 'pos' AND s.coll = 'orders' AND NOT s.deleted
             AND s.data->>'status' = 'paid' AND (s.data->>'paidAt')::bigint >= $2) x), 0) AS sales,
         (SELECT count(*)::int FROM sync_docs s WHERE s.outlet_id = o.id AND s.store = 'pos' AND s.coll = 'orders' AND NOT s.deleted AND s.data->>'status' = 'paid' AND (s.data->>'paidAt')::bigint >= $2) AS bills,
         (SELECT count(*)::int FROM sync_docs s WHERE s.outlet_id = o.id AND s.store = 'pos' AND s.coll = 'orders' AND NOT s.deleted AND s.data->>'status' = 'open') AS open_orders,
         COALESCE((SELECT sum((SELECT COALESCE(sum((l->>'unitPrice')::numeric * (l->>'qty')::numeric), 0) FROM jsonb_array_elements(COALESCE(s.data->'lines','[]'::jsonb)) l))
           FROM sync_docs s WHERE s.outlet_id = o.id AND s.store = 'pos' AND s.coll = 'orders' AND NOT s.deleted AND s.data->>'status' = 'open'), 0) AS open_value,
         (SELECT count(*)::int FROM sync_docs s WHERE s.outlet_id = o.id AND s.store = 'pos' AND s.coll = 'menu' AND NOT s.deleted) AS menu_items,
         (SELECT count(*)::int FROM sync_docs s WHERE s.outlet_id = o.id AND s.store = 'pos' AND s.coll = 'tables' AND NOT s.deleted) AS tables,
         (SELECT count(*)::int FROM sync_docs s WHERE s.outlet_id = o.id AND s.store = 'dir' AND s.coll = 'staff' AND NOT s.deleted AND COALESCE((s.data->>'active')::boolean, true)) AS staff,
         (SELECT max(updated_at) FROM sync_docs s WHERE s.outlet_id = o.id AND s.device IS DISTINCT FROM 'server' AND s.device IS DISTINCT FROM 'copy') AS last_sync,
         (SELECT count(DISTINCT device)::int FROM sync_docs s WHERE s.outlet_id = o.id AND s.updated_at > now() - interval '1 day' AND s.device LIKE 'dev\_%') AS counters
       FROM outlets o WHERE o.restaurant_id = $1 ORDER BY o.created_at`,
      [user.restaurantId, dayStart]
    )
    return {
      dayStart,
      outlets: rows.map((r) => ({ id: r.id, sales: Math.round(Number(r.sales)), bills: r.bills, openOrders: r.open_orders, openValue: Math.round(Number(r.open_value)), menuItems: r.menu_items, tables: r.tables, staff: r.staff, lastSync: r.last_sync?.getTime() ?? null, counters: r.counters }))
    }
  })
}
