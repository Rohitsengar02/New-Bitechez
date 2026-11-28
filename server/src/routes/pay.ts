import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { q, one } from '../db.js'
import { allow } from '../redis.js'
import { parse, bad, forbidden, notFound, tooMany, unauthorized } from '../lib/http.js'
import { requireUser } from '../lib/auth.js'
import { assertRestaurantActive, restaurantGate, accessState, audit, requireModule } from '../lib/platform.js'
import { normMobile } from '../lib/security.js'
import { encrypt, mask, pickGateway, gatewayById, testKeys, createCheckout, settleBill, cashfreeWebhookOk, razorpaySignatureOk, type Provider } from '../lib/gateways.js'

// Restaurants collect customer bills with their own Cashfree or Razorpay account:
// at the counter (POS, tables) and from the guest's phone on the QR ordering page.

const ProviderP = z.object({ provider: z.enum(['cashfree', 'razorpay']) })
const GST_RATE = 0.05 // same rate the POS bills with

type Line = { unitPrice?: number; qty?: number }
type OrderDoc = { id: string; status: string; tableId?: string; lines?: Line[]; discountPct?: number; createdAt?: number; no?: number }

/** Bill total exactly as the POS works it out. */
export function billTotal(o: OrderDoc) {
  const subtotal = (o.lines ?? []).reduce((s, l) => s + (Number(l.unitPrice) || 0) * (Number(l.qty) || 0), 0)
  const discount = Math.round(subtotal * ((Number(o.discountPct) || 0) / 100))
  const taxable = subtotal - discount
  const gst = Math.round(taxable * GST_RATE * 100) / 100
  return { subtotal, discount, gst, total: Math.round(taxable + gst) }
}

async function openOrderFor(outletId: string, table: string) {
  const rows = await q<{ data: OrderDoc }>("SELECT data FROM sync_docs WHERE outlet_id = $1 AND store = 'pos' AND coll = 'orders' AND NOT deleted AND data->>'status' = 'open' AND data->>'tableId' = $2", [outletId, table])
  return rows.map((r) => r.data).sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))[0] ?? null
}

async function outletOf(outletId: string) {
  const o = await one<{ id: string; restaurant_id: string; status: string; name: string }>('SELECT id, restaurant_id, status, name FROM outlets WHERE id = $1', [outletId])
  if (!o) throw notFound('Outlet not found')
  return o
}

