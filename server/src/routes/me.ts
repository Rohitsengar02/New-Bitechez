import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { q, one } from '../db.js'
import { parse, forbidden, notFound } from '../lib/http.js'
import { requireUser } from '../lib/auth.js'
import { planById, restaurantGate, accessState, waQuota, settings, bustRestaurant, audit } from '../lib/platform.js'
import { getWa } from '../lib/wa.js'
import { config } from '../config.js'

/** Everything the POS needs after sign-in: who you are, your restaurant, outlets, plan, limits and status. */
export async function bootstrap(userId: string) {
  const u = await one('SELECT id, name, email, mobile, role, mobile_verified, restaurant_id, created_at FROM users WHERE id = $1', [userId])
  if (!u) throw notFound('User not found')
  const r = await one(
    'SELECT id, name, type, cuisines, seats, address, city, state, pincode, business, setup, status, suspend_reason, plan_id, billing_cycle, trial_ends_at, current_period_end, wa_quota_override, created_at FROM restaurants WHERE id = $1',
    [u.restaurant_id]
  )
  const outlets = await q('SELECT id, name, area, status, suspend_reason, created_at FROM outlets WHERE restaurant_id = $1 ORDER BY created_at', [u.restaurant_id])
  const plan = await planById(r!.plan_id)
  const gate = await restaurantGate(r!.id)
  const wa = await getWa(r!.id)
  const s = await settings()
  return {
    user: { id: u.id, name: u.name, email: u.email, mobile: u.mobile, role: u.role, mobileVerified: u.mobile_verified },
    restaurant: { ...r, trial_ends_at: r!.trial_ends_at?.getTime() ?? null, current_period_end: r!.current_period_end?.getTime() ?? null, created_at: r!.created_at.getTime() },
    outlets,
    plan,
    access: gate ? accessState(gate) : { ok: false, reason: 'Restaurant not found' },
    wa: { status: wa?.status ?? 'not_connected', phone: wa?.phone ?? null, ...(await waQuota(r!.id)) },
    platform: { announcement: s.announcement, supportPhone: s.supportPhone, supportEmail: s.supportEmail, payments: !!(config.cashfree.appId && config.cashfree.secretKey) }
  }
}

export default async function meRoutes(app: FastifyInstance) {
  app.get('/api/me', async (req) => bootstrap((await requireUser(req)).id))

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

  app.post('/api/me/outlets', async (req) => {
    const user = await requireUser(req)
    if (user.role !== 'owner') throw forbidden('Only the owner can add outlets')
    const b = parse(z.object({ name: z.string().trim().min(2).max(120), area: z.string().max(120).default('') }), req.body)
    const r = await restaurantGate(user.restaurantId)
    const plan = await planById(r!.plan_id)
    const n = (await one<{ n: number }>('SELECT count(*)::int AS n FROM outlets WHERE restaurant_id = $1', [user.restaurantId]))!.n
    if (plan?.limits.outlets != null && n >= plan.limits.outlets) throw forbidden(`Your ${plan.name} plan allows ${plan.limits.outlets} outlet${plan.limits.outlets === 1 ? '' : 's'}. Upgrade to add more.`, 'plan_limit')
    await q('INSERT INTO outlets (restaurant_id, name, area) VALUES ($1,$2,$3)', [user.restaurantId, b.name, b.area])
    await audit(null, { actorType: 'user', actorId: user.id, actorName: user.name, restaurantId: user.restaurantId, action: 'outlet.create', target: b.name, ip: req.ip })
    return bootstrap(user.id)
  })

  app.patch('/api/me/outlets/:id', async (req) => {
    const user = await requireUser(req)
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params)
    const b = parse(z.object({ name: z.string().trim().min(2).max(120).optional(), area: z.string().max(120).optional() }), req.body)
    const o = await one('SELECT id FROM outlets WHERE id = $1 AND restaurant_id = $2', [id, user.restaurantId])
    if (!o) throw notFound('Outlet not found')
    await q('UPDATE outlets SET name = COALESCE($2, name), area = COALESCE($3, area) WHERE id = $1', [id, b.name ?? null, b.area ?? null])
    return bootstrap(user.id)
  })
}
