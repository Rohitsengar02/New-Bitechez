import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type pg from 'pg'
import { q, one, tx } from '../db.js'
import { config } from '../config.js'
import { parse, bad, unauthorized, HttpError } from '../lib/http.js'
import { requireUser } from '../lib/auth.js'
import { createHmac } from 'node:crypto'
import { safeEqual } from '../lib/security.js'
import { planById, bustRestaurant, audit } from '../lib/platform.js'
import { cashfreeAccount, cfBaseFor } from '../lib/subpay.js'
import { settleStoreOrder } from './store.js'
import { quoteFor, useCoupon, event, termFor } from './subs.js'

const cashfreeOn = async () => (await cashfreeAccount()).source !== 'none'

/** Marks a payment paid and moves the restaurant's plan period forward. Safe to call twice. */
export async function activatePayment(c: pg.PoolClient, paymentId: string, extra: { gatewayPaymentId?: string; actor: string }) {
  const p = await one('SELECT * FROM payments WHERE id = $1 FOR UPDATE', [paymentId], c)
  if (!p || p.status === 'paid') return p
  const r = await one('SELECT id, status, current_period_end, trial_ends_at FROM restaurants WHERE id = $1 FOR UPDATE', [p.restaurant_id], c)
  // Paid time starts after any paid time left, or after the free trial when they pay during it (no free days are lost).
  const ends = [r!.current_period_end, r!.status === 'trial' ? r!.trial_ends_at : null].filter(Boolean).map((d) => new Date(d).getTime())
  const from = new Date(Math.max(Date.now(), ...ends))
  const to = new Date(from)
  // Each payment buys whole months: 12, 24, 36 or 48, or the one-month pass (older payments: one month or one year).
  to.setMonth(to.getMonth() + (p.months ?? (p.cycle === 'yearly' ? 12 : 1)))
  // A "free days" coupon adds its days on top of the paid period.
  if (p.coupon) {
    const cp = await one<{ kind: string; value: number }>('SELECT kind, value FROM coupons WHERE upper(code) = upper($1)', [p.coupon], c)
    if (cp?.kind === 'days') to.setDate(to.getDate() + cp.value)
    await useCoupon(p.coupon, c)
  }
  await q(
    "UPDATE payments SET status = 'paid', paid_at = now(), gateway_payment_id = COALESCE($2, gateway_payment_id), period_start = $3, period_end = $4, invoice_no = COALESCE(invoice_no, 'BC-' || nextval('invoice_no_seq')) WHERE id = $1",
    [paymentId, extra.gatewayPaymentId ?? null, from, to],
    c
  )
  // An admin suspension stays in place even after a payment; everything else becomes active.
  await q(
    `UPDATE restaurants SET plan_id = $2, billing_cycle = $3, current_period_end = $4,
       status = CASE WHEN status = 'suspended' THEN status ELSE 'active' END, paused_at = NULL,
       coupon = CASE WHEN $5::text IS NOT NULL AND upper(coupon) = upper($5) THEN NULL ELSE coupon END, updated_at = now() WHERE id = $1`,
    [p.restaurant_id, p.plan_id, p.cycle, to, p.coupon ?? null],
    c
  )
  await event(p.restaurant_id, 'paid', { amount: p.amount, plan: p.plan_id, cycle: p.cycle, until: to.toISOString(), coupon: p.coupon ?? null }, extra.actor, c)
  await audit(c, { actorType: 'system', actorName: extra.actor, restaurantId: p.restaurant_id, action: 'payment.paid', target: p.plan_id, detail: { amount: p.amount, cycle: p.cycle, until: to.toISOString() } })
  await bustRestaurant(p.restaurant_id)
  return p
}


