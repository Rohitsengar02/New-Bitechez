import type { FastifyInstance } from 'fastify'
import { withModules } from '../lib/modules.js'
import { z } from 'zod'
import { q, one, pool } from '../db.js'
import { redis, cached, allow } from '../redis.js'
import { parse, notFound, forbidden, tooMany } from '../lib/http.js'
import { cashfreeAccount } from '../lib/subpay.js'
import { allPlans, settings, restaurantGate, accessState, planById, planTerms } from '../lib/platform.js'

/** The outlet behind a table QR, if it is open for guest ordering. */
export const outletOpen = async (outletId: string) => {
  const o = await one<{ id: string; name: string; area: string; status: string; restaurant_id: string }>('SELECT id, name, area, status, restaurant_id FROM outlets WHERE id = $1', [outletId])
  if (!o) throw notFound('This table QR is not valid')
  const r = await restaurantGate(o.restaurant_id)
  if (!r || !accessState(r).ok || o.status !== 'active') throw forbidden('Ordering is closed at this restaurant right now', 'closed')
  const plan = await planById(r.plan_id)
  if (!plan?.limits.qrOrdering) throw forbidden('QR ordering is not switched on for this restaurant', 'qr_off')
  return o
}

export default async function publicRoutes(app: FastifyInstance) {
  app.get('/api/health', async (_req, reply) => {
    const out: Record<string, string> = { api: 'ok' }
    try {
      await pool.query('SELECT 1')
      out.db = 'ok'
    } catch {
      out.db = 'down'
    }
    try {
      out.cache = (await redis.ping()) === 'PONG' ? 'ok' : 'down'
    } catch {
      out.cache = 'down'
    }
    if (out.db !== 'ok') reply.code(503)
    return out
  })

  /** Plans and prices for the website, straight from the admin panel. */
  app.get('/api/public/plans', async () => (await allPlans()).filter((p) => p.is_public && !p.archived).map(withModules))

  app.get('/api/public/config', async () => {
    const s = await settings()
    return { signupEnabled: s.signupEnabled, trialDays: s.trialDays, planTerms: await planTerms(), announcement: s.announcement, supportPhone: s.supportPhone, supportEmail: s.supportEmail, gstOnSubscription: s.gstOnSubscription, payments: (await cashfreeAccount()).source !== 'none' }
  })

  // ---------- Guest QR ordering over the internet ----------


  app.get('/api/qr/:outletId/menu', async (req) => {
    const { outletId } = parse(z.object({ outletId: z.string().uuid() }), req.params)
    const o = await outletOpen(outletId)
    return cached(`c:qrmenu:${outletId}`, 20, async () => {
      const menu = await q<{ data: Record<string, unknown> }>("SELECT data FROM sync_docs WHERE outlet_id = $1 AND store = 'pos' AND coll = 'menu' AND NOT deleted", [outletId])
      const cats = await q<{ data: Record<string, unknown> }>("SELECT data FROM sync_docs WHERE outlet_id = $1 AND store = 'pos' AND coll = 'categories' AND NOT deleted", [outletId])
      const outlet = await one<{ data: Record<string, unknown> }>("SELECT data FROM sync_docs WHERE outlet_id = $1 AND store = 'ops' AND coll = 'outlet' AND NOT deleted LIMIT 1", [outletId])
      const s = (outlet?.data ?? {}) as { name?: string; address?: string; gstRate?: number; googleReviewUrl?: string; qrOrdering?: boolean }
      return {
        outlet: { name: s.name || o.name, address: s.address ?? o.area, gstRate: s.gstRate ?? 5, googleReviewUrl: s.googleReviewUrl ?? '', qrOrdering: s.qrOrdering !== false },
        menu: menu.map((m) => m.data).filter((m) => m && m.available !== false),
        categories: cats.map((c) => c.data).filter(Boolean)
      }
    })
  })

  /** A guest order, waiter call or rating. The POS picks it up on its next sync. */
  app.post('/api/qr/:outletId/event', async (req) => {
    const { outletId } = parse(z.object({ outletId: z.string().uuid() }), req.params)
    if (!(await allow(`qr:ip:${req.ip}`, 60, 600))) throw tooMany()
    await outletOpen(outletId)
    const e = parse(
      z.object({
        type: z.enum(['order', 'request', 'feedback']),
        ref: z.string().regex(/^[A-Za-z0-9_-]{4,60}$/).optional(),
        table: z.string().min(1).max(20),
        lines: z.array(z.object({ itemId: z.string().max(60), qty: z.number().int().min(1).max(50), variant: z.string().max(60).optional(), note: z.string().max(200).optional(), name: z.string().max(120).optional(), price: z.number().min(0).max(1_000_000).optional(), addOns: z.array(z.string().max(80)).max(20).optional() })).max(60).optional(),
        name: z.string().max(80).optional(),
        phone: z.string().max(20).optional(),
        kind: z.string().max(30).optional(),
        note: z.string().max(300).optional(),
        stars: z.number().int().min(1).max(5).optional(),
        comment: z.string().max(500).optional(),
        at: z.number().optional()
      }),
      req.body
    )
    // A rating reuses its order's ref, so it gets its own record instead of being dropped as a duplicate.
    const id = e.ref ? (e.type === 'feedback' ? `fb_${e.ref}` : e.ref) : `${e.type}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    await q(
      `INSERT INTO sync_docs (outlet_id, store, coll, doc_id, data, device) VALUES ($1,'qr','inbox',$2,$3,'guest')
       ON CONFLICT (outlet_id, store, coll, doc_id) DO NOTHING`,
      [outletId, id, JSON.stringify({ ...e, at: Date.now() })]
    )
    return { ok: true, ref: id }
  })

  /** Kitchen progress of the guest's orders, written by the POS. */
  app.get('/api/qr/:outletId/status', async (req) => {
    const { outletId } = parse(z.object({ outletId: z.string().uuid() }), req.params)
    const row = await one<{ data: Record<string, string> }>("SELECT data FROM sync_docs WHERE outlet_id = $1 AND store = 'qr' AND coll = 'status' AND doc_id = 'map'", [outletId])
    return row?.data ?? {}
  })
}
