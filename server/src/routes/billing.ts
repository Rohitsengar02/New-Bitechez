import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type pg from 'pg'
import { q, one, tx } from '../db.js'
import { config } from '../config.js'
import { parse, bad, unauthorized, HttpError } from '../lib/http.js'
import { requireUser } from '../lib/auth.js'
import { hmac, safeEqual } from '../lib/security.js'
import { planById, settings, bustRestaurant, audit } from '../lib/platform.js'

const razorpayOn = () => !!(config.razorpay.keyId && config.razorpay.keySecret)

export function priceFor(plan: { price_monthly: number; price_yearly: number }, cycle: 'monthly' | 'yearly', gstPct: number) {
  const base = cycle === 'yearly' ? plan.price_yearly : plan.price_monthly
  const gst = Math.round((base * gstPct) / 100)
  return { base, gst, total: base + gst }
}

/** Marks a payment paid and moves the restaurant's plan period forward. Safe to call twice. */
export async function activatePayment(c: pg.PoolClient, paymentId: string, extra: { razorpayPaymentId?: string; actor: string }) {
  const p = await one('SELECT * FROM payments WHERE id = $1 FOR UPDATE', [paymentId], c)
  if (!p || p.status === 'paid') return p
  const r = await one('SELECT id, status, current_period_end FROM restaurants WHERE id = $1 FOR UPDATE', [p.restaurant_id], c)
  const from = r!.current_period_end && new Date(r!.current_period_end).getTime() > Date.now() ? new Date(r!.current_period_end) : new Date()
  const to = new Date(from)
  if (p.cycle === 'yearly') to.setFullYear(to.getFullYear() + 1)
  else to.setMonth(to.getMonth() + 1)
  await q("UPDATE payments SET status = 'paid', paid_at = now(), razorpay_payment_id = COALESCE($2, razorpay_payment_id), period_start = $3, period_end = $4 WHERE id = $1", [paymentId, extra.razorpayPaymentId ?? null, from, to], c)
  // An admin suspension stays in place even after a payment; everything else becomes active.
  await q(
    `UPDATE restaurants SET plan_id = $2, billing_cycle = $3, current_period_end = $4,
       status = CASE WHEN status = 'suspended' THEN status ELSE 'active' END, updated_at = now() WHERE id = $1`,
    [p.restaurant_id, p.plan_id, p.cycle, to],
    c
  )
  await audit(c, { actorType: 'system', actorName: extra.actor, restaurantId: p.restaurant_id, action: 'payment.paid', target: p.plan_id, detail: { amount: p.amount, cycle: p.cycle, until: to.toISOString() } })
  await bustRestaurant(p.restaurant_id)
  return p
}

async function rzp<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(`https://api.razorpay.com/v1${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Basic ${Buffer.from(`${config.razorpay.keyId}:${config.razorpay.keySecret}`).toString('base64')}` },
    body: JSON.stringify(body)
  })
  const data = (await r.json()) as T & { error?: { description?: string } }
  if (!r.ok) throw new HttpError(502, 'payment_gateway', data.error?.description ?? 'Payment gateway error')
  return data
}

export default async function billingRoutes(app: FastifyInstance) {
  app.get('/api/billing', async (req) => {
    const user = await requireUser(req)
    const payments = await q('SELECT id, plan_id, cycle, amount, status, method, period_start, period_end, created_at, paid_at FROM payments WHERE restaurant_id = $1 ORDER BY created_at DESC LIMIT 50', [user.restaurantId])
    return { razorpay: razorpayOn(), keyId: config.razorpay.keyId || null, payments }
  })

  /** Starts a Razorpay payment for a plan. The app opens Razorpay Checkout with the returned order. */
  app.post('/api/billing/checkout', async (req) => {
    const user = await requireUser(req)
    if (!razorpayOn()) throw new HttpError(503, 'payments_off', 'Online payment is not set up yet. Contact BiteChez to renew.')
    const b = parse(z.object({ planId: z.string(), cycle: z.enum(['monthly', 'yearly']) }), req.body)
    const plan = await planById(b.planId)
    if (!plan || plan.archived) throw bad('That plan is not available')
    const price = priceFor(plan, b.cycle, (await settings()).gstOnSubscription ?? 18)
    if (price.total <= 0) throw bad('This plan is free. No payment needed.')
    const p = await one<{ id: string }>("INSERT INTO payments (restaurant_id, plan_id, cycle, amount, method, created_by) VALUES ($1,$2,$3,$4,'razorpay',$5) RETURNING id", [user.restaurantId, plan.id, b.cycle, price.total, user.id])
    const order = await rzp<{ id: string; amount: number; currency: string }>('/orders', { amount: price.total * 100, currency: 'INR', receipt: p!.id, notes: { restaurant: user.restaurantId, plan: plan.id, cycle: b.cycle } })
    await q('UPDATE payments SET razorpay_order_id = $2 WHERE id = $1', [p!.id, order.id])
    return { keyId: config.razorpay.keyId, orderId: order.id, amount: order.amount, currency: order.currency, paymentId: p!.id, price, plan: { id: plan.id, name: plan.name }, prefill: { name: user.name, email: user.email, contact: user.mobile } }
  })

  app.post('/api/billing/verify', async (req) => {
    const user = await requireUser(req)
    const b = parse(z.object({ razorpay_order_id: z.string(), razorpay_payment_id: z.string(), razorpay_signature: z.string() }), req.body)
    if (!safeEqual(hmac(config.razorpay.keySecret, `${b.razorpay_order_id}|${b.razorpay_payment_id}`), b.razorpay_signature)) throw bad('Payment could not be verified', 'bad_signature')
    const p = await one<{ id: string; restaurant_id: string }>('SELECT id, restaurant_id FROM payments WHERE razorpay_order_id = $1', [b.razorpay_order_id])
    if (!p || p.restaurant_id !== user.restaurantId) throw bad('Payment not found')
    await tx((c) => activatePayment(c, p.id, { razorpayPaymentId: b.razorpay_payment_id, actor: 'Razorpay checkout' }))
    return { ok: true }
  })

  /** Razorpay webhook (payment.captured / order.paid): activates the plan even if the browser closed. */
  app.post('/api/billing/webhook', async (req) => {
    const raw = (req as unknown as { rawBody?: string }).rawBody ?? ''
    const sig = String(req.headers['x-razorpay-signature'] ?? '')
    if (!config.razorpay.webhookSecret || !safeEqual(hmac(config.razorpay.webhookSecret, raw), sig)) throw unauthorized('Bad signature')
    const e = req.body as { event?: string; payload?: { payment?: { entity?: { id: string; order_id: string } } } }
    const pay = e.payload?.payment?.entity
    if ((e.event === 'payment.captured' || e.event === 'order.paid') && pay?.order_id) {
      const p = await one<{ id: string }>('SELECT id FROM payments WHERE razorpay_order_id = $1', [pay.order_id])
      if (p) await tx((c) => activatePayment(c, p.id, { razorpayPaymentId: pay.id, actor: 'Razorpay webhook' }))
    }
    if (e.event === 'payment.failed' && pay?.order_id) await q("UPDATE payments SET status = 'failed' WHERE razorpay_order_id = $1 AND status = 'pending'", [pay.order_id])
    return { ok: true }
  })
}