/** Cashfree PG REST API (version 2023-08-01). */
export async function cf<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const acc = await cashfreeAccount()
  let r: Response
  try {
    r = await fetch(`${cfBaseFor(acc)}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'x-api-version': '2023-08-01',
        'x-client-id': acc.appId,
        'x-client-secret': acc.secretKey
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20_000)
    })
  } catch {
    throw new HttpError(502, 'payment_gateway', 'Could not reach Cashfree. Please try again.')
  }
  const data = (await r.json().catch(() => ({}))) as T & { message?: string }
  if (!r.ok) throw new HttpError(502, 'payment_gateway', data.message ?? 'Payment gateway error')
  return data
}

export type CfOrder = { order_id: string; order_status: 'ACTIVE' | 'PAID' | 'EXPIRED' | 'TERMINATED' | 'TERMINATION_REQUESTED'; payment_session_id: string; order_amount: number }
type CfPayment = { cf_payment_id: number | string; payment_status: string }

/** Asks Cashfree for the order's real status and activates the plan when it is paid. The browser is never trusted. */
async function settle(orderId: string, actor: string) {
  const p = await one<{ id: string; status: string; amount: number }>('SELECT id, status, amount FROM payments WHERE gateway_order_id = $1', [orderId])
  if (!p) return { status: 'unknown' as const }
  if (p.status === 'paid') return { status: 'paid' as const }
  const o = await cf<CfOrder>('GET', `/orders/${encodeURIComponent(orderId)}`)
  if (o.order_status === 'PAID') {
    if (Math.round(Number(o.order_amount)) !== p.amount) throw new HttpError(409, 'amount_mismatch', 'Paid amount does not match the plan price. Contact BiteChez support.')
    const pays = await cf<CfPayment[]>('GET', `/orders/${encodeURIComponent(orderId)}/payments`).catch(() => [] as CfPayment[])
    const ok = pays.find((x) => x.payment_status === 'SUCCESS')
    await tx((c) => activatePayment(c, p.id, { gatewayPaymentId: ok ? String(ok.cf_payment_id) : undefined, actor }))
    return { status: 'paid' as const }
  }
  if (o.order_status === 'EXPIRED' || o.order_status === 'TERMINATED') {
    await q("UPDATE payments SET status = 'failed' WHERE id = $1 AND status = 'pending'", [p.id])
    return { status: 'failed' as const }
  }
  // The order stays ACTIVE after a failed or dropped attempt (the payer may retry inside the checkout).
  // When every attempt so far failed, was dropped or cancelled, tell the app so it can send the payer back
  // to pick a plan again. The row stays pending: a late success still activates it through the webhook.
  const pays = await cf<CfPayment[]>('GET', `/orders/${encodeURIComponent(orderId)}/payments`).catch(() => [] as CfPayment[])
  if (pays.length && pays.every((x) => ['FAILED', 'USER_DROPPED', 'CANCELLED', 'VOID'].includes(String(x.payment_status).toUpperCase()))) return { status: 'failed' as const }
  return { status: 'pending' as const }
}

/** Cashfree signs webhooks as base64(HMAC-SHA256(timestamp + raw body, secret key)). */
export function cashfreeSignature(timestamp: string, raw: string, secret: string) {
  return createHmac('sha256', secret).update(timestamp + raw).digest('base64')
}

export default async function billingRoutes(app: FastifyInstance) {
  app.get('/api/billing', async (req) => {
    const user = await requireUser(req)
    const payments = await q('SELECT id, plan_id, cycle, amount, status, method, period_start, period_end, created_at, paid_at FROM payments WHERE restaurant_id = $1 ORDER BY created_at DESC LIMIT 50', [user.restaurantId])
    const acc = await cashfreeAccount()
    return { gateway: 'cashfree', enabled: acc.source !== 'none', mode: acc.env, payments }
  })

  /** Creates a Cashfree order for a plan. The app opens Cashfree Checkout with the returned session id. */
  app.post('/api/billing/checkout', async (req) => {
    const user = await requireUser(req)
    if (!(await cashfreeOn())) throw new HttpError(503, 'payments_off', 'Online payment is not set up yet. Contact BiteChez to renew.')
    const b = parse(z.object({ planId: z.string(), months: z.number().int().optional(), cycle: z.enum(['monthly', 'yearly']).optional(), coupon: z.string().trim().max(40).optional() }), req.body)
    const plan = await planById(b.planId)
    if (!plan || plan.archived) throw bad('That plan is not available')
    // Plans are bought for 12 months or more; the server decides the price, never the app.
    const { months } = await termFor(b.months, b.cycle, user.restaurantId)
    // Custom price and coupons come from the subscription settings an admin set for this restaurant.
    const price = await quoteFor(user.restaurantId, plan, months, b.coupon || null)
    if (price.total <= 0) throw bad('This plan is free. No payment needed.')
    // One open checkout at a time: an older unpaid one for this restaurant is closed first.
    await q("UPDATE payments SET status = 'failed' WHERE restaurant_id = $1 AND status = 'pending' AND method = 'cashfree' AND created_at < now() - interval '30 minutes'", [user.restaurantId])
    const p = await one<{ id: string }>(
      "INSERT INTO payments (restaurant_id, plan_id, cycle, months, amount, method, created_by, coupon, discount) VALUES ($1,$2,'yearly',$3,$4,'cashfree',$5,$6,$7) RETURNING id",
      [user.restaurantId, plan.id, months, price.total, user.id, price.coupon, price.discount + price.termDiscount]
    )
    const orderId = `bc_${p!.id.replace(/-/g, '')}`
    const order = await cf<CfOrder>('POST', '/orders', {
      order_id: orderId,
      order_amount: price.total,
      order_currency: 'INR',
      customer_details: { customer_id: `u_${user.id.replace(/-/g, '')}`, customer_name: user.name, customer_email: user.email || undefined, customer_phone: user.mobile },
      order_meta: { notify_url: `${config.publicUrl}/api/billing/webhook` },
      order_note: `${plan.name} plan, ${months} month${months === 1 ? '' : 's'}`,
      order_tags: { restaurant: user.restaurantId, plan: plan.id, months: String(months) }
    })
    await q('UPDATE payments SET gateway_order_id = $2 WHERE id = $1', [p!.id, order.order_id])
    return { gateway: 'cashfree', mode: (await cashfreeAccount()).env, orderId: order.order_id, paymentSessionId: order.payment_session_id, paymentId: p!.id, price, plan: { id: plan.id, name: plan.name } }
  })

  /** Owner moves the restaurant to a free plan. Any paid time left is given up, so the app asks first. */
  app.post('/api/billing/free', async (req) => {
    const user = await requireUser(req)
    if (user.role !== 'owner') throw new HttpError(403, 'forbidden', 'Only the owner can change the plan')
    const b = parse(z.object({ planId: z.string() }), req.body)
    const plan = await planById(b.planId)
    if (!plan || plan.archived || !plan.is_public || plan.price_monthly > 0) throw bad('That plan is not a free plan')
    const r = await one<{ status: string; plan_id: string }>('SELECT status, plan_id FROM restaurants WHERE id = $1', [user.restaurantId])
    if (!r) throw bad('Restaurant not found')
    if (r.status === 'suspended' || r.status === 'cancelled') throw new HttpError(403, 'forbidden', 'This account is not active. Contact BiteChez support.')
    await q("UPDATE restaurants SET plan_id = $2, status = 'active', current_period_end = NULL, updated_at = now() WHERE id = $1", [user.restaurantId, plan.id])
    await bustRestaurant(user.restaurantId)
    await audit(null, { actorType: 'user', actorId: user.id, actorName: user.name, restaurantId: user.restaurantId, action: 'plan.free', target: plan.id, detail: { from: r.plan_id }, ip: req.ip })
    return { ok: true }
  })

  /** Called by the app after the checkout closes. Status comes from Cashfree, not from the browser. */
  app.post('/api/billing/verify', async (req) => {
    const user = await requireUser(req)
    const b = parse(z.object({ orderId: z.string().max(60) }), req.body)
    const p = await one<{ restaurant_id: string }>('SELECT restaurant_id FROM payments WHERE gateway_order_id = $1', [b.orderId])
    if (!p || p.restaurant_id !== user.restaurantId) throw bad('Payment not found')
    return settle(b.orderId, 'Cashfree checkout')
  })

  /** Cashfree webhook: activates the plan even if the browser was closed. URL: https://DOMAIN/api/billing/webhook */
  app.post('/api/billing/webhook', async (req) => {
    const raw = (req as unknown as { rawBody?: string }).rawBody ?? ''
    const ts = String(req.headers['x-webhook-timestamp'] ?? '')
    const sig = String(req.headers['x-webhook-signature'] ?? '')
    const acc = await cashfreeAccount()
    if (acc.source === 'none' || !ts || !safeEqual(cashfreeSignature(ts, raw, acc.secretKey), sig)) throw unauthorized('Bad signature')
    const e = req.body as { type?: string; data?: { order?: { order_id?: string } } }
    const orderId = e.data?.order?.order_id
    if (orderId && /PAYMENT_(SUCCESS|FAILED|USER_DROPPED)/.test(e.type ?? '')) {
      if (orderId.startsWith('so_')) await settleStoreOrder(orderId)
      else await settle(orderId, 'Cashfree webhook')
    }
    return { ok: true }
  })
}