export default async function payRoutes(app: FastifyInstance) {
  // ---------------------------------------------------------------- owner: connect gateways
  app.get('/api/pay/gateways', async (req) => {
    const user = await requireUser(req)
    const rows = await q<{ provider: Provider; key_id: string; env: string; active: boolean; is_default: boolean; updated_at: Date }>(
      'SELECT provider, key_id, env, active, is_default, updated_at FROM restaurant_gateways WHERE restaurant_id = $1 ORDER BY provider',
      [user.restaurantId]
    )
    return { gateways: rows.map((r) => ({ provider: r.provider, keyId: mask(r.key_id), env: r.env, active: r.active, isDefault: r.is_default, updatedAt: r.updated_at })), webhook: null }
  })

  app.put('/api/pay/gateways/:provider', async (req) => {
    const user = await requireUser(req)
    await requireModule(user.restaurantId, 'payments')
    if (user.role !== 'owner') throw forbidden('Only the owner can connect payment accounts')
    const { provider } = parse(ProviderP, req.params)
    const b = parse(
      z.object({ keyId: z.string().trim().min(6).max(120), secret: z.string().trim().min(6).max(200).optional(), env: z.enum(['production', 'sandbox']).default('production'), active: z.boolean().default(true), isDefault: z.boolean().optional() }),
      req.body
    )
    if (!(await allow(`gwsave:${user.restaurantId}`, 20, 3600))) throw tooMany()
    const existing = await one<{ id: string; key_id: string; secret_enc: string }>('SELECT id, key_id, secret_enc FROM restaurant_gateways WHERE restaurant_id = $1 AND provider = $2', [user.restaurantId, provider])
    if (!b.secret && !existing) throw bad('Enter the secret key')
    if (b.secret) await testKeys(provider, b.keyId, b.secret, provider === 'razorpay' ? (b.keyId.startsWith('rzp_test_') ? 'sandbox' : 'production') : b.env)
    const env = provider === 'razorpay' ? (b.keyId.startsWith('rzp_test_') ? 'sandbox' : 'production') : b.env
    const count = await one<{ n: number }>('SELECT count(*)::int AS n FROM restaurant_gateways WHERE restaurant_id = $1 AND provider <> $2 AND active', [user.restaurantId, provider])
    const makeDefault = b.isDefault ?? !count?.n
    if (makeDefault) await q('UPDATE restaurant_gateways SET is_default = false WHERE restaurant_id = $1', [user.restaurantId])
    await q(
      `INSERT INTO restaurant_gateways (restaurant_id, provider, key_id, secret_enc, env, active, is_default) VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (restaurant_id, provider) DO UPDATE SET key_id = EXCLUDED.key_id, secret_enc = EXCLUDED.secret_enc, env = EXCLUDED.env, active = EXCLUDED.active,
         is_default = CASE WHEN $8 THEN EXCLUDED.is_default ELSE restaurant_gateways.is_default END, updated_at = now()`,
      [user.restaurantId, provider, b.keyId, b.secret ? encrypt(b.secret) : existing!.secret_enc, env, b.active, makeDefault, b.isDefault !== undefined || makeDefault]
    )
    await audit(null, { actorType: 'user', actorId: user.id, actorName: user.name, restaurantId: user.restaurantId, action: 'gateway.save', target: provider, detail: { env, active: b.active, keyId: mask(b.keyId) }, ip: req.ip })
    return { ok: true, env }
  })

  app.post('/api/pay/gateways/:provider/default', async (req) => {
    const user = await requireUser(req)
    if (user.role !== 'owner') throw forbidden('Only the owner can change payment accounts')
    const { provider } = parse(ProviderP, req.params)
    const g = await one<{ id: string }>('SELECT id FROM restaurant_gateways WHERE restaurant_id = $1 AND provider = $2 AND active', [user.restaurantId, provider])
    if (!g) throw notFound('Connect this gateway first')
    await q('UPDATE restaurant_gateways SET is_default = (id = $2) WHERE restaurant_id = $1', [user.restaurantId, g.id])
    await audit(null, { actorType: 'user', actorId: user.id, actorName: user.name, restaurantId: user.restaurantId, action: 'gateway.default', target: provider, ip: req.ip })
    return { ok: true }
  })

  app.delete('/api/pay/gateways/:provider', async (req) => {
    const user = await requireUser(req)
    if (user.role !== 'owner') throw forbidden('Only the owner can remove payment accounts')
    const { provider } = parse(ProviderP, req.params)
    await q('DELETE FROM restaurant_gateways WHERE restaurant_id = $1 AND provider = $2', [user.restaurantId, provider])
    const left = await one<{ id: string }>('SELECT id FROM restaurant_gateways WHERE restaurant_id = $1 AND active ORDER BY updated_at DESC LIMIT 1', [user.restaurantId])
    if (left) await q('UPDATE restaurant_gateways SET is_default = (id = $2) WHERE restaurant_id = $1', [user.restaurantId, left.id])
    await audit(null, { actorType: 'user', actorId: user.id, actorName: user.name, restaurantId: user.restaurantId, action: 'gateway.remove', target: provider, ip: req.ip })
    return { ok: true }
  })

  app.get('/api/pay/history', async (req) => {
    const user = await requireUser(req)
    const rows = await q('SELECT b.id, b.provider, b.order_ref, b.table_ref, b.amount, b.source, b.status, b.gateway_payment_id, b.created_at, b.paid_at, o.name AS outlet FROM bill_payments b JOIN outlets o ON o.id = b.outlet_id WHERE b.restaurant_id = $1 ORDER BY b.created_at DESC LIMIT 100', [user.restaurantId])
    return { payments: rows }
  })

  // ---------------------------------------------------------------- counter: take a bill online
  app.post('/api/pay/order', async (req) => {
    const user = await requireUser(req)
    await assertRestaurantActive(user.restaurantId)
    const b = parse(z.object({ outletId: z.string().uuid(), orderRef: z.string().min(1).max(80), amount: z.number().int().min(1).max(10_000_000), table: z.string().max(40).optional(), label: z.string().max(200).default('Bill'), phone: z.string().max(20).optional(), provider: z.enum(['cashfree', 'razorpay']).optional(), deviceId: z.string().max(80).optional() }), req.body)
    const o = await outletOf(b.outletId)
    if (o.restaurant_id !== user.restaurantId) throw notFound('Outlet not found')
    const gw = await pickGateway(user.restaurantId, b.provider)
    if (!gw) throw bad('Connect Cashfree or Razorpay in More tools → Online payments first.', 'no_gateway')
    const r = await one<{ name: string }>('SELECT name FROM restaurants WHERE id = $1', [user.restaurantId])
    const p = await one<{ id: string }>("INSERT INTO bill_payments (restaurant_id, outlet_id, gateway_id, provider, order_ref, table_ref, amount, source, created_by, device) VALUES ($1,$2,$3,$4,$5,$6,$7,'pos',$8,$9) RETURNING id", [user.restaurantId, o.id, gw.id, gw.provider, b.orderRef, b.table ?? null, b.amount, user.id, b.deviceId ?? null])
    return createCheckout(gw, { payId: p!.id, amount: b.amount, phone: normMobile(b.phone ?? '') ?? normMobile(user.mobile) ?? '9999999999', name: user.name, label: `${r?.name ?? 'Bill'} · ${b.label}`, restaurantName: r?.name ?? 'BiteChez' })
  })

  const VerifyBody = z.object({ payId: z.string().uuid(), razorpay_order_id: z.string().max(80).optional(), razorpay_payment_id: z.string().max(80).optional(), razorpay_signature: z.string().max(200).optional() })

  app.post('/api/pay/verify', async (req) => {
    const user = await requireUser(req)
    const b = parse(VerifyBody, req.body)
    const p = await one<{ restaurant_id: string }>('SELECT restaurant_id FROM bill_payments WHERE id = $1', [b.payId])
    if (!p || p.restaurant_id !== user.restaurantId) throw notFound('Payment not found')
    return settleBill(b.payId)
  })

  /** Cashfree tells us about payments here (URL is set per order, nothing to configure in the dashboard). */
  app.post('/api/pay/webhook/cashfree/:gatewayId', async (req) => {
    const { gatewayId } = parse(z.object({ gatewayId: z.string().uuid() }), req.params)
    const gw = await gatewayById(gatewayId)
    const raw = (req as unknown as { rawBody?: string }).rawBody ?? ''
    const ts = String(req.headers['x-webhook-timestamp'] ?? '')
    const sig = String(req.headers['x-webhook-signature'] ?? '')
    if (!gw || !ts || !cashfreeWebhookOk(gw.secret, ts, raw, sig)) throw unauthorized('Bad signature')
    const orderId = (req.body as { data?: { order?: { order_id?: string } } })?.data?.order?.order_id
    if (orderId) {
      const p = await one<{ id: string }>('SELECT id FROM bill_payments WHERE gateway_order_id = $1 AND gateway_id = $2', [orderId, gw.id])
      if (p) await settleBill(p.id).catch(() => {})
    }
    return { ok: true }
  })

  // ---------------------------------------------------------------- guest: pay from the QR page
  const guestOutlet = async (outletId: string) => {
    const o = await outletOf(outletId)
    const r = await restaurantGate(o.restaurant_id)
    if (!r || !accessState(r).ok || o.status !== 'active') throw forbidden('Online payment is not available here right now. Please pay at the counter.', 'closed')
    return o
  }

  app.get('/api/qr/:outletId/bill', async (req) => {
    const { outletId } = parse(z.object({ outletId: z.string().uuid() }), req.params)
    const { table } = parse(z.object({ table: z.string().min(1).max(40) }), req.query)
    if (!(await allow(`qrbill:ip:${req.ip}`, 120, 600))) throw tooMany()
    const o = await guestOutlet(outletId)
    const gw = await pickGateway(o.restaurant_id)
    const order = await openOrderFor(outletId, table)
    if (!order) {
      const last = await one<{ amount: number; paid_at: Date }>("SELECT amount, paid_at FROM bill_payments WHERE outlet_id = $1 AND table_ref = $2 AND status = 'paid' AND paid_at > now() - interval '3 hours' ORDER BY paid_at DESC LIMIT 1", [outletId, table])
      return { online: !!gw, bill: null, paid: last ? { amount: last.amount, at: last.paid_at } : null }
    }
    const paid = await one<{ amount: number; paid_at: Date }>("SELECT amount, paid_at FROM bill_payments WHERE outlet_id = $1 AND order_ref = $2 AND status = 'paid' ORDER BY paid_at DESC LIMIT 1", [outletId, order.id])
    const t = billTotal(order)
    return {
      online: !!gw,
      provider: gw?.provider ?? null,
      bill: { orderId: order.id, ...t, items: (order.lines ?? []).map((l: any) => ({ name: String(l.name ?? ''), qty: Number(l.qty) || 0, amount: (Number(l.unitPrice) || 0) * (Number(l.qty) || 0) })) },
      paid: paid && paid.amount >= t.total ? { amount: paid.amount, at: paid.paid_at } : null
    }
  })

  app.post('/api/qr/:outletId/pay', async (req) => {
    const { outletId } = parse(z.object({ outletId: z.string().uuid() }), req.params)
    const b = parse(z.object({ table: z.string().min(1).max(40), phone: z.string().max(20).optional(), name: z.string().max(80).optional() }), req.body)
    if (!(await allow(`qrpay:ip:${req.ip}`, 20, 600))) throw tooMany()
    const o = await guestOutlet(outletId)
    const gw = await pickGateway(o.restaurant_id)
    if (!gw) throw bad('This restaurant does not take online payment yet. Please pay at the counter.', 'no_gateway')
    const order = await openOrderFor(outletId, b.table)
    if (!order) throw bad('There is no open bill on this table. If you just ordered, wait a moment and try again.', 'no_bill')
    const { total } = billTotal(order)
    if (total <= 0) throw bad('Nothing to pay yet.')
    const already = await one("SELECT 1 FROM bill_payments WHERE outlet_id = $1 AND order_ref = $2 AND status = 'paid' AND amount >= $3", [outletId, order.id, total])
    if (already) throw bad('This bill is already paid. Thank you!', 'already_paid')
    const r = await one<{ name: string; owner_mobile: string }>("SELECT r.name, (SELECT mobile FROM users WHERE restaurant_id = r.id AND role = 'owner' ORDER BY created_at LIMIT 1) AS owner_mobile FROM restaurants r WHERE r.id = $1", [o.restaurant_id])
    const p = await one<{ id: string }>("INSERT INTO bill_payments (restaurant_id, outlet_id, gateway_id, provider, order_ref, table_ref, amount, source) VALUES ($1,$2,$3,$4,$5,$6,$7,'qr') RETURNING id", [o.restaurant_id, o.id, gw.id, gw.provider, order.id, b.table, total])
    return createCheckout(gw, { payId: p!.id, amount: total, phone: normMobile(b.phone ?? '') ?? normMobile(r?.owner_mobile ?? '') ?? '9999999999', name: b.name ?? 'Guest', label: `Table ${b.table}${order.no ? ` · order ${order.no}` : ''}`, restaurantName: r?.name ?? 'Restaurant' })
  })

  app.post('/api/qr/:outletId/pay/verify', async (req) => {
    const { outletId } = parse(z.object({ outletId: z.string().uuid() }), req.params)
    const b = parse(VerifyBody, req.body)
    if (!(await allow(`qrverify:ip:${req.ip}`, 60, 600))) throw tooMany()
    const p = await one<{ outlet_id: string; gateway_id: string | null; provider: string; gateway_order_id: string | null }>('SELECT outlet_id, gateway_id, provider, gateway_order_id FROM bill_payments WHERE id = $1', [b.payId])
    if (!p || p.outlet_id !== outletId) throw notFound('Payment not found')
    // A Razorpay signature that does not match is a forged success message: ignore it and ask Razorpay instead.
    if (p.provider === 'razorpay' && b.razorpay_signature && p.gateway_id) {
      const gw = await gatewayById(p.gateway_id)
      if (gw && !razorpaySignatureOk(gw.secret, p.gateway_order_id ?? '', b.razorpay_payment_id ?? '', b.razorpay_signature)) req.log.warn({ payId: b.payId }, 'razorpay signature mismatch')
    }
    return settleBill(b.payId)
  })
}
